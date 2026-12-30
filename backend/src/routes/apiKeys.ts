import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import {
  ALL_API_SCOPES,
  generateRawApiKey,
  type ApiScope,
} from "../middleware/apiKeyAuth.js";
import { requireAuth, requireSuperAdmin } from "../middleware/auth.js";

export const apiKeysRouter = Router();

apiKeysRouter.use(requireAuth, requireSuperAdmin);

const scopeEnum = z.enum([
  "summary:read",
  "areas:read",
  "issues:read",
  "resources:read",
  "pii:read",
]);

const createKeySchema = z.object({
  name: z.string().min(2).max(120),
  organization: z.string().max(150).optional().default(""),
  scopes: z.array(scopeEnum).min(1).optional(),
  allowed_district_code: z.string().nullable().optional(),
  rate_limit_per_min: z.number().int().min(1).max(6000).optional().default(60),
  expires_days: z.number().int().min(1).max(3650).nullable().optional(),
});

const updateKeySchema = z.object({
  name: z.string().min(2).max(120).optional(),
  organization: z.string().max(150).optional(),
  scopes: z.array(scopeEnum).min(1).optional(),
  allowed_district_code: z.string().nullable().optional(),
  rate_limit_per_min: z.number().int().min(1).max(6000).optional(),
  is_active: z.boolean().optional(),
});

apiKeysRouter.get("/", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT k.id, k.name, k.organization, k.key_prefix, k.scopes,
            k.allowed_district_code, d.name_th AS allowed_district_name,
            k.rate_limit_per_min, k.is_active, k.expires_at,
            k.last_used_at, k.request_count::int AS request_count,
            u.full_name AS created_by_name, k.created_at
     FROM api_keys k
     LEFT JOIN districts d ON d.code = k.allowed_district_code
     LEFT JOIN users u ON u.id = k.created_by
     ORDER BY k.created_at DESC`,
  );
  res.json({ api_keys: rows, available_scopes: ALL_API_SCOPES });
});

apiKeysRouter.post("/", async (req, res) => {
  const parsed = createKeySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลสำหรับสร้าง API Key ไม่ครบถ้วนหรือไม่ถูกต้อง" });
    return;
  }

  const d = parsed.data;
  const scopes: ApiScope[] = d.scopes || [
    "summary:read",
    "areas:read",
    "issues:read",
    "resources:read",
  ];
  const { rawKey, keyPrefix, keyHash } = generateRawApiKey();

  const expiresAt =
    d.expires_days && d.expires_days > 0
      ? new Date(Date.now() + d.expires_days * 86_400_000).toISOString()
      : null;

  const { rows } = await pool.query(
    `INSERT INTO api_keys (
       name, organization, key_prefix, key_hash, scopes,
       allowed_district_code, rate_limit_per_min, expires_at, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, name, organization, key_prefix, scopes, allowed_district_code,
               rate_limit_per_min, is_active, expires_at, last_used_at,
               request_count::int AS request_count, created_at`,
    [
      d.name.trim(),
      d.organization.trim(),
      keyPrefix,
      keyHash,
      scopes,
      d.allowed_district_code || null,
      d.rate_limit_per_min,
      expiresAt,
      req.user!.id,
    ],
  );

  // Return rawKey ONCE — never stored or retrievable again
  res.status(201).json({
    api_key_record: rows[0],
    raw_api_key: rawKey,
  });
});

apiKeysRouter.patch("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "รหัส API Key ไม่ถูกต้อง" });
    return;
  }

  const parsed = updateKeySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลแก้ไขไม่ถูกต้อง" });
    return;
  }

  const d = parsed.data;
  const sets: string[] = [];
  const params: unknown[] = [];

  if (d.name !== undefined) {
    params.push(d.name.trim());
    sets.push(`name = $${params.length}`);
  }
  if (d.organization !== undefined) {
    params.push(d.organization.trim());
    sets.push(`organization = $${params.length}`);
  }
  if (d.scopes !== undefined) {
    params.push(d.scopes);
    sets.push(`scopes = $${params.length}`);
  }
  if (d.allowed_district_code !== undefined) {
    params.push(d.allowed_district_code || null);
    sets.push(`allowed_district_code = $${params.length}`);
  }
  if (d.rate_limit_per_min !== undefined) {
    params.push(d.rate_limit_per_min);
    sets.push(`rate_limit_per_min = $${params.length}`);
  }
  if (d.is_active !== undefined) {
    params.push(d.is_active);
    sets.push(`is_active = $${params.length}`);
  }

  if (sets.length === 0) {
    res.status(400).json({ error: "ไม่มีข้อมูลที่ต้องการแก้ไข" });
    return;
  }

  params.push(id);
  const { rows } = await pool.query(
    `UPDATE api_keys SET ${sets.join(", ")} WHERE id = $${params.length}
     RETURNING id, name, organization, key_prefix, scopes, allowed_district_code,
               rate_limit_per_min, is_active, expires_at, last_used_at,
               request_count::int AS request_count, created_at`,
    params,
  );

  if (!rows[0]) {
    res.status(404).json({ error: "ไม่พบ API Key นี้" });
    return;
  }
  res.json({ api_key_record: rows[0] });
});

apiKeysRouter.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "รหัส API Key ไม่ถูกต้อง" });
    return;
  }
  const { rowCount } = await pool.query("DELETE FROM api_keys WHERE id = $1", [id]);
  if (!rowCount) {
    res.status(404).json({ error: "ไม่พบ API Key นี้" });
    return;
  }
  res.json({ ok: true });
});

apiKeysRouter.get("/:id/logs", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "รหัส API Key ไม่ถูกต้อง" });
    return;
  }
  const { rows } = await pool.query(
    `SELECT id, method, path, status_code, ip_address, response_ms, created_at
     FROM api_access_logs
     WHERE api_key_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [id],
  );
  res.json({ logs: rows });
});
