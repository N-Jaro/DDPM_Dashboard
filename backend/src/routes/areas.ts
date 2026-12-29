import fs from "fs";
import path from "path";
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";

export const areasRouter = Router();

interface CachedVillage {
  id: string;
  villageName: string;
  villageNo: string;
  subdistrictCode: string;
  risk: string;
  latitude: number;
  longitude: number;
}

let cachedVillagesBySub: Map<string, CachedVillage[]> | null = null;

function getVillagesBySub(): Map<string, CachedVillage[]> {
  if (cachedVillagesBySub) return cachedVillagesBySub;
  const candidates = [
    process.env.DATA_DIR,
    path.resolve(process.cwd(), "data"),
    path.resolve(process.cwd(), "../public/data"),
    path.resolve(process.cwd(), "public/data"),
  ].filter(Boolean) as string[];

  const map = new Map<string, CachedVillage[]>();
  for (const dir of candidates) {
    const p = path.join(dir, "village-risk-points.json");
    if (!fs.existsSync(p)) continue;
    const payload = JSON.parse(fs.readFileSync(p, "utf8")) as {
      records: CachedVillage[];
    };
    for (const v of payload.records || []) {
      const code = String(v.subdistrictCode || "").trim();
      if (!code) continue;
      const list = map.get(code) || [];
      list.push({
        id: v.id,
        villageName: v.villageName,
        villageNo: v.villageNo,
        subdistrictCode: code,
        risk: v.risk,
        latitude: v.latitude,
        longitude: v.longitude,
      });
      map.set(code, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const na = parseInt(a.villageNo.replace(/\D/g, ""), 10) || 999;
        const nb = parseInt(b.villageNo.replace(/\D/g, ""), 10) || 999;
        return na - nb;
      });
    }
    break;
  }
  cachedVillagesBySub = map;
  return map;
}

areasRouter.get("/districts", requireAuth, async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT d.code, d.name_th, d.center_lat, d.center_lng,
           COUNT(DISTINCT s.code)::int AS subdistrict_count,
           COALESCE(SUM(s.village_count), 0)::int AS village_count,
           COALESCE(SUM(s.high_risk_villages), 0)::int AS high_risk_villages
    FROM districts d
    LEFT JOIN subdistricts s ON s.district_code = d.code
    GROUP BY d.code
    ORDER BY d.name_th
  `);
  res.json({ districts: rows });
});

areasRouter.get("/subdistricts", requireAuth, async (req, res) => {
  const districtCode = req.query.districtCode as string | undefined;
  const params: unknown[] = [];
  let where = "";
  if (districtCode) {
    params.push(districtCode);
    where = "WHERE s.district_code = $1";
  }
  const { rows } = await pool.query(
    `SELECT s.code, s.district_code, d.name_th AS district_name,
            s.name_th, s.center_lat, s.center_lng,
            s.village_count, s.high_risk_villages
     FROM subdistricts s
     JOIN districts d ON d.code = s.district_code
     ${where}
     ORDER BY d.name_th, s.name_th`,
    params,
  );
  res.json({ subdistricts: rows });
});

areasRouter.get("/villages", requireAuth, (req, res) => {
  const subdistrictCode = String(req.query.subdistrictCode || "").trim();
  if (!subdistrictCode) {
    res.json({ villages: [] });
    return;
  }
  const villages = getVillagesBySub().get(subdistrictCode) || [];
  res.json({ villages });
});

areasRouter.get("/summary", requireAuth, async (req, res) => {
  const user = req.user!;
  const scopeOnly = req.query.scope === "my_area";

  const issueWhere: string[] = [];
  const issueParams: unknown[] = [];
  const resWhere: string[] = [];
  const resParams: unknown[] = [];

  if (scopeOnly && user.role === "amphoe_officer" && user.districtCode) {
    issueParams.push(user.districtCode);
    issueWhere.push(`district_code = $${issueParams.length}`);
    resParams.push(user.districtCode);
    resWhere.push(
      `(owner_district_code = $${resParams.length} OR current_district_code = $${resParams.length})`,
    );
  } else if (scopeOnly && user.role === "tambon_officer" && user.subdistrictCode) {
    issueParams.push(user.subdistrictCode);
    issueWhere.push(`subdistrict_code = $${issueParams.length}`);
    resParams.push(user.subdistrictCode);
    resWhere.push(
      `(owner_subdistrict_code = $${resParams.length} OR current_subdistrict_code = $${resParams.length})`,
    );
  }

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
        COALESCE(SUM(fragile_population) FILTER (WHERE status != 'resolved' AND verification_status != 'rejected'), 0)::int AS fragile_population,
        COALESCE(SUM(affected_households) FILTER (WHERE status != 'resolved' AND verification_status = 'verified'), 0)::int AS verified_affected_households,
        COALESCE(SUM(affected_people) FILTER (WHERE status != 'resolved' AND verification_status = 'verified'), 0)::int AS verified_affected_people,
        COALESCE(SUM(fragile_population) FILTER (WHERE status != 'resolved' AND verification_status = 'verified'), 0)::int AS verified_fragile_population
       FROM drought_issues
       ${issueWhere.length ? "WHERE " + issueWhere.join(" AND ") : ""}`,
      issueParams,
    ),
    pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE category != 'water_source')::int AS total_resources,
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'available')::int AS available_resources,
        COUNT(*) FILTER (WHERE category != 'water_source' AND is_borrowed = TRUE)::int AS borrowed_resources,
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'in_use')::int AS in_use_resources,
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'maintenance')::int AS maintenance_resources,
        COUNT(*) FILTER (WHERE category = 'water_source')::int AS water_sources_count
       FROM resources
       ${resWhere.length ? "WHERE " + resWhere.join(" AND ") : ""}`,
      resParams,
    ),
  ]);

  res.json({
    issues: issueStats.rows[0],
    resources: resourceStats.rows[0],
  });
});

areasRouter.get("/contacts", requireAuth, async (req, res) => {
  const { districtCode, search } = req.query;
  const where: string[] = ["u.is_active = TRUE"];
  const params: unknown[] = [];

  if (districtCode && districtCode !== "all") {
    params.push(districtCode);
    where.push(`(u.district_code = $${params.length} OR u.district_code IS NULL)`);
  }
  if (typeof search === "string" && search.trim()) {
    params.push(`%${search.trim()}%`);
    where.push(
      `(u.full_name ILIKE $${params.length} OR u.organization ILIKE $${params.length} OR u.phone ILIKE $${params.length} OR u.line_id ILIKE $${params.length} OR COALESCE(d.name_th,'') ILIKE $${params.length} OR COALESCE(s.name_th,'') ILIKE $${params.length})`,
    );
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.full_name, u.role, u.organization, u.phone, u.line_id,
            u.district_code, d.name_th AS district_name,
            u.subdistrict_code, s.name_th AS subdistrict_name
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     WHERE ${where.join(" AND ")}
     ORDER BY CASE u.role
       WHEN 'super_admin' THEN 0
       WHEN 'admin' THEN 1
       WHEN 'amphoe_officer' THEN 2
       WHEN 'tambon_officer' THEN 3
       WHEN 'executive' THEN 4
     END, d.name_th NULLS FIRST, s.name_th NULLS FIRST`,
    params,
  );
  res.json({ contacts: rows });
});
