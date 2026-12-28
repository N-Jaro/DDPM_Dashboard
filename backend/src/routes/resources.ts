import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import {
  canManageArea,
  canManageResource,
  requireAuth,
} from "../middleware/auth.js";

export const resourcesRouter = Router();

const createResourceSchema = z.object({
  name: z.string().min(2),
  category: z.enum(["water_source", "pump", "vehicle", "machine", "other"]),
  kind: z.string().min(1),
  spec: z.string().optional().default(""),
  status: z
    .enum(["available", "in_use", "borrowed", "in_transit", "maintenance"])
    .optional()
    .default("available"),
  owner_level: z.enum(["province", "amphoe", "tambon"]),
  owner_name: z.string().min(2),
  owner_contact_name: z.string().optional().default(""),
  owner_contact_phone: z.string().optional().default(""),
  owner_contact_line_id: z.string().optional().default(""),
  owner_district_code: z.string().nullable().optional(),
  owner_subdistrict_code: z.string().nullable().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  water_capacity_m3: z.number().min(0).nullable().optional(),
  water_current_m3: z.number().min(0).nullable().optional(),
  water_percent: z.number().int().min(0).max(100).nullable().optional(),
  photo_data: z.string().max(4_000_000).nullable().optional(),
  notes: z.string().optional().default(""),
});

const waterLevelSchema = z.object({
  water_capacity_m3: z.number().min(0).nullable().optional(),
  water_current_m3: z.number().min(0).nullable().optional(),
  water_percent: z.number().int().min(0).max(100).nullable().optional(),
  photo_data: z.string().max(4_000_000).nullable().optional(),
  notes: z.string().optional(),
});

const statusSchema = z.object({
  status: z.enum([
    "available",
    "in_use",
    "borrowed",
    "in_transit",
    "maintenance",
  ]),
  notes: z.string().optional(),
});

const borrowSchema = z.object({
  target_district_code: z.string().min(1),
  target_subdistrict_code: z.string().nullable().optional(),
  borrowed_by_org: z.string().optional().default(""),
  issue_id: z.number().int().positive().nullable().optional(),
  expected_return_at: z.string().nullable().optional(),
  note: z.string().optional().default(""),
  owner_contacted: z.boolean().optional().default(false),
});

function isWithinOwnerBoundary(
  resource: {
    owner_level: string;
    owner_district_code: string | null;
    owner_subdistrict_code: string | null;
  },
  targetDistrictCode: string,
  targetSubdistrictCode: string | null | undefined,
): boolean {
  // DEMO QUESTION (confirm with DDPM officer):
  // Province-level resources dispatched to an Amphoe/Tambon currently count as "borrowed".
  if (resource.owner_level === "province") return false;
  if (resource.owner_level === "amphoe") {
    return Boolean(
      resource.owner_district_code &&
        targetDistrictCode === resource.owner_district_code,
    );
  }
  if (resource.owner_level === "tambon") {
    return Boolean(
      resource.owner_subdistrict_code &&
        targetSubdistrictCode &&
        targetSubdistrictCode === resource.owner_subdistrict_code,
    );
  }
  return false;
}

resourcesRouter.get("/", requireAuth, async (req, res) => {
  const user = req.user!;
  const { category, status, districtCode, borrowedOnly, scope, search } =
    req.query;

  const where: string[] = [];
  const params: unknown[] = [];

  if (category && category !== "all") {
    params.push(category);
    where.push(`r.category = $${params.length}`);
  }
  if (status && status !== "all") {
    params.push(status);
    where.push(`r.status = $${params.length}`);
  }
  if (borrowedOnly === "true") {
    where.push(`r.is_borrowed = TRUE`);
  }
  if (districtCode && districtCode !== "all") {
    params.push(districtCode);
    where.push(
      `(r.owner_district_code = $${params.length} OR r.current_district_code = $${params.length})`,
    );
  }
  if (scope === "my_area") {
    if (user.role === "amphoe_officer" && user.districtCode) {
      params.push(user.districtCode);
      where.push(
        `(r.owner_district_code = $${params.length} OR r.current_district_code = $${params.length})`,
      );
    } else if (user.role === "tambon_officer" && user.subdistrictCode) {
      params.push(user.subdistrictCode);
      where.push(
        `(r.owner_subdistrict_code = $${params.length} OR r.current_subdistrict_code = $${params.length})`,
      );
    }
  }
  if (typeof search === "string" && search.trim()) {
    params.push(`%${search.trim()}%`);
    where.push(
      `(r.name ILIKE $${params.length} OR r.kind ILIKE $${params.length} OR r.owner_name ILIKE $${params.length} OR r.current_location_label ILIKE $${params.length})`,
    );
  }

  const { rows } = await pool.query(
    `SELECT r.*,
            od.name_th AS owner_district_name,
            os.name_th AS owner_subdistrict_name,
            COALESCE(os.center_lat, od.center_lat, 16.4419) AS owner_lat,
            COALESCE(os.center_lng, od.center_lng, 102.836) AS owner_lng,
            cd.name_th AS current_district_name,
            cs.name_th AS current_subdistrict_name,
            di.title AS borrowed_issue_title,
            (r.is_borrowed = TRUE AND (
              (r.expected_return_at IS NOT NULL AND r.expected_return_at < CURRENT_DATE)
              OR (r.expected_return_at IS NULL AND r.borrowed_at < NOW() - INTERVAL '7 days')
            )) AS is_overdue,
            COALESCE(NULLIF(r.owner_contact_name, ''), ou_sub.full_name, ou_dist.full_name, ou_admin.full_name, r.owner_name) AS owner_contact_name,
            COALESCE(NULLIF(r.owner_contact_phone, ''), NULLIF(ou_sub.phone, ''), NULLIF(ou_dist.phone, ''), NULLIF(ou_admin.phone, ''), '043-246-700') AS owner_contact_phone,
            COALESCE(NULLIF(r.owner_contact_line_id, ''), NULLIF(ou_sub.line_id, ''), NULLIF(ou_dist.line_id, ''), NULLIF(ou_admin.line_id, ''), '') AS owner_contact_line_id
     FROM resources r
     LEFT JOIN districts od ON od.code = r.owner_district_code
     LEFT JOIN subdistricts os ON os.code = r.owner_subdistrict_code
     LEFT JOIN districts cd ON cd.code = r.current_district_code
     LEFT JOIN subdistricts cs ON cs.code = r.current_subdistrict_code
     LEFT JOIN drought_issues di ON di.id = r.borrowed_issue_id
     LEFT JOIN LATERAL (
       SELECT full_name, phone, line_id FROM users
       WHERE role = 'tambon_officer' AND subdistrict_code = r.owner_subdistrict_code AND is_active = TRUE
       LIMIT 1
     ) ou_sub ON r.owner_subdistrict_code IS NOT NULL
     LEFT JOIN LATERAL (
       SELECT full_name, phone, line_id FROM users
       WHERE role = 'amphoe_officer' AND district_code = r.owner_district_code AND is_active = TRUE
       LIMIT 1
     ) ou_dist ON r.owner_district_code IS NOT NULL
     LEFT JOIN LATERAL (
       SELECT full_name, phone, line_id FROM users
       WHERE role = 'admin' AND is_active = TRUE
       LIMIT 1
     ) ou_admin ON TRUE
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY r.is_borrowed DESC, r.updated_at DESC`,
    params,
  );

  const enriched = rows.map((r) => ({
    ...r,
    can_manage: canManageResource(user, r),
  }));

  res.json({ resources: enriched });
});

resourcesRouter.post("/", requireAuth, async (req, res) => {
  const user = req.user!;
  if (user.role === "executive") {
    res.status(403).json({ error: "ผู้บริหารมีสิทธิ์ดูข้อมูลเท่านั้น" });
    return;
  }

  const parsed = createResourceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลทรัพยากรไม่ครบถ้วน" });
    return;
  }
  const d = parsed.data;

  // Auto-scope district/subdistrict for local officers
  const ownerDistrictCode =
    user.role === "super_admin" || user.role === "admin"
      ? d.owner_district_code || null
      : user.districtCode;
  const ownerSubdistrictCode =
    user.role === "tambon_officer"
      ? user.subdistrictCode
      : d.owner_subdistrict_code || null;

  if (!canManageArea(user, ownerDistrictCode, ownerSubdistrictCode)) {
    res.status(403).json({ error: "คุณสามารถเพิ่มทรัพยากรได้เฉพาะในเขตพื้นที่รับผิดชอบเท่านั้น" });
    return;
  }

  let lat = d.latitude;
  let lng = d.longitude;
  let locLabel = d.owner_name;

  if (ownerSubdistrictCode) {
    const { rows } = await pool.query(
      `SELECT s.name_th, s.center_lat, s.center_lng, dist.name_th AS dist_name
       FROM subdistricts s JOIN districts dist ON dist.code = s.district_code
       WHERE s.code = $1`,
      [ownerSubdistrictCode],
    );
    if (rows[0]) {
      lat ??= rows[0].center_lat;
      lng ??= rows[0].center_lng;
      locLabel = `${rows[0].name_th} อ.${rows[0].dist_name}`;
    }
  } else if (ownerDistrictCode) {
    const { rows } = await pool.query(
      "SELECT name_th, center_lat, center_lng FROM districts WHERE code = $1",
      [ownerDistrictCode],
    );
    if (rows[0]) {
      lat ??= rows[0].center_lat;
      lng ??= rows[0].center_lng;
      locLabel = `อ.${rows[0].name_th}`;
    }
  }

  const cap = d.water_capacity_m3 ?? null;
  let curr = d.water_current_m3 ?? null;
  let pct = d.water_percent ?? null;
  if (cap && cap > 0) {
    if (curr !== null && pct === null) {
      pct = Math.max(0, Math.min(100, Math.round((curr / cap) * 100)));
    } else if (pct !== null && curr === null) {
      curr = Math.round((cap * pct) / 100);
    }
  }

  const id = `RES-${Date.now().toString(36).toUpperCase()}`;
  const { rows } = await pool.query(
    `INSERT INTO resources (
      id, name, category, kind, spec, status,
      owner_level, owner_name, owner_contact_name, owner_contact_phone, owner_contact_line_id,
      owner_district_code, owner_subdistrict_code,
      current_district_code, current_subdistrict_code, current_location_label,
      is_borrowed, latitude, longitude, water_capacity_m3, water_current_m3, water_percent, notes, updated_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,FALSE,$17,$18,$19,$20,$21,$22,$23)
    RETURNING *`,
    [
      id,
      d.name,
      d.category,
      d.kind,
      d.spec,
      d.status,
      d.owner_level,
      d.owner_name,
      d.owner_contact_name.trim() || null,
      d.owner_contact_phone.trim() || null,
      d.owner_contact_line_id.trim().replace(/^@/, "") || null,
      ownerDistrictCode,
      ownerSubdistrictCode,
      ownerDistrictCode,
      ownerSubdistrictCode,
      locLabel,
      lat ?? 16.4419,
      lng ?? 102.836,
      cap,
      curr,
      pct,
      d.notes,
      user.id,
    ],
  );

  res.status(201).json({ resource: rows[0] });
});

resourcesRouter.patch("/:id/status", requireAuth, async (req, res) => {
  const user = req.user!;
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "สถานะไม่ถูกต้อง" });
    return;
  }

  const { rows } = await pool.query("SELECT * FROM resources WHERE id = $1", [
    req.params.id,
  ]);
  const resource = rows[0];
  if (!resource) {
    res.status(404).json({ error: "ไม่พบทรัพยากรนี้" });
    return;
  }

  if (!canManageResource(user, resource)) {
    res
      .status(403)
      .json({ error: "ไม่มีสิทธิ์แก้ไขทรัพยากรนอกเขตพื้นที่รับผิดชอบ" });
    return;
  }

  const nextStatus = parsed.data.status;
  const nextNotes =
    parsed.data.notes !== undefined ? parsed.data.notes : resource.notes;

  const updated =
    nextStatus === "available" && !resource.is_borrowed && resource.borrowed_issue_id
      ? await pool.query(
          `UPDATE resources
           SET status = $1,
               borrowed_issue_id = NULL,
               current_district_code = owner_district_code,
               current_subdistrict_code = owner_subdistrict_code,
               notes = $2,
               updated_by = $3,
               updated_at = NOW()
           WHERE id = $4 RETURNING *`,
          [nextStatus, nextNotes, user.id, resource.id],
        )
      : await pool.query(
          `UPDATE resources
           SET status = $1, notes = $2, updated_by = $3, updated_at = NOW()
           WHERE id = $4 RETURNING *`,
          [nextStatus, nextNotes, user.id, resource.id],
        );

  await pool.query(
    `INSERT INTO resource_assignments (resource_id, action, from_district_code, from_subdistrict_code, to_district_code, to_subdistrict_code, note, acted_by)
     VALUES ($1, 'status_change', $2, $3, $2, $3, $4, $5)`,
    [
      resource.id,
      resource.current_district_code,
      resource.current_subdistrict_code,
      `เปลี่ยนสถานะเป็น ${nextStatus}${parsed.data.notes ? `: ${parsed.data.notes}` : ""}`,
      user.id,
    ],
  );

  res.json({ resource: updated.rows[0] });
});

resourcesRouter.patch("/:id/water-level", requireAuth, async (req, res) => {
  const user = req.user!;
  const parsed = waterLevelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลปริมาณน้ำไม่ถูกต้อง" });
    return;
  }

  const { rows } = await pool.query("SELECT * FROM resources WHERE id = $1", [
    req.params.id,
  ]);
  const resource = rows[0];
  if (!resource) {
    res.status(404).json({ error: "ไม่พบแหล่งน้ำนี้" });
    return;
  }
  if (!canManageResource(user, resource)) {
    res
      .status(403)
      .json({ error: "ไม่มีสิทธิ์อัปเดตแหล่งน้ำนอกเขตพื้นที่รับผิดชอบ" });
    return;
  }

  const cap =
    parsed.data.water_capacity_m3 !== undefined
      ? parsed.data.water_capacity_m3
      : resource.water_capacity_m3;
  let curr =
    parsed.data.water_current_m3 !== undefined
      ? parsed.data.water_current_m3
      : resource.water_current_m3;
  let pct =
    parsed.data.water_percent !== undefined
      ? parsed.data.water_percent
      : resource.water_percent;

  if (cap && cap > 0) {
    if (
      parsed.data.water_current_m3 !== undefined &&
      parsed.data.water_percent === undefined &&
      curr !== null
    ) {
      pct = Math.max(0, Math.min(100, Math.round((curr / cap) * 100)));
    } else if (
      parsed.data.water_percent !== undefined &&
      parsed.data.water_current_m3 === undefined &&
      pct !== null
    ) {
      curr = Math.round((cap * pct) / 100);
    }
  }

  const nextStatus =
    pct !== null && pct < 20 ? "in_use" : "available";

  const updated = await pool.query(
    `UPDATE resources
     SET water_capacity_m3 = $1,
         water_current_m3 = $2,
         water_percent = $3,
         status = $4,
         photo_data = COALESCE($5, photo_data),
         notes = COALESCE($6, notes),
         updated_by = $7,
         updated_at = NOW()
     WHERE id = $8
     RETURNING *`,
    [
      cap,
      curr,
      pct,
      nextStatus,
      parsed.data.photo_data ?? null,
      parsed.data.notes ?? null,
      user.id,
      resource.id,
    ],
  );

  const summaryNote = `อัปเดตปริมาณน้ำคงเหลือ: ${curr !== null ? `${Number(curr).toLocaleString()} ลบ.ม.` : ""}${pct !== null ? ` (${pct}%)` : ""}`.trim();
  await pool.query(
    `INSERT INTO resource_assignments (resource_id, action, from_district_code, from_subdistrict_code, to_district_code, to_subdistrict_code, note, acted_by)
     VALUES ($1, 'status_change', $2, $3, $2, $3, $4, $5)`,
    [
      resource.id,
      resource.current_district_code,
      resource.current_subdistrict_code,
      summaryNote,
      user.id,
    ],
  );

  res.json({ resource: updated.rows[0] });
});

resourcesRouter.post("/:id/borrow", requireAuth, async (req, res) => {
  const user = req.user!;
  const parsed = borrowSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "กรุณาระบุพื้นที่ปลายทางและหน่วยงานที่ยืมใช้งาน" });
    return;
  }

  const { rows } = await pool.query("SELECT * FROM resources WHERE id = $1", [
    req.params.id,
  ]);
  const resource = rows[0];
  if (!resource) {
    res.status(404).json({ error: "ไม่พบทรัพยากรนี้" });
    return;
  }

  const d = parsed.data;
  const canManageRes = canManageResource(user, resource);
  const canBorrowIntoOwnArea =
    canManageArea(
      user,
      d.target_district_code,
      d.target_subdistrict_code ?? null,
    ) &&
    resource.status === "available" &&
    Boolean(d.owner_contacted);

  if (!canManageRes && !canBorrowIntoOwnArea) {
    res.status(403).json({
      error:
        "ไม่มีสิทธิ์มอบหมายทรัพยากรนี้ (หากยืมเข้าเขตตนเอง ต้องเลือกทรัพยากรที่พร้อมใช้และยืนยันการประสานเจ้าของก่อน)",
    });
    return;
  }

  const sameBoundary = isWithinOwnerBoundary(
    resource,
    d.target_district_code,
    d.target_subdistrict_code,
  );

  let lat = resource.latitude;
  let lng = resource.longitude;
  let locLabel = d.borrowed_by_org?.trim() || resource.owner_name;

  if (d.target_subdistrict_code) {
    const subRes = await pool.query(
      `SELECT s.name_th, s.center_lat, s.center_lng, dist.name_th AS dist_name
       FROM subdistricts s JOIN districts dist ON dist.code = s.district_code
       WHERE s.code = $1`,
      [d.target_subdistrict_code],
    );
    if (subRes.rows[0]) {
      lat = subRes.rows[0].center_lat;
      lng = subRes.rows[0].center_lng;
      locLabel = `${subRes.rows[0].name_th} อ.${subRes.rows[0].dist_name}`;
    }
  } else {
    const distRes = await pool.query(
      "SELECT name_th, center_lat, center_lng FROM districts WHERE code = $1",
      [d.target_district_code],
    );
    if (distRes.rows[0]) {
      lat = distRes.rows[0].center_lat;
      lng = distRes.rows[0].center_lng;
      locLabel = `อ.${distRes.rows[0].name_th}`;
    }
  }

  // If linked to a specific issue, move pin near the issue and set issue to in_progress
  if (d.issue_id) {
    const issRes = await pool.query(
      "SELECT latitude, longitude, status FROM drought_issues WHERE id = $1",
      [d.issue_id],
    );
    if (issRes.rows[0]) {
      lat = issRes.rows[0].latitude + 0.003;
      lng = issRes.rows[0].longitude + 0.003;
      if (issRes.rows[0].status === "open") {
        await pool.query(
          "UPDATE drought_issues SET status = 'in_progress', updated_at = NOW() WHERE id = $1",
          [d.issue_id],
        );
      }
      await pool.query(
        `INSERT INTO issue_updates (issue_id, status, note, acted_by)
         VALUES ($1, 'in_progress', $2, $3)`,
        [
          d.issue_id,
          sameBoundary
            ? `ส่งทรัพยากรในสังกัด "${resource.name}" (${resource.owner_name}) เข้าช่วยเหลือ`
            : `ยืมทรัพยากร "${resource.name}" (สังกัด ${resource.owner_name}) เข้าช่วยเหลือ`,
          user.id,
        ],
      );
    }
  }

  const borrowerOrg = sameBoundary
    ? null
    : d.borrowed_by_org?.trim() || locLabel;

  const updated = await pool.query(
    `UPDATE resources
     SET status = $1,
         is_borrowed = $2,
         current_district_code = $3,
         current_subdistrict_code = $4,
         current_location_label = $5,
         borrowed_by_org = $6,
         borrowed_issue_id = $7,
         borrowed_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
         expected_return_at = $8,
         latitude = $9,
         longitude = $10,
         notes = $11,
         updated_by = $12,
         updated_at = NOW()
     WHERE id = $13
     RETURNING *`,
    [
      sameBoundary ? "in_use" : "borrowed",
      !sameBoundary,
      d.target_district_code,
      d.target_subdistrict_code || null,
      locLabel,
      borrowerOrg,
      d.issue_id || null,
      sameBoundary ? null : d.expected_return_at || null,
      lat,
      lng,
      d.note ||
        (sameBoundary
          ? `กำลังปฏิบัติงานในพื้นที่ ${locLabel}`
          : `ให้ยืมใช้งานที่ ${locLabel}`),
      user.id,
      resource.id,
    ],
  );

  await pool.query(
    `INSERT INTO resource_assignments (
      resource_id, issue_id, action,
      from_district_code, from_subdistrict_code,
      to_district_code, to_subdistrict_code,
      borrowed_by_org, note, acted_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      resource.id,
      d.issue_id || null,
      sameBoundary ? "assign" : "borrow",
      resource.current_district_code,
      resource.current_subdistrict_code,
      d.target_district_code,
      d.target_subdistrict_code || null,
      borrowerOrg,
      d.note
        ? `${d.owner_contacted && !sameBoundary ? "[ประสานเจ้าของแล้ว] " : ""}${d.note}`
        : sameBoundary
          ? `ส่งลงพื้นที่ในเขตสังกัด ${locLabel}`
          : `${d.owner_contacted ? "[ประสานเจ้าของแล้ว] " : ""}ยืมไปช่วยพื้นที่ ${locLabel}`,
      user.id,
    ],
  );

  res.json({
    resource: updated.rows[0],
    mode: sameBoundary ? "dispatch" : "borrow",
  });
});

resourcesRouter.post("/:id/return", requireAuth, async (req, res) => {
  const user = req.user!;
  const { rows } = await pool.query("SELECT * FROM resources WHERE id = $1", [
    req.params.id,
  ]);
  const resource = rows[0];
  if (!resource) {
    res.status(404).json({ error: "ไม่พบทรัพยากรนี้" });
    return;
  }

  if (!canManageResource(user, resource)) {
    res
      .status(403)
      .json({ error: "ไม่มีสิทธิ์ส่งคืนทรัพยากรนี้" });
    return;
  }

  let lat = resource.latitude;
  let lng = resource.longitude;
  let homeLabel = resource.owner_name;

  if (resource.owner_subdistrict_code) {
    const subRes = await pool.query(
      `SELECT s.name_th, s.center_lat, s.center_lng, dist.name_th AS dist_name
       FROM subdistricts s JOIN districts dist ON dist.code = s.district_code
       WHERE s.code = $1`,
      [resource.owner_subdistrict_code],
    );
    if (subRes.rows[0]) {
      lat = subRes.rows[0].center_lat;
      lng = subRes.rows[0].center_lng;
      homeLabel = `${subRes.rows[0].name_th} อ.${subRes.rows[0].dist_name}`;
    }
  } else if (resource.owner_district_code) {
    const distRes = await pool.query(
      "SELECT name_th, center_lat, center_lng FROM districts WHERE code = $1",
      [resource.owner_district_code],
    );
    if (distRes.rows[0]) {
      lat = distRes.rows[0].center_lat;
      lng = distRes.rows[0].center_lng;
      homeLabel = `อ.${distRes.rows[0].name_th}`;
    }
  }

  const wasBorrowed = Boolean(resource.is_borrowed);
  const updated = await pool.query(
    `UPDATE resources
     SET status = 'available',
         is_borrowed = FALSE,
         current_district_code = owner_district_code,
         current_subdistrict_code = owner_subdistrict_code,
         current_location_label = $1,
         borrowed_by_org = NULL,
         borrowed_issue_id = NULL,
         borrowed_at = NULL,
         expected_return_at = NULL,
         latitude = $2,
         longitude = $3,
         notes = $4,
         updated_by = $5,
         updated_at = NOW()
     WHERE id = $6
     RETURNING *`,
    [
      homeLabel,
      lat,
      lng,
      wasBorrowed
        ? "ส่งคืนต้นสังกัดเรียบร้อย พร้อมใช้งาน"
        : "เสร็จภารกิจในพื้นที่ กลับสู่สถานะพร้อมใช้งาน",
      user.id,
      resource.id,
    ],
  );

  await pool.query(
    `INSERT INTO resource_assignments (
      resource_id, action,
      from_district_code, from_subdistrict_code,
      to_district_code, to_subdistrict_code,
      note, acted_by
    ) VALUES ($1,'return',$2,$3,$4,$5,$6,$7)`,
    [
      resource.id,
      resource.current_district_code,
      resource.current_subdistrict_code,
      resource.owner_district_code,
      resource.owner_subdistrict_code,
      wasBorrowed
        ? `ส่งคืนต้นสังกัด ${resource.owner_name}`
        : `เสร็จภารกิจ กลับฐาน ${resource.owner_name}`,
      user.id,
    ],
  );

  res.json({ resource: updated.rows[0] });
});

resourcesRouter.get("/:id/history", requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT ra.*, u.full_name AS actor_name
     FROM resource_assignments ra
     LEFT JOIN users u ON u.id = ra.acted_by
     WHERE ra.resource_id = $1
     ORDER BY ra.created_at DESC
     LIMIT 30`,
    [req.params.id],
  );
  res.json({ history: rows });
});
