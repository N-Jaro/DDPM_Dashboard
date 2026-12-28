import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { canManageArea, requireAuth } from "../middleware/auth.js";
import { pushLineText } from "./lineWebhook.js";

export const issuesRouter = Router();

const createIssueSchema = z.object({
  title: z.string().min(2),
  description: z.string().optional().default(""),
  district_code: z.string().min(1),
  subdistrict_code: z.string().min(1),
  village_name: z.string().optional().default(""),
  water_days_remaining: z.number().int().min(0).max(365),
  affected_households: z.number().int().min(0),
  affected_people: z.number().int().min(0),
  fragile_population: z.number().int().min(0),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  reporter_name: z.string().optional(),
  reporter_phone: z.string().optional().default(""),
  reporter_line_id: z.string().optional().default(""),
  photo_data: z.string().max(4_000_000).nullable().optional(),
});

const updateIssueSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved"]).optional(),
  water_days_remaining: z.number().int().min(0).max(365).optional(),
  affected_households: z.number().int().min(0).optional(),
  affected_people: z.number().int().min(0).optional(),
  fragile_population: z.number().int().min(0).optional(),
  note: z.string().optional(),
  release_resource_ids: z.array(z.string()).optional(),
});

const verifyIssueSchema = z.object({
  decision: z.enum(["verified", "rejected"]),
  water_days_remaining: z.number().int().min(0).max(365).optional(),
  affected_households: z.number().int().min(0).optional(),
  affected_people: z.number().int().min(0).optional(),
  fragile_population: z.number().int().min(0).optional(),
  note: z.string().optional().default(""),
});

function computeSeverity(waterDays: number): "critical" | "urgent" | "watch" {
  if (waterDays < 7) return "critical";
  if (waterDays <= 15) return "urgent";
  return "watch";
}

function canUserVerifyIssue(
  user: NonNullable<Express.Request["user"]>,
  row: {
    created_by?: number | null;
    source_channel?: string | null;
    district_code: string;
    subdistrict_code: string;
  },
): boolean {
  if (user.role === "super_admin" || user.role === "admin") {
    return true;
  }
  if (row.source_channel !== "line" && row.created_by === user.id) {
    return false;
  }
  if (
    user.role === "amphoe_officer" &&
    user.districtCode === row.district_code
  ) {
    return true;
  }
  if (
    user.role === "tambon_officer" &&
    row.source_channel === "line" &&
    user.subdistrictCode === row.subdistrict_code
  ) {
    return true;
  }
  return false;
}

issuesRouter.get("/", requireAuth, async (req, res) => {
  const user = req.user!;
  const { status, districtCode, scope } = req.query;

  const where: string[] = [];
  const params: unknown[] = [];

  if (status && status !== "all") {
    if (status === "active") {
      where.push(`i.status != 'resolved' AND i.verification_status != 'rejected'`);
    } else if (status === "pending_verify") {
      where.push(`i.verification_status = 'pending' AND i.status != 'resolved'`);
    } else {
      params.push(status);
      where.push(`i.status = $${params.length}`);
    }
  }
  if (districtCode && districtCode !== "all") {
    params.push(districtCode);
    where.push(`i.district_code = $${params.length}`);
  }
  if (scope === "my_area") {
    if (user.role === "amphoe_officer" && user.districtCode) {
      params.push(user.districtCode);
      where.push(`i.district_code = $${params.length}`);
    } else if (user.role === "tambon_officer" && user.subdistrictCode) {
      params.push(user.subdistrictCode);
      where.push(`i.subdistrict_code = $${params.length}`);
    }
  }

  const { rows } = await pool.query(
    `SELECT i.*,
            d.name_th AS district_name,
            s.name_th AS subdistrict_name,
            vu.full_name AS verified_by_name,
            COALESCE(
              (SELECT json_agg(json_build_object(
                'id', r.id, 'name', r.name, 'kind', r.kind,
                'owner_name', r.owner_name, 'owner_level', r.owner_level,
                'status', r.status
              ))
              FROM resources r WHERE r.borrowed_issue_id = i.id),
              '[]'::json
            ) AS assigned_resources
     FROM drought_issues i
     JOIN districts d ON d.code = i.district_code
     JOIN subdistricts s ON s.code = i.subdistrict_code
     LEFT JOIN users vu ON vu.id = i.verified_by
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY
       CASE WHEN i.status = 'resolved' THEN 2 ELSE 1 END,
       i.water_days_remaining ASC,
       i.fragile_population DESC,
       i.affected_people DESC,
       i.created_at DESC`,
    params,
  );

  const enriched = rows.map((row) => ({
    ...row,
    can_manage: canManageArea(user, row.district_code, row.subdistrict_code),
    can_verify: canUserVerifyIssue(user, row),
  }));

  res.json({ issues: enriched });
});

issuesRouter.post("/", requireAuth, async (req, res) => {
  const user = req.user!;
  if (user.role === "executive") {
    res.status(403).json({ error: "ผู้บริหารมีสิทธิ์ดูข้อมูลเท่านั้น" });
    return;
  }

  const parsed = createIssueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "กรุณากรอกข้อมูลปัญหาภัยแล้งให้ครบถ้วน" });
    return;
  }

  const d = parsed.data;
  // Enforce administrative boundary
  if (!canManageArea(user, d.district_code, d.subdistrict_code)) {
    res
      .status(403)
      .json({ error: "คุณสามารถแจ้งเหตุได้เฉพาะในเขตพื้นที่รับผิดชอบของตนเองเท่านั้น" });
    return;
  }

  let lat = d.latitude;
  let lng = d.longitude;
  if (lat === undefined || lng === undefined) {
    const subRes = await pool.query(
      "SELECT center_lat, center_lng FROM subdistricts WHERE code = $1",
      [d.subdistrict_code],
    );
    if (subRes.rows[0]) {
      lat = subRes.rows[0].center_lat;
      lng = subRes.rows[0].center_lng;
    } else {
      lat = 16.4419;
      lng = 102.836;
    }
  }

  let reporterPhone = d.reporter_phone?.trim() || "";
  if (!reporterPhone) {
    const uRes = await pool.query("SELECT phone FROM users WHERE id = $1", [
      user.id,
    ]);
    reporterPhone = uRes.rows[0]?.phone || "";
  }

  const severity = computeSeverity(d.water_days_remaining);
  const { rows } = await pool.query(
    `INSERT INTO drought_issues (
      title, description, district_code, subdistrict_code, village_name,
      water_days_remaining, affected_households, affected_people, fragile_population,
      severity, status, latitude, longitude, reporter_name, reporter_phone, reporter_line_id, photo_data, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open',$11,$12,$13,$14,$15,$16,$17)
    RETURNING *`,
    [
      d.title,
      d.description,
      d.district_code,
      d.subdistrict_code,
      d.village_name,
      d.water_days_remaining,
      d.affected_households,
      d.affected_people,
      d.fragile_population,
      severity,
      lat,
      lng,
      d.reporter_name?.trim() || user.fullName,
      reporterPhone,
      d.reporter_line_id?.trim().replace(/^@/, "") || "",
      d.photo_data || null,
      user.id,
    ],
  );

  const issue = rows[0];
  await pool.query(
    `INSERT INTO issue_updates (issue_id, status, note, acted_by)
     VALUES ($1, 'open', $2, $3)`,
    [
      issue.id,
      `เปิดแจ้งเหตุ: น้ำเหลือ ${d.water_days_remaining} วัน, ${d.affected_households} ครัวเรือน, ${d.affected_people} คน, กลุ่มเปราะบาง ${d.fragile_population} คน`,
      user.id,
    ],
  );

  res.status(201).json({ issue });
});

issuesRouter.patch("/:id", requireAuth, async (req, res) => {
  const user = req.user!;
  const parsed = updateIssueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลอัปเดตไม่ถูกต้อง" });
    return;
  }

  const { rows } = await pool.query(
    "SELECT * FROM drought_issues WHERE id = $1",
    [req.params.id],
  );
  const issue = rows[0];
  if (!issue) {
    res.status(404).json({ error: "ไม่พบรายการแจ้งเหตุนี้" });
    return;
  }

  if (!canManageArea(user, issue.district_code, issue.subdistrict_code)) {
    res
      .status(403)
      .json({ error: "ไม่มีสิทธิ์แก้ไขรายการแจ้งเหตุนอกเขตพื้นที่รับผิดชอบ" });
    return;
  }

  const d = parsed.data;
  const nextDays = d.water_days_remaining ?? issue.water_days_remaining;
  const nextStatus = d.status ?? issue.status;
  const nextSeverity = computeSeverity(nextDays);

  const updated = await pool.query(
    `UPDATE drought_issues
     SET status = $1,
         water_days_remaining = $2,
         affected_households = $3,
         affected_people = $4,
         fragile_population = $5,
         severity = $6,
         resolved_at = CASE WHEN $1 = 'resolved' THEN COALESCE(resolved_at, NOW()) ELSE NULL END,
         resolution_note = CASE WHEN $1 = 'resolved' AND $7 != '' THEN $7 ELSE resolution_note END,
         updated_at = NOW()
     WHERE id = $8
     RETURNING *`,
    [
      nextStatus,
      nextDays,
      d.affected_households ?? issue.affected_households,
      d.affected_people ?? issue.affected_people,
      d.fragile_population ?? issue.fragile_population,
      nextSeverity,
      d.note || "",
      issue.id,
    ],
  );

  if (d.note || d.status) {
    await pool.query(
      `INSERT INTO issue_updates (issue_id, status, note, acted_by)
       VALUES ($1, $2, $3, $4)`,
      [
        issue.id,
        nextStatus,
        d.note || `เปลี่ยนสถานะเป็น ${nextStatus}`,
        user.id,
      ],
    );
  }

  let releasedCount = 0;
  if (
    nextStatus === "resolved" &&
    Array.isArray(d.release_resource_ids) &&
    d.release_resource_ids.length > 0
  ) {
    const resRows = await pool.query(
      `SELECT * FROM resources
       WHERE borrowed_issue_id = $1 AND id = ANY($2::text[])`,
      [issue.id, d.release_resource_ids],
    );

    for (const resource of resRows.rows) {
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
      await pool.query(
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
         WHERE id = $6`,
        [
          homeLabel,
          lat,
          lng,
          wasBorrowed
            ? "ส่งคืนต้นสังกัดอัตโนมัติหลังปิดงาน พร้อมใช้งาน"
            : "เสร็จภารกิจหลังปิดงาน กลับสู่สถานะพร้อมใช้งาน",
          user.id,
          resource.id,
        ],
      );

      await pool.query(
        `INSERT INTO resource_assignments (
          resource_id, issue_id, action,
          from_district_code, from_subdistrict_code,
          to_district_code, to_subdistrict_code,
          note, acted_by
        ) VALUES ($1,$2,'return',$3,$4,$5,$6,$7,$8)`,
        [
          resource.id,
          issue.id,
          resource.current_district_code,
          resource.current_subdistrict_code,
          resource.owner_district_code,
          resource.owner_subdistrict_code,
          wasBorrowed
            ? `ส่งคืนต้นสังกัด ${resource.owner_name} (ปิดงาน #${issue.id})`
            : `เสร็จภารกิจ กลับฐาน ${resource.owner_name} (ปิดงาน #${issue.id})`,
          user.id,
        ],
      );
      releasedCount += 1;
    }
  }

  if (d.status === "resolved" && issue.reporter_line_user_id) {
    void pushLineText(
      issue.reporter_line_user_id,
      `✅ เรื่องแจ้งเหตุภัยแล้ง #${issue.id} (${issue.village_name || issue.title}) ได้รับการดำเนินการแก้ไขเรียบร้อยแล้วครับ`,
    );
  }

  res.json({ issue: updated.rows[0], released_count: releasedCount });
});

issuesRouter.post("/:id/verify", requireAuth, async (req, res) => {
  const user = req.user!;
  const parsed = verifyIssueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลการตรวจสอบไม่ถูกต้อง" });
    return;
  }

  const { rows } = await pool.query(
    "SELECT * FROM drought_issues WHERE id = $1",
    [req.params.id],
  );
  const issue = rows[0];
  if (!issue) {
    res.status(404).json({ error: "ไม่พบรายการแจ้งเหตุนี้" });
    return;
  }

  if (!canUserVerifyIssue(user, issue)) {
    const isSelf =
      issue.source_channel !== "line" && issue.created_by === user.id;
    res.status(403).json({
      error: isSelf
        ? "ผู้แจ้งเหตุไม่สามารถกดยืนยันเรื่องที่ตนเองแจ้งได้"
        : "ไม่มีสิทธิ์ยืนยันเหตุภัยแล้งนอกเขตพื้นที่รับผิดชอบ",
    });
    return;
  }

  const d = parsed.data;
  const nextDays = d.water_days_remaining ?? issue.water_days_remaining;
  const nextSeverity = computeSeverity(nextDays);
  const isRejected = d.decision === "rejected";
  const nextStatus = isRejected ? "resolved" : issue.status;
  const defaultNote = isRejected
    ? "โทรตรวจสอบแล้ว: แจ้งซ้ำหรือไม่พบเหตุ"
    : "โทรตรวจสอบกับผู้แจ้งเหตุแล้ว ยืนยันเหตุจริง";
  const noteText = d.note?.trim() || defaultNote;

  const updated = await pool.query(
    `UPDATE drought_issues
     SET verification_status = $1,
         verified_by = $2,
         verified_at = NOW(),
         verification_note = $3,
         status = $4,
         water_days_remaining = $5,
         affected_households = $6,
         affected_people = $7,
         fragile_population = $8,
         severity = $9,
         resolved_at = CASE WHEN $10 THEN COALESCE(resolved_at, NOW()) ELSE resolved_at END,
         resolution_note = CASE WHEN $10 THEN $3 ELSE resolution_note END,
         updated_at = NOW()
     WHERE id = $11
     RETURNING *`,
    [
      d.decision,
      user.id,
      noteText,
      nextStatus,
      nextDays,
      d.affected_households ?? issue.affected_households,
      d.affected_people ?? issue.affected_people,
      d.fragile_population ?? issue.fragile_population,
      nextSeverity,
      isRejected,
      issue.id,
    ],
  );

  await pool.query(
    `INSERT INTO issue_updates (issue_id, status, note, acted_by)
     VALUES ($1, $2, $3, $4)`,
    [issue.id, nextStatus, noteText, user.id],
  );

  if (issue.reporter_line_user_id) {
    void pushLineText(
      issue.reporter_line_user_id,
      isRejected
        ? `ℹ️ เรื่องแจ้งเหตุ #${issue.id} ถูกบันทึกเป็น: ${noteText}`
        : `✅ ปภ. ตรวจสอบและยืนยันเรื่องแจ้งเหตุ #${issue.id} (${issue.village_name || issue.title}) เรียบร้อยแล้ว กำลังประสานจัดส่งทรัพยากรเข้าช่วยเหลือครับ`,
    );
  }

  res.json({ issue: updated.rows[0] });
});

issuesRouter.get("/:id/updates", requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT iu.*, u.full_name AS actor_name
     FROM issue_updates iu
     LEFT JOIN users u ON u.id = iu.acted_by
     WHERE iu.issue_id = $1
     ORDER BY iu.created_at DESC`,
    [req.params.id],
  );
  res.json({ updates: rows });
});
