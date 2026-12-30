import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { pool } from "../db/pool.js";

export type ApiScope =
  | "summary:read"
  | "areas:read"
  | "issues:read"
  | "resources:read"
  | "pii:read";

export const ALL_API_SCOPES: ApiScope[] = [
  "summary:read",
  "areas:read",
  "issues:read",
  "resources:read",
  "pii:read",
];

export interface ApiKeyContext {
  id: number;
  name: string;
  organization: string;
  keyPrefix: string;
  scopes: ApiScope[];
  allowedDistrictCode: string | null;
  rateLimitPerMin: number;
}

declare global {
  namespace Express {
    interface Request {
      apiKey?: ApiKeyContext;
    }
  }
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function generateRawApiKey(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const secret = crypto.randomBytes(24).toString("hex");
  const rawKey = `ddpm_live_${secret}`;
  const keyPrefix = rawKey.slice(0, 18);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

// In-memory sliding 60-second window rate limiter per API key ID
const rateBuckets = new Map<number, number[]>();

function checkRateLimit(
  keyId: number,
  limitPerMin: number,
): { allowed: boolean; remaining: number; resetEpochSec: number } {
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (rateBuckets.get(keyId) || []).filter((t) => t > windowStart);

  if (timestamps.length >= limitPerMin) {
    rateBuckets.set(keyId, timestamps);
    const oldest = timestamps[0] || now;
    return {
      allowed: false,
      remaining: 0,
      resetEpochSec: Math.ceil((oldest + 60_000) / 1000),
    };
  }

  timestamps.push(now);
  rateBuckets.set(keyId, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, limitPerMin - timestamps.length),
    resetEpochSec: Math.ceil((timestamps[0] + 60_000) / 1000),
  };
}

function extractApiKey(req: Request): string | null {
  const headerKey = req.headers["x-api-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (token.startsWith("ddpm_")) return token;
  }
  return null;
}

export async function requireApiKey(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const startMs = Date.now();
  const rawKey = extractApiKey(req);

  if (!rawKey) {
    res.status(401).json({
      ok: false,
      error: "missing_api_key",
      message: "Provide your API key via the X-API-Key header or Authorization: Bearer <key>.",
    });
    return;
  }

  const keyHash = hashApiKey(rawKey);
  const { rows } = await pool.query(
    `SELECT id, name, organization, key_prefix, scopes, allowed_district_code,
            rate_limit_per_min, is_active, expires_at
     FROM api_keys
     WHERE key_hash = $1
     LIMIT 1`,
    [keyHash],
  );

  const row = rows[0];
  if (!row) {
    res.status(401).json({
      ok: false,
      error: "invalid_api_key",
      message: "API key is invalid or has been revoked.",
    });
    return;
  }

  if (!row.is_active) {
    res.status(403).json({
      ok: false,
      error: "api_key_disabled",
      message: "This API key has been disabled by the Super Admin.",
    });
    return;
  }

  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    res.status(403).json({
      ok: false,
      error: "api_key_expired",
      message: "This API key has expired. Request a new key from the Super Admin.",
    });
    return;
  }

  const limit = Math.max(1, Number(row.rate_limit_per_min) || 60);
  const rl = checkRateLimit(row.id, limit);
  res.setHeader("X-RateLimit-Limit", String(limit));
  res.setHeader("X-RateLimit-Remaining", String(rl.remaining));
  res.setHeader("X-RateLimit-Reset", String(rl.resetEpochSec));

  if (!rl.allowed) {
    res.status(429).json({
      ok: false,
      error: "rate_limit_exceeded",
      message: `Rate limit exceeded (${limit} requests/minute). Retry after reset.`,
      retry_after_epoch: rl.resetEpochSec,
    });
    return;
  }

  req.apiKey = {
    id: row.id,
    name: row.name,
    organization: row.organization,
    keyPrefix: row.key_prefix,
    scopes: Array.isArray(row.scopes) ? (row.scopes as ApiScope[]) : [],
    allowedDistrictCode: row.allowed_district_code || null,
    rateLimitPerMin: limit,
  };

  // Audit log on response finish (non-blocking)
  res.on("finish", () => {
    const elapsed = Date.now() - startMs;
    const ip =
      (typeof req.headers["x-forwarded-for"] === "string"
        ? req.headers["x-forwarded-for"].split(",")[0].trim()
        : "") ||
      req.socket.remoteAddress ||
      "";

    pool
      .query(
        `UPDATE api_keys
         SET request_count = request_count + 1, last_used_at = NOW()
         WHERE id = $1`,
        [row.id],
      )
      .catch(() => {});

    pool
      .query(
        `INSERT INTO api_access_logs (api_key_id, method, path, status_code, ip_address, response_ms)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [row.id, req.method, req.originalUrl.slice(0, 300), res.statusCode, ip.slice(0, 64), elapsed],
      )
      .catch(() => {});
  });

  next();
}

export function requireScope(scope: ApiScope) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ctx = req.apiKey;
    if (!ctx || !ctx.scopes.includes(scope)) {
      res.status(403).json({
        ok: false,
        error: "insufficient_scope",
        required_scope: scope,
        message: `This API key does not have the required '${scope}' scope.`,
      });
      return;
    }
    next();
  };
}
