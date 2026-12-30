import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireApiKey, requireScope } from "../middleware/apiKeyAuth.js";

export const externalV1Router = Router();

// All /api/v1/* endpoints require a valid Super Admin-issued API key
externalV1Router.use(requireApiKey);

function parseLimitOffset(query: Record<string, unknown>) {
  const rawLimit = Number(query.limit ?? 50);
  const rawOffset = Number(query.offset ?? 0);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(200, Math.floor(rawLimit)))
    : 50;
  const offset = Number.isFinite(rawOffset)
    ? Math.max(0, Math.floor(rawOffset))
    : 0;
  return { limit, offset };
}

function parseIsoDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const d = new Date(raw.trim());
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

// 1. Health & Key Introspection
externalV1Router.get("/health", (req, res) => {
  const k = req.apiKey!;
  res.json({
    ok: true,
    service: "ddpm-khonkaen-drought-api-v1",
    timestamp: new Date().toISOString(),
    client: {
      name: k.name,
      organization: k.organization,
      key_prefix: k.keyPrefix,
      scopes: k.scopes,
      allowed_district_code: k.allowedDistrictCode,
      rate_limit_per_min: k.rateLimitPerMin,
    },
  });
});

// 2. Province / District KPI Summary
externalV1Router.get("/summary", requireScope("summary:read"), async (req, res) => {
  const k = req.apiKey!;
  const requestedDistrict =
    typeof req.query.district_code === "string" && req.query.district_code.trim()
      ? req.query.district_code.trim()
      : null;

  if (k.allowedDistrictCode && requestedDistrict && requestedDistrict !== k.allowedDistrictCode) {
    res.status(403).json({
      ok: false,
      error: "district_out_of_scope",
      message: `API key is restricted to district_code '${k.allowedDistrictCode}'.`,
    });
    return;
  }

  const districtCode = k.allowedDistrictCode || requestedDistrict;

  const issueWhere = districtCode ? "WHERE district_code = $1" : "";
  const resWhere = districtCode
    ? "WHERE (owner_district_code = $1 OR current_district_code = $1)"
    : "";
  const params = districtCode ? [districtCode] : [];

  const [issueStats, resourceStats] = await Promise.all([
    pool.query(
      `SELECT
        COUNT(*)::int AS total_issues,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status != 'rejected')::int AS active_issues,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status = 'verified')::int AS verified_active_issues,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status = 'pending')::int AS pending_verify_issues,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status != 'rejected' AND water_days_remaining < 7)::int AS critical_issues,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status = 'verified' AND water_days_remaining < 7)::int AS verified_critical_issues,
        COUNT(*) FILTER (WHERE status = 'resolved' AND verification_status != 'rejected')::int AS resolved_issues,
        COALESCE(SUM(affected_households) FILTER (WHERE status != 'resolved' AND verification_status != 'rejected'), 0)::int AS affected_households,
        COALESCE(SUM(affected_people) FILTER (WHERE status != 'resolved' AND verification_status != 'rejected'), 0)::int AS affected_people,
        COALESCE(SUM(fragile_population) FILTER (WHERE status != 'resolved' AND verification_status != 'rejected'), 0)::int AS fragile_population
       FROM drought_issues
       ${issueWhere}`,
      params,
    ),
    pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE category != 'water_source')::int AS total_equipment,
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'available')::int AS available_equipment,
        COUNT(*) FILTER (WHERE category != 'water_source' AND is_borrowed = TRUE)::int AS borrowed_equipment,
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'in_use')::int AS in_use_equipment,
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'maintenance')::int AS maintenance_equipment,
        COUNT(*) FILTER (WHERE category = 'water_source')::int AS water_sources_count
       FROM resources
       ${resWhere}`,
      params,
    ),
  ]);

  res.json({
    ok: true,
    meta: {
      district_code: districtCode,
      timestamp: new Date().toISOString(),
    },
    data: {
      issues: issueStats.rows[0],
      resources: resourceStats.rows[0],
    },
  });
});

// 3. Districts List (with live issue & resource counts)
externalV1Router.get("/districts", requireScope("areas:read"), async (req, res) => {
  const k = req.apiKey!;
  const params: unknown[] = [];
  const where = k.allowedDistrictCode
    ? (params.push(k.allowedDistrictCode), "WHERE d.code = $1")
    : "";

  const { rows } = await pool.query(
    `SELECT d.code, d.name_th, d.center_lat, d.center_lng,
            COUNT(DISTINCT s.code)::int AS subdistrict_count,
            COALESCE(SUM(s.village_count), 0)::int AS village_count,
            COALESCE(SUM(s.high_risk_villages), 0)::int AS high_risk_villages,
            (SELECT COUNT(*)::int FROM drought_issues di
             WHERE di.district_code = d.code AND di.status != 'resolved' AND di.verification_status != 'rejected') AS active_issues,
            (SELECT COUNT(*)::int FROM resources r
             WHERE r.owner_district_code = d.code AND r.category != 'water_source') AS owned_equipment
     FROM districts d
     LEFT JOIN subdistricts s ON s.district_code = d.code
     ${where}
     GROUP BY d.code
     ORDER BY d.code`,
    params,
  );

  res.json({
    ok: true,
    meta: { total: rows.length, timestamp: new Date().toISOString() },
    data: rows,
  });
});

// 4. Subdistricts List
externalV1Router.get("/subdistricts", requireScope("areas:read"), async (req, res) => {
  const k = req.apiKey!;
  const requestedDistrict =
    typeof req.query.district_code === "string" && req.query.district_code.trim()
      ? req.query.district_code.trim()
      : null;

  if (k.allowedDistrictCode && requestedDistrict && requestedDistrict !== k.allowedDistrictCode) {
    res.status(403).json({
      ok: false,
      error: "district_out_of_scope",
      message: `API key is restricted to district_code '${k.allowedDistrictCode}'.`,
    });
    return;
  }

  const districtCode = k.allowedDistrictCode || requestedDistrict;
  const params: unknown[] = [];
  const where = districtCode
    ? (params.push(districtCode), "WHERE s.district_code = $1")
    : "";

  const { rows } = await pool.query(
    `SELECT s.code, s.district_code, d.name_th AS district_name,
            s.name_th, s.center_lat, s.center_lng,
            s.village_count, s.high_risk_villages
     FROM subdistricts s
     JOIN districts d ON d.code = s.district_code
     ${where}
     ORDER BY s.code`,
    params,
  );

  res.json({
    ok: true,
    meta: { total: rows.length, timestamp: new Date().toISOString() },
    data: rows,
  });
});

// 5. Drought Issues List (Paginated + Filterable + Incremental Sync)
externalV1Router.get("/issues", requireScope("issues:read"), async (req, res) => {
  const k = req.apiKey!;
  const includePii = k.scopes.includes("pii:read");
  const { limit, offset } = parseLimitOffset(req.query as Record<string, unknown>);

  const requestedDistrict =
    typeof req.query.district_code === "string" && req.query.district_code.trim()
      ? req.query.district_code.trim()
      : null;

  if (k.allowedDistrictCode && requestedDistrict && requestedDistrict !== k.allowedDistrictCode) {
    res.status(403).json({
      ok: false,
      error: "district_out_of_scope",
      message: `API key is restricted to district_code '${k.allowedDistrictCode}'.`,
    });
    return;
  }

  const where: string[] = [];
  const params: unknown[] = [];

  const effectiveDistrict = k.allowedDistrictCode || requestedDistrict;
  if (effectiveDistrict) {
    params.push(effectiveDistrict);
    where.push(`di.district_code = $${params.length}`);
  }
  if (typeof req.query.subdistrict_code === "string" && req.query.subdistrict_code.trim()) {
    params.push(req.query.subdistrict_code.trim());
    where.push(`di.subdistrict_code = $${params.length}`);
  }
  if (typeof req.query.status === "string" && req.query.status.trim() && req.query.status !== "all") {
    const st = req.query.status.trim();
    if (st === "active") {
      where.push(`di.status != 'resolved' AND di.verification_status != 'rejected'`);
    } else {
      params.push(st);
      where.push(`di.status = $${params.length}`);
    }
  }
  if (
    typeof req.query.verification_status === "string" &&
    req.query.verification_status.trim() &&
    req.query.verification_status !== "all"
  ) {
    params.push(req.query.verification_status.trim());
    where.push(`di.verification_status = $${params.length}`);
  }
  if (
    typeof req.query.severity === "string" &&
    req.query.severity.trim() &&
    req.query.severity !== "all"
  ) {
    params.push(req.query.severity.trim());
    where.push(`di.severity = $${params.length}`);
  }
  const updatedSince = parseIsoDate(req.query.updated_since);
  if (updatedSince) {
    params.push(updatedSince);
    where.push(`di.updated_at >= $${params.length}`);
  }

  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS total FROM drought_issues di ${whereClause}`,
    params,
  );
  const total = countRes.rows[0]?.total ?? 0;

  const dataParams = [...params, limit, offset];
  const { rows } = await pool.query(
    `SELECT di.id, di.title, di.description,
            di.district_code, d.name_th AS district_name,
            di.subdistrict_code, s.name_th AS subdistrict_name,
            di.village_name, di.water_days_remaining,
            di.affected_households, di.affected_people, di.fragile_population,
            di.severity, di.status, di.verification_status,
            di.verified_at, di.verification_note,
            di.source_channel, di.latitude, di.longitude,
            di.reporter_name, di.reporter_phone, di.reporter_line_id,
            (di.photo_data IS NOT NULL) AS has_photo,
            di.resolved_at, di.resolution_note,
            di.created_at, di.updated_at,
            COALESCE(
              (SELECT json_agg(json_build_object(
                 'id', r.id,
                 'name', r.name,
                 'category', r.category,
                 'kind', r.kind,
                 'owner_name', r.owner_name,
                 'owner_level', r.owner_level,
                 'status', r.status
               ))
               FROM resources r WHERE r.borrowed_issue_id = di.id),
              '[]'::json
            ) AS assigned_resources
     FROM drought_issues di
     JOIN districts d ON d.code = di.district_code
     JOIN subdistricts s ON s.code = di.subdistrict_code
     ${whereClause}
     ORDER BY di.water_days_remaining ASC, di.updated_at DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams,
  );

  const sanitized = rows.map((r) => {
    if (includePii) return r;
    const { reporter_phone: _p, reporter_line_id: _l, ...safe } = r;
    return safe;
  });

  res.json({
    ok: true,
    meta: {
      total,
      limit,
      offset,
      pii_included: includePii,
      timestamp: new Date().toISOString(),
    },
    data: sanitized,
  });
});

// 6. Single Issue Detail + Timeline Updates
externalV1Router.get("/issues/:id", requireScope("issues:read"), async (req, res) => {
  const k = req.apiKey!;
  const includePii = k.scopes.includes("pii:read");
  const includePhoto = req.query.include_photo === "true";
  const issueId = Number(req.params.id);
  if (!Number.isInteger(issueId) || issueId <= 0) {
    res.status(400).json({ ok: false, error: "invalid_issue_id", message: "Issue ID must be a positive integer." });
    return;
  }

  const { rows } = await pool.query(
    `SELECT di.id, di.title, di.description,
            di.district_code, d.name_th AS district_name,
            di.subdistrict_code, s.name_th AS subdistrict_name,
            di.village_name, di.water_days_remaining,
            di.affected_households, di.affected_people, di.fragile_population,
            di.severity, di.status, di.verification_status,
            di.verified_at, di.verification_note,
            di.source_channel, di.latitude, di.longitude,
            di.reporter_name, di.reporter_phone, di.reporter_line_id,
            (di.photo_data IS NOT NULL) AS has_photo,
            ${includePhoto ? "di.photo_data," : ""}
            di.resolved_at, di.resolution_note,
            di.created_at, di.updated_at,
            COALESCE(
              (SELECT json_agg(json_build_object(
                 'id', r.id,
                 'name', r.name,
                 'category', r.category,
                 'kind', r.kind,
                 'owner_name', r.owner_name,
                 'owner_level', r.owner_level,
                 'status', r.status
               ))
               FROM resources r WHERE r.borrowed_issue_id = di.id),
              '[]'::json
            ) AS assigned_resources
     FROM drought_issues di
     JOIN districts d ON d.code = di.district_code
     JOIN subdistricts s ON s.code = di.subdistrict_code
     WHERE di.id = $1`,
    [issueId],
  );

  const issue = rows[0];
  if (!issue) {
    res.status(404).json({ ok: false, error: "not_found", message: "Issue not found." });
    return;
  }
  if (k.allowedDistrictCode && issue.district_code !== k.allowedDistrictCode) {
    res.status(403).json({
      ok: false,
      error: "district_out_of_scope",
      message: `API key is restricted to district_code '${k.allowedDistrictCode}'.`,
    });
    return;
  }

  const updatesRes = await pool.query(
    `SELECT iu.id, iu.status, iu.note, u.full_name AS actor_name, iu.created_at
     FROM issue_updates iu
     LEFT JOIN users u ON u.id = iu.acted_by
     WHERE iu.issue_id = $1
     ORDER BY iu.created_at DESC
     LIMIT 50`,
    [issueId],
  );

  const payload = includePii
    ? { ...issue, updates: updatesRes.rows }
    : (() => {
        const { reporter_phone: _p, reporter_line_id: _l, ...safe } = issue;
        return { ...safe, updates: updatesRes.rows };
      })();

  res.json({
    ok: true,
    meta: { pii_included: includePii, timestamp: new Date().toISOString() },
    data: payload,
  });
});

// 7. Resources List (Equipment + Water Sources, Paginated + Filterable)
externalV1Router.get("/resources", requireScope("resources:read"), async (req, res) => {
  const k = req.apiKey!;
  const includePii = k.scopes.includes("pii:read");
  const { limit, offset } = parseLimitOffset(req.query as Record<string, unknown>);

  const requestedDistrict =
    typeof req.query.district_code === "string" && req.query.district_code.trim()
      ? req.query.district_code.trim()
      : null;

  if (k.allowedDistrictCode && requestedDistrict && requestedDistrict !== k.allowedDistrictCode) {
    res.status(403).json({
      ok: false,
      error: "district_out_of_scope",
      message: `API key is restricted to district_code '${k.allowedDistrictCode}'.`,
    });
    return;
  }

  const where: string[] = [];
  const params: unknown[] = [];

  const effectiveDistrict = k.allowedDistrictCode || requestedDistrict;
  if (effectiveDistrict) {
    params.push(effectiveDistrict);
    where.push(`(r.owner_district_code = $${params.length} OR r.current_district_code = $${params.length})`);
  }
  if (typeof req.query.category === "string" && req.query.category.trim() && req.query.category !== "all") {
    params.push(req.query.category.trim());
    where.push(`r.category = $${params.length}`);
  }
  if (typeof req.query.status === "string" && req.query.status.trim() && req.query.status !== "all") {
    params.push(req.query.status.trim());
    where.push(`r.status = $${params.length}`);
  }
  if (req.query.borrowed_only === "true") {
    where.push(`r.is_borrowed = TRUE`);
  }
  const updatedSince = parseIsoDate(req.query.updated_since);
  if (updatedSince) {
    params.push(updatedSince);
    where.push(`r.updated_at >= $${params.length}`);
  }

  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS total FROM resources r ${whereClause}`,
    params,
  );
  const total = countRes.rows[0]?.total ?? 0;

  const dataParams = [...params, limit, offset];
  const { rows } = await pool.query(
    `SELECT r.id, r.name, r.category, r.kind, r.spec, r.status,
            r.owner_level, r.owner_name,
            r.owner_district_code, od.name_th AS owner_district_name,
            r.owner_subdistrict_code, os.name_th AS owner_subdistrict_name,
            r.current_district_code, cd.name_th AS current_district_name,
            r.current_subdistrict_code, cs.name_th AS current_subdistrict_name,
            r.current_location_label,
            r.is_borrowed, r.borrowed_by_org, r.borrowed_issue_id,
            r.borrowed_at, r.expected_return_at,
            r.latitude, r.longitude,
            r.water_capacity_m3, r.water_current_m3, r.water_percent,
            (r.photo_data IS NOT NULL) AS has_photo,
            r.owner_contact_name, r.owner_contact_phone, r.owner_contact_line_id,
            r.notes, r.updated_at
     FROM resources r
     LEFT JOIN districts od ON od.code = r.owner_district_code
     LEFT JOIN subdistricts os ON os.code = r.owner_subdistrict_code
     LEFT JOIN districts cd ON cd.code = r.current_district_code
     LEFT JOIN subdistricts cs ON cs.code = r.current_subdistrict_code
     ${whereClause}
     ORDER BY r.updated_at DESC, r.id ASC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams,
  );

  const sanitized = rows.map((r) => {
    if (includePii) return r;
    const { owner_contact_phone: _p, owner_contact_line_id: _l, ...safe } = r;
    return safe;
  });

  res.json({
    ok: true,
    meta: {
      total,
      limit,
      offset,
      pii_included: includePii,
      timestamp: new Date().toISOString(),
    },
    data: sanitized,
  });
});

// 8. Single Resource Detail + Movement History
externalV1Router.get("/resources/:id", requireScope("resources:read"), async (req, res) => {
  const k = req.apiKey!;
  const includePii = k.scopes.includes("pii:read");
  const includePhoto = req.query.include_photo === "true";

  const { rows } = await pool.query(
    `SELECT r.id, r.name, r.category, r.kind, r.spec, r.status,
            r.owner_level, r.owner_name,
            r.owner_district_code, od.name_th AS owner_district_name,
            r.owner_subdistrict_code, os.name_th AS owner_subdistrict_name,
            r.current_district_code, cd.name_th AS current_district_name,
            r.current_subdistrict_code, cs.name_th AS current_subdistrict_name,
            r.current_location_label,
            r.is_borrowed, r.borrowed_by_org, r.borrowed_issue_id,
            r.borrowed_at, r.expected_return_at,
            r.latitude, r.longitude,
            r.water_capacity_m3, r.water_current_m3, r.water_percent,
            (r.photo_data IS NOT NULL) AS has_photo,
            ${includePhoto ? "r.photo_data," : ""}
            r.owner_contact_name, r.owner_contact_phone, r.owner_contact_line_id,
            r.notes, r.updated_at
     FROM resources r
     LEFT JOIN districts od ON od.code = r.owner_district_code
     LEFT JOIN subdistricts os ON os.code = r.owner_subdistrict_code
     LEFT JOIN districts cd ON cd.code = r.current_district_code
     LEFT JOIN subdistricts cs ON cs.code = r.current_subdistrict_code
     WHERE r.id = $1`,
    [req.params.id],
  );

  const resource = rows[0];
  if (!resource) {
    res.status(404).json({ ok: false, error: "not_found", message: "Resource not found." });
    return;
  }
  if (
    k.allowedDistrictCode &&
    resource.owner_district_code !== k.allowedDistrictCode &&
    resource.current_district_code !== k.allowedDistrictCode
  ) {
    res.status(403).json({
      ok: false,
      error: "district_out_of_scope",
      message: `API key is restricted to district_code '${k.allowedDistrictCode}'.`,
    });
    return;
  }

  const histRes = await pool.query(
    `SELECT ra.id, ra.action, ra.issue_id, ra.borrowed_by_org, ra.note,
            u.full_name AS actor_name, ra.created_at
     FROM resource_assignments ra
     LEFT JOIN users u ON u.id = ra.acted_by
     WHERE ra.resource_id = $1
     ORDER BY ra.created_at DESC
     LIMIT 50`,
    [resource.id],
  );

  const payload = includePii
    ? { ...resource, history: histRes.rows }
    : (() => {
        const { owner_contact_phone: _p, owner_contact_line_id: _l, ...safe } = resource;
        return { ...safe, history: histRes.rows };
      })();

  res.json({
    ok: true,
    meta: { pii_included: includePii, timestamp: new Date().toISOString() },
    data: payload,
  });
});
