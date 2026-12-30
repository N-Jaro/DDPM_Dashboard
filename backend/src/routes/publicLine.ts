import fs from "fs";
import path from "path";
import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";

export const publicLineRouter = Router();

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

publicLineRouter.get("/districts", async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT code, name_th, center_lat, center_lng
    FROM districts
    ORDER BY name_th
  `);
  res.json({ districts: rows });
});

publicLineRouter.get("/subdistricts", async (req, res) => {
  const districtCode = String(req.query.districtCode || "").trim();
  if (!districtCode) {
    res.json({ subdistricts: [] });
    return;
  }
  const { rows } = await pool.query(
    `SELECT code, district_code, name_th, center_lat, center_lng
     FROM subdistricts
     WHERE district_code = $1
     ORDER BY name_th`,
    [districtCode],
  );
  res.json({ subdistricts: rows });
});

publicLineRouter.get("/villages", (req, res) => {
  const subdistrictCode = String(req.query.subdistrictCode || "").trim();
  if (!subdistrictCode) {
    res.json({ villages: [] });
    return;
  }
  res.json({ villages: getVillagesBySub().get(subdistrictCode) || [] });
});

const publicReportSchema = z.object({
  district_code: z.string().min(1),
  subdistrict_code: z.string().min(1),
  village_name: z.string().min(1),
  water_days_remaining: z.number().int().min(0).max(365),
  affected_households: z.number().int().min(0).optional().default(0),
  affected_people: z.number().int().min(0).optional().default(0),
  fragile_population: z.number().int().min(0).optional().default(0),
  description: z.string().optional().default(""),
  reporter_name: z.string().min(1),
  reporter_phone: z
    .string()
    .refine((v) => v.replace(/\D/g, "").length >= 9, "invalid_phone"),
  reporter_line_id: z.string().optional().default(""),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  photo_data: z.string().max(4_000_000).nullable().optional(),
});

publicLineRouter.post("/line-report", async (req, res) => {
  const parsed = publicReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "กรุณากรอกข้อมูลพื้นที่ จำนวนวันน้ำเหลือ ชื่อผู้แจ้ง และเบอร์โทรศัพท์ติดต่อกลับให้ครบถ้วน" });
    return;
  }
  const d = parsed.data;

  const { rows: subRows } = await pool.query(
    `SELECT s.name_th AS sub_name, s.center_lat, s.center_lng, d.name_th AS dist_name
     FROM subdistricts s JOIN districts d ON d.code = s.district_code
     WHERE s.code = $1 AND s.district_code = $2`,
    [d.subdistrict_code, d.district_code],
  );
  if (!subRows[0]) {
    res.status(400).json({ error: "ไม่พบตำบล/อำเภอที่เลือก" });
    return;
  }

  const lat = d.latitude ?? subRows[0].center_lat;
  const lng = d.longitude ?? subRows[0].center_lng;
  const severity =
    d.water_days_remaining < 7
      ? "critical"
      : d.water_days_remaining <= 15
        ? "urgent"
        : "watch";
  const title = `แจ้งภัยแล้งทาง LINE — ${d.village_name} (${subRows[0].sub_name})`;

  const { rows } = await pool.query(
    `INSERT INTO drought_issues (
      title, description, district_code, subdistrict_code, village_name,
      water_days_remaining, affected_households, affected_people, fragile_population,
      severity, status, verification_status, source_channel,
      latitude, longitude, reporter_name, reporter_phone, reporter_line_id, photo_data
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open','pending','line',$11,$12,$13,$14,$15,$16)
    RETURNING id`,
    [
      title,
      d.description.trim(),
      d.district_code,
      d.subdistrict_code,
      d.village_name.trim(),
      d.water_days_remaining,
      d.affected_households,
      d.affected_people,
      d.fragile_population,
      severity,
      lat,
      lng,
      `${d.reporter_name.trim()} (LINE)`,
      d.reporter_phone.trim(),
      d.reporter_line_id.trim().replace(/^@/, ""),
      d.photo_data || null,
    ],
  );

  const issueId = rows[0].id as number;
  await pool.query(
    `INSERT INTO issue_updates (issue_id, status, note)
     VALUES ($1, 'open', $2)`,
    [
      issueId,
      `รับแจ้งเหตุผ่านฟอร์ม LINE (${d.reporter_name.trim()}): น้ำเหลือ ${d.water_days_remaining} วัน, ${d.affected_households} ครัวเรือน, ${d.affected_people} คน, เปราะบาง ${d.fragile_population}`,
    ],
  );

  res.status(201).json({
    issueId,
    districtName: subRows[0].dist_name,
    subdistrictName: subRows[0].sub_name,
  });
});
