import crypto from "crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { requireAuth, requireSuperAdmin } from "../middleware/auth.js";

export const usersRouter = Router();

const roleEnum = z.enum([
  "super_admin",
  "executive",
  "admin",
  "amphoe_officer",
  "tambon_officer",
]);

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร")
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/, "ชื่อผู้ใช้ใช้ได้เฉพาะ a-z, 0-9, ., _, -"),
  password: z.string().min(6, "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"),
  full_name: z.string().trim().min(2, "กรุณาระบุชื่อ-นามสกุล"),
  role: roleEnum,
  district_code: z.string().nullable().optional(),
  subdistrict_code: z.string().nullable().optional(),
  organization: z.string().trim().min(2, "กรุณาระบุหน่วยงาน"),
  phone: z.string().trim().optional().default(""),
  line_id: z.string().trim().optional().default(""),
});

const updateUserSchema = z.object({
  full_name: z.string().trim().min(2).optional(),
  role: roleEnum.optional(),
  district_code: z.string().nullable().optional(),
  subdistrict_code: z.string().nullable().optional(),
  organization: z.string().trim().min(2).optional(),
  phone: z.string().trim().optional(),
  line_id: z.string().trim().optional(),
  is_active: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร"),
});

const approveSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
});

const createInviteSchema = z.object({
  role: z.enum(["admin", "executive", "amphoe_officer", "tambon_officer"]),
  district_code: z.string().nullable().optional(),
  subdistrict_code: z.string().nullable().optional(),
  organization: z.string().trim().optional().default(""),
  max_uses: z.number().int().min(1).max(200).optional().default(10),
  expires_days: z.number().int().min(1).max(90).optional().default(7),
});

const bulkImportSchema = z.object({
  rows: z
    .array(
      z.object({
        username: z.string().trim().optional().default(""),
        full_name: z.string().trim().min(2),
        role: z
          .enum(["admin", "executive", "amphoe_officer", "tambon_officer"])
          .optional()
          .default("tambon_officer"),
        district_name: z.string().trim().optional().default(""),
        subdistrict_name: z.string().trim().optional().default(""),
        organization: z.string().trim().optional().default(""),
        phone: z.string().trim().optional().default(""),
        line_id: z.string().trim().optional().default(""),
        password: z.string().optional().default("ddpm1234"),
      }),
    )
    .min(1)
    .max(500),
});

usersRouter.use(requireAuth);

// ─── Delegated Approval Queue (super_admin, admin, amphoe_officer, tambon_officer) ───
usersRouter.get("/pending", async (req, res) => {
  const actor = req.user!;
  if (
    actor.role !== "super_admin" &&
    actor.role !== "admin" &&
    actor.role !== "amphoe_officer" &&
    actor.role !== "tambon_officer"
  ) {
    res.status(403).json({ error: "ไม่มีสิทธิ์ดูคำขอลงทะเบียน" });
    return;
  }

  const where: string[] = ["u.approval_status = 'pending'"];
  const params: unknown[] = [];

  if (actor.role === "admin") {
    where.push("u.role IN ('amphoe_officer', 'tambon_officer')");
  } else if (actor.role === "amphoe_officer") {
    params.push(actor.districtCode);
    where.push(
      `u.role = 'tambon_officer' AND u.district_code = $${params.length}`,
    );
  } else if (actor.role === "tambon_officer") {
    params.push(actor.subdistrictCode);
    where.push(
      `u.role = 'tambon_officer' AND u.subdistrict_code = $${params.length}`,
    );
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.full_name, u.role, u.organization, u.phone, u.line_id,
            u.district_code, d.name_th AS district_name,
            u.subdistrict_code, s.name_th AS subdistrict_name,
            u.is_active, u.approval_status, u.created_at
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     WHERE ${where.join(" AND ")}
     ORDER BY u.created_at DESC`,
    params,
  );
  res.json({ pending: rows });
});

usersRouter.post("/:id/approve", async (req, res) => {
  const actor = req.user!;
  if (
    actor.role !== "super_admin" &&
    actor.role !== "admin" &&
    actor.role !== "amphoe_officer" &&
    actor.role !== "tambon_officer"
  ) {
    res.status(403).json({ error: "ไม่มีสิทธิ์อนุมัติคำขอลงทะเบียน" });
    return;
  }

  const targetId = Number(req.params.id);
  const parsed = approveSchema.safeParse(req.body);
  if (!Number.isInteger(targetId) || targetId <= 0 || !parsed.success) {
    res.status(400).json({ error: "ข้อมูลคำสั่งอนุมัติไม่ถูกต้อง" });
    return;
  }

  const { rows: targetRows } = await pool.query(
    "SELECT * FROM users WHERE id = $1",
    [targetId],
  );
  const target = targetRows[0];
  if (!target) {
    res.status(404).json({ error: "ไม่พบคำขอลงทะเบียนนี้" });
    return;
  }

  if (
    actor.role === "admin" &&
    target.role !== "amphoe_officer" &&
    target.role !== "tambon_officer"
  ) {
    res
      .status(403)
      .json({ error: "ปภ.จังหวัดสามารถอนุมัติได้เฉพาะเจ้าหน้าที่อำเภอและตำบล" });
    return;
  }
  if (
    actor.role === "amphoe_officer" &&
    (target.role !== "tambon_officer" ||
      target.district_code !== actor.districtCode)
  ) {
    res.status(403).json({
      error: "เจ้าหน้าที่อำเภอสามารถอนุมัติได้เฉพาะเจ้าหน้าที่ตำบลในเขตอำเภอของตนเท่านั้น",
    });
    return;
  }
  if (
    actor.role === "tambon_officer" &&
    (target.role !== "tambon_officer" ||
      target.subdistrict_code !== actor.subdistrictCode)
  ) {
    res.status(403).json({
      error: "เจ้าหน้าที่ตำบลสามารถอนุมัติได้เฉพาะเจ้าหน้าที่ในเขตตำบลของตนเท่านั้น",
    });
    return;
  }

  const approved = parsed.data.decision === "approved";
  const { rows } = await pool.query(
    `UPDATE users
     SET approval_status = $1,
         is_active = $2
     WHERE id = $3
     RETURNING id, username, full_name, role, district_code, subdistrict_code, organization, phone, line_id, is_active, approval_status, created_at`,
    [parsed.data.decision, approved, targetId],
  );
  res.json({ user: rows[0] });
});

// ─── Area Invite Links (super_admin, admin, amphoe_officer, tambon_officer) ───
usersRouter.get("/invites", async (req, res) => {
  const actor = req.user!;
  if (
    actor.role !== "super_admin" &&
    actor.role !== "admin" &&
    actor.role !== "amphoe_officer" &&
    actor.role !== "tambon_officer"
  ) {
    res.status(403).json({ error: "ไม่มีสิทธิ์ดูลิงก์เชิญ" });
    return;
  }

  const where: string[] = ["i.expires_at > NOW()"];
  const params: unknown[] = [];
  if (actor.role === "amphoe_officer") {
    params.push(actor.districtCode);
    where.push(`i.district_code = $${params.length}`);
  } else if (actor.role === "tambon_officer") {
    params.push(actor.subdistrictCode);
    where.push(`i.subdistrict_code = $${params.length}`);
  }

  const { rows } = await pool.query(
    `SELECT i.*, d.name_th AS district_name, s.name_th AS subdistrict_name,
            u.full_name AS created_by_name
     FROM user_invites i
     LEFT JOIN districts d ON d.code = i.district_code
     LEFT JOIN subdistricts s ON s.code = i.subdistrict_code
     LEFT JOIN users u ON u.id = i.created_by
     WHERE ${where.join(" AND ")}
     ORDER BY i.created_at DESC
     LIMIT 30`,
    params,
  );
  res.json({ invites: rows });
});

usersRouter.post("/invites", async (req, res) => {
  const actor = req.user!;
  if (
    actor.role !== "super_admin" &&
    actor.role !== "admin" &&
    actor.role !== "amphoe_officer" &&
    actor.role !== "tambon_officer"
  ) {
    res.status(403).json({ error: "ไม่มีสิทธิ์สร้างลิงก์เชิญ" });
    return;
  }

  const parsed = createInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ข้อมูลสร้างลิงก์เชิญไม่ครบถ้วน" });
    return;
  }

  const d = parsed.data;
  let role = d.role;
  let districtCode: string | null = d.district_code || null;
  let subdistrictCode: string | null = d.subdistrict_code || null;

  if (actor.role === "tambon_officer") {
    role = "tambon_officer";
    districtCode = actor.districtCode;
    subdistrictCode = actor.subdistrictCode;
  } else if (actor.role === "amphoe_officer") {
    role = "tambon_officer";
    districtCode = actor.districtCode;
  } else if (actor.role === "admin") {
    if (role !== "amphoe_officer" && role !== "tambon_officer") {
      res.status(403).json({
        error: "ปภ.จังหวัดสร้างลิงก์เชิญได้เฉพาะเจ้าหน้าที่อำเภอและตำบล",
      });
      return;
    }
  }

  if (role === "amphoe_officer") {
    if (!districtCode) {
      res.status(400).json({ error: "กรุณาระบุอำเภอสำหรับลิงก์เชิญ" });
      return;
    }
    subdistrictCode = null;
  } else if (role === "tambon_officer") {
    if (!districtCode || !subdistrictCode) {
      res.status(400).json({ error: "กรุณาระบุอำเภอและตำบลสำหรับลิงก์เชิญ" });
      return;
    }
  } else {
    districtCode = null;
    subdistrictCode = null;
  }

  const token = crypto.randomBytes(6).toString("hex");
  const expiresAt = new Date(
    Date.now() + d.expires_days * 86400_000,
  ).toISOString();

  const { rows } = await pool.query(
    `INSERT INTO user_invites (token, role, district_code, subdistrict_code, organization, max_uses, expires_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      token,
      role,
      districtCode,
      subdistrictCode,
      d.organization,
      d.max_uses,
      expiresAt,
      actor.id,
    ],
  );
  res.status(201).json({ invite: rows[0] });
});

// ─── Scoped Officer Roster (super_admin: all, admin: province+local, amphoe_officer: own district, tambon_officer: own subdistrict) ───
usersRouter.get("/", async (req, res) => {
  const actor = req.user!;
  if (
    actor.role !== "super_admin" &&
    actor.role !== "admin" &&
    actor.role !== "amphoe_officer" &&
    actor.role !== "tambon_officer"
  ) {
    res.status(403).json({ error: "ไม่มีสิทธิ์ดูรายชื่อผู้ใช้งาน" });
    return;
  }

  const { role, districtCode, status, search } = req.query;
  const where: string[] = [];
  const params: unknown[] = [];

  if (actor.role === "admin") {
    where.push("u.role IN ('admin', 'amphoe_officer', 'tambon_officer')");
  } else if (actor.role === "amphoe_officer") {
    params.push(actor.districtCode);
    where.push(
      `u.district_code = $${params.length} AND u.role IN ('amphoe_officer', 'tambon_officer')`,
    );
  } else if (actor.role === "tambon_officer") {
    params.push(actor.subdistrictCode);
    where.push(
      `u.subdistrict_code = $${params.length} AND u.role = 'tambon_officer'`,
    );
  }

  if (role && role !== "all") {
    params.push(role);
    where.push(`u.role = $${params.length}`);
  }
  if (districtCode && districtCode !== "all") {
    params.push(districtCode);
    where.push(`u.district_code = $${params.length}`);
  }
  if (status === "active") {
    where.push("u.is_active = TRUE AND u.approval_status = 'approved'");
  } else if (status === "pending") {
    where.push("u.approval_status = 'pending'");
  } else if (status === "inactive") {
    where.push("u.is_active = FALSE AND u.approval_status != 'pending'");
  }
  if (typeof search === "string" && search.trim()) {
    params.push(`%${search.trim()}%`);
    where.push(
      `(u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR u.organization ILIKE $${params.length} OR u.phone ILIKE $${params.length} OR u.line_id ILIKE $${params.length})`,
    );
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.full_name, u.role, u.organization, u.phone, u.line_id,
            u.district_code, d.name_th AS district_name,
            u.subdistrict_code, s.name_th AS subdistrict_name,
            u.is_active, u.approval_status, u.created_at
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY CASE u.approval_status WHEN 'pending' THEN 0 ELSE 1 END,
     CASE u.role
       WHEN 'super_admin' THEN 0
       WHEN 'admin' THEN 1
       WHEN 'executive' THEN 2
       WHEN 'amphoe_officer' THEN 3
       WHEN 'tambon_officer' THEN 4
     END, u.is_active DESC, u.id ASC`,
    params,
  );

  res.json({ users: rows });
});

usersRouter.post("/", requireSuperAdmin, async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "ข้อมูลผู้ใช้งานไม่ครบถ้วน",
    });
    return;
  }

  const d = parsed.data;
  let districtCode: string | null = d.district_code || null;
  let subdistrictCode: string | null = d.subdistrict_code || null;

  if (d.role === "super_admin" || d.role === "admin" || d.role === "executive") {
    districtCode = null;
    subdistrictCode = null;
  } else if (d.role === "amphoe_officer") {
    if (!districtCode) {
      res.status(400).json({ error: "เจ้าหน้าที่อำเภอต้องระบุอำเภอรับผิดชอบ" });
      return;
    }
    subdistrictCode = null;
  } else if (d.role === "tambon_officer") {
    if (!districtCode || !subdistrictCode) {
      res.status(400).json({ error: "เจ้าหน้าที่ตำบลต้องระบุอำเภอและตำบลรับผิดชอบ" });
      return;
    }
  }

  const { rows: dup } = await pool.query(
    "SELECT id FROM users WHERE LOWER(username) = LOWER($1)",
    [d.username],
  );
  if (dup[0]) {
    res.status(409).json({ error: `ชื่อผู้ใช้ "${d.username}" ถูกใช้งานแล้ว` });
    return;
  }

  const hash = await bcrypt.hash(d.password, 10);
  const cleanLineId = d.line_id.replace(/^@/, "").trim();

  const { rows } = await pool.query(
    `INSERT INTO users (username, password_hash, full_name, role, district_code, subdistrict_code, organization, phone, line_id, is_active, approval_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,'approved')
     RETURNING id, username, full_name, role, district_code, subdistrict_code, organization, phone, line_id, is_active, approval_status, created_at`,
    [
      d.username,
      hash,
      d.full_name,
      d.role,
      districtCode,
      subdistrictCode,
      d.organization,
      d.phone,
      cleanLineId,
    ],
  );

  res.status(201).json({ user: rows[0] });
});

usersRouter.post("/import", requireSuperAdmin, async (req, res) => {
  const parsed = bulkImportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "รูปแบบข้อมูลนำเข้าไม่ถูกต้อง" });
    return;
  }

  const { rows: allDists } = await pool.query(
    "SELECT code, name_th FROM districts",
  );
  const { rows: allSubs } = await pool.query(
    "SELECT code, district_code, name_th FROM subdistricts",
  );

  let created = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (let idx = 0; idx < parsed.data.rows.length; idx++) {
    const row = parsed.data.rows[idx];
    const lineNo = idx + 2;
    const phoneDigits = row.phone.replace(/[^0-9]/g, "");
    const username = (
      row.username ||
      phoneDigits ||
      `officer_${Date.now().toString(36)}_${idx}`
    ).replace(/[^a-zA-Z0-9._-]/g, "");

    const cleanDistName = row.district_name.replace(/^อ\./, "").trim();
    const cleanSubName = row.subdistrict_name.replace(/^ต\./, "").trim();

    const matchedDist = cleanDistName
      ? allDists.find(
          (d) =>
            d.name_th === cleanDistName || d.name_th.includes(cleanDistName),
        )
      : null;
    const matchedSub =
      matchedDist && cleanSubName
        ? allSubs.find(
            (s) =>
              s.district_code === matchedDist.code &&
              (s.name_th.replace(/^ต\./, "") === cleanSubName ||
                s.name_th.includes(cleanSubName)),
          )
        : null;

    let districtCode: string | null = null;
    let subdistrictCode: string | null = null;
    if (row.role === "amphoe_officer") {
      if (!matchedDist) {
        errors.push(`แถว ${lineNo} (${row.full_name}): ไม่พบอำเภอ "${row.district_name}"`);
        continue;
      }
      districtCode = matchedDist.code;
    } else if (row.role === "tambon_officer") {
      if (!matchedDist || !matchedSub) {
        errors.push(
          `แถว ${lineNo} (${row.full_name}): ไม่พบเขต ${row.subdistrict_name} / ${row.district_name}`,
        );
        continue;
      }
      districtCode = matchedDist.code;
      subdistrictCode = matchedSub.code;
    }

    const { rows: dup } = await pool.query(
      "SELECT id FROM users WHERE LOWER(username) = LOWER($1)",
      [username],
    );
    if (dup[0]) {
      skipped += 1;
      continue;
    }

    const org =
      row.organization ||
      (matchedSub && matchedDist
        ? `อบต.${matchedSub.name_th.replace(/^ต\./, "")} อ.${matchedDist.name_th}`
        : matchedDist
          ? `ที่ทำการปกครองอำเภอ${matchedDist.name_th}`
          : "สำนักงาน ปภ. จังหวัดขอนแก่น");

    const pw = row.password && row.password.length >= 6 ? row.password : "ddpm1234";
    const hash = await bcrypt.hash(pw, 10);

    await pool.query(
      `INSERT INTO users (username, password_hash, full_name, role, district_code, subdistrict_code, organization, phone, line_id, is_active, approval_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,'approved')`,
      [
        username,
        hash,
        row.full_name,
        row.role,
        districtCode,
        subdistrictCode,
        org,
        row.phone,
        row.line_id.replace(/^@/, "").trim(),
      ],
    );
    created += 1;
  }

  res.json({ created, skipped, errors });
});

usersRouter.patch("/:id", requireSuperAdmin, async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: "รหัสผู้ใช้งานไม่ถูกต้อง" });
    return;
  }

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "ข้อมูลที่ต้องการแก้ไขไม่ถูกต้อง",
    });
    return;
  }

  const { rows: existingRows } = await pool.query(
    "SELECT * FROM users WHERE id = $1",
    [targetId],
  );
  const existing = existingRows[0];
  if (!existing) {
    res.status(404).json({ error: "ไม่พบผู้ใช้งานนี้" });
    return;
  }

  const d = parsed.data;
  if (targetId === req.user!.id) {
    if (d.is_active === false) {
      res.status(400).json({ error: "ไม่สามารถระงับบัญชีของตนเองได้" });
      return;
    }
    if (d.role && d.role !== "super_admin") {
      res.status(400).json({ error: "ไม่สามารถลดสิทธิ์ Super Admin ของตนเองได้" });
      return;
    }
  }

  const nextRole = d.role ?? existing.role;
  let nextDistrict: string | null =
    d.district_code !== undefined ? d.district_code : existing.district_code;
  let nextSubdistrict: string | null =
    d.subdistrict_code !== undefined
      ? d.subdistrict_code
      : existing.subdistrict_code;

  if (
    nextRole === "super_admin" ||
    nextRole === "admin" ||
    nextRole === "executive"
  ) {
    nextDistrict = null;
    nextSubdistrict = null;
  } else if (nextRole === "amphoe_officer") {
    if (!nextDistrict) {
      res.status(400).json({ error: "เจ้าหน้าที่อำเภอต้องระบุอำเภอรับผิดชอบ" });
      return;
    }
    nextSubdistrict = null;
  } else if (nextRole === "tambon_officer") {
    if (!nextDistrict || !nextSubdistrict) {
      res.status(400).json({ error: "เจ้าหน้าที่ตำบลต้องระบุอำเภอและตำบลรับผิดชอบ" });
      return;
    }
  }

  const nextLineId =
    d.line_id !== undefined
      ? d.line_id.replace(/^@/, "").trim()
      : existing.line_id;

  const { rows } = await pool.query(
    `UPDATE users
     SET full_name = $1,
         role = $2,
         district_code = $3,
         subdistrict_code = $4,
         organization = $5,
         phone = $6,
         line_id = $7,
         is_active = $8
     WHERE id = $9
     RETURNING id, username, full_name, role, district_code, subdistrict_code, organization, phone, line_id, is_active, approval_status, created_at`,
    [
      d.full_name ?? existing.full_name,
      nextRole,
      nextDistrict,
      nextSubdistrict,
      d.organization ?? existing.organization,
      d.phone !== undefined ? d.phone : existing.phone,
      nextLineId,
      d.is_active !== undefined ? d.is_active : existing.is_active,
      targetId,
    ],
  );

  res.json({ user: rows[0] });
});

usersRouter.post("/:id/reset-password", requireSuperAdmin, async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: "รหัสผู้ใช้งานไม่ถูกต้อง" });
    return;
  }

  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "รหัสผ่านใหม่ไม่ถูกต้อง",
    });
    return;
  }

  const hash = await bcrypt.hash(parsed.data.password, 10);
  const { rowCount } = await pool.query(
    "UPDATE users SET password_hash = $1 WHERE id = $2",
    [hash, targetId],
  );
  if (!rowCount) {
    res.status(404).json({ error: "ไม่พบผู้ใช้งานนี้" });
    return;
  }

  res.json({ ok: true });
});
