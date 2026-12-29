import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { requireAuth, signToken, type AuthUser } from "../middleware/auth.js";

export const authRouter = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const registerSchema = z.object({
  username: z.string().trim().optional().default(""),
  password: z.string().min(6, "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"),
  full_name: z.string().trim().min(2, "กรุณาระบุชื่อ-นามสกุล"),
  role: z
    .enum(["admin", "executive", "amphoe_officer", "tambon_officer"])
    .optional()
    .default("tambon_officer"),
  district_code: z.string().nullable().optional(),
  subdistrict_code: z.string().nullable().optional(),
  organization: z.string().trim().optional().default(""),
  phone: z.string().trim().min(9, "กรุณาระบุเบอร์โทรศัพท์ให้ถูกต้อง"),
  line_id: z.string().trim().optional().default(""),
  invite_token: z.string().trim().optional().default(""),
});

authRouter.get("/demo-accounts", async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT u.username, u.full_name, u.role, u.organization,
           u.district_code, d.name_th AS district_name,
           u.subdistrict_code, s.name_th AS subdistrict_name
    FROM users u
    LEFT JOIN districts d ON d.code = u.district_code
    LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
    WHERE u.is_active = TRUE
    ORDER BY CASE u.role
      WHEN 'super_admin' THEN 0
      WHEN 'executive' THEN 1
      WHEN 'admin' THEN 2
      WHEN 'amphoe_officer' THEN 3
      WHEN 'tambon_officer' THEN 4
    END, u.id
  `);
  res.json({ accounts: rows });
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน" });
    return;
  }

  const { username, password } = parsed.data;
  const identifier = username.trim();
  const digitsOnly = identifier.replace(/[^0-9]/g, "");
  const { rows } = await pool.query(
    `SELECT u.*, d.name_th AS district_name, s.name_th AS subdistrict_name
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     WHERE LOWER(u.username) = LOWER($1)
        OR ($2 <> '' AND LENGTH($2) >= 9 AND regexp_replace(COALESCE(u.phone, ''), '[^0-9]', '', 'g') = $2)
     ORDER BY u.is_active DESC, u.id ASC
     LIMIT 1`,
    [identifier, digitsOnly],
  );
  const row = rows[0];
  if (!row) {
    res.status(401).json({ error: "ชื่อผู้ใช้ เบอร์โทร หรือรหัสผ่านไม่ถูกต้อง" });
    return;
  }

  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) {
    res.status(401).json({ error: "ชื่อผู้ใช้ เบอร์โทร หรือรหัสผ่านไม่ถูกต้อง" });
    return;
  }

  if (row.approval_status === "pending") {
    res.status(403).json({
      error: "บัญชีของคุณอยู่ระหว่างรอการอนุมัติจากผู้ดูแลระบบหรือเจ้าหน้าที่อำเภอ",
    });
    return;
  }
  if (row.approval_status === "rejected") {
    res.status(403).json({
      error: "คำขอลงทะเบียนนี้ไม่ได้รับการอนุมัติ กรุณาติดต่อ ปภ.จังหวัด",
    });
    return;
  }
  if (!row.is_active) {
    res.status(403).json({
      error: "บัญชีผู้ใช้งานถูกระงับสิทธิ์ชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
    });
    return;
  }

  const user: AuthUser = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    districtCode: row.district_code,
    subdistrictCode: row.subdistrict_code,
    organization: row.organization,
  };

  const token = signToken(user);
  res.json({
    token,
    user: {
      ...user,
      districtName: row.district_name || null,
      subdistrictName: row.subdistrict_name || null,
      phone: row.phone || "",
      lineId: row.line_id || "",
    },
  });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.full_name, u.role, u.organization, u.phone, u.line_id,
            u.district_code, d.name_th AS district_name,
            u.subdistrict_code, s.name_th AS subdistrict_name
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     WHERE u.id = $1 AND u.is_active = TRUE`,
    [req.user!.id],
  );
  if (!rows[0]) {
    res.status(401).json({ error: "บัญชีผู้ใช้งานถูกระงับหรือไม่พบข้อมูล" });
    return;
  }
  const r = rows[0];
  res.json({
    user: {
      id: r.id,
      username: r.username,
      fullName: r.full_name,
      role: r.role,
      districtCode: r.district_code,
      districtName: r.district_name || null,
      subdistrictCode: r.subdistrict_code,
      subdistrictName: r.subdistrict_name || null,
      organization: r.organization,
      phone: r.phone || "",
      lineId: r.line_id || "",
    },
  });
});

authRouter.get("/invite/:token", async (req, res) => {
  const token = String(req.params.token || "").trim();
  const { rows } = await pool.query(
    `SELECT i.*, d.name_th AS district_name, s.name_th AS subdistrict_name
     FROM user_invites i
     LEFT JOIN districts d ON d.code = i.district_code
     LEFT JOIN subdistricts s ON s.code = i.subdistrict_code
     WHERE i.token = $1`,
    [token],
  );
  const inv = rows[0];
  if (!inv) {
    res.status(404).json({ error: "ไม่พบลิงก์เชิญนี้หรือลิงก์ไม่ถูกต้อง" });
    return;
  }
  if (new Date(inv.expires_at).getTime() < Date.now()) {
    res.status(410).json({ error: "ลิงก์เชิญนี้หมดอายุแล้ว กรุณาขอลิงก์ใหม่" });
    return;
  }
  if (inv.used_count >= inv.max_uses) {
    res.status(410).json({ error: "ลิงก์เชิญนี้ถูกใช้งานครบจำนวนแล้ว" });
    return;
  }
  res.json({
    invite: {
      token: inv.token,
      role: inv.role,
      district_code: inv.district_code,
      district_name: inv.district_name || null,
      subdistrict_code: inv.subdistrict_code,
      subdistrict_name: inv.subdistrict_name || null,
      organization: inv.organization || "",
      expires_at: inv.expires_at,
      remaining_uses: Math.max(0, inv.max_uses - inv.used_count),
    },
  });
});

authRouter.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "ข้อมูลลงทะเบียนไม่ครบถ้วน",
    });
    return;
  }

  const d = parsed.data;
  const phoneDigits = d.phone.replace(/[^0-9]/g, "");
  if (phoneDigits.length < 9) {
    res.status(400).json({ error: "กรุณาระบุเบอร์โทรศัพท์ให้ครบ 9–10 หลัก" });
    return;
  }

  let role = d.role;
  let districtCode: string | null = d.district_code || null;
  let subdistrictCode: string | null = d.subdistrict_code || null;
  let organization = d.organization.trim();
  let autoApprove = false;
  let validInviteToken: string | null = null;

  if (d.invite_token) {
    const { rows: invRows } = await pool.query(
      "SELECT * FROM user_invites WHERE token = $1",
      [d.invite_token],
    );
    const inv = invRows[0];
    if (!inv) {
      res.status(400).json({ error: "ลิงก์เชิญไม่ถูกต้อง" });
      return;
    }
    if (new Date(inv.expires_at).getTime() < Date.now()) {
      res.status(410).json({ error: "ลิงก์เชิญหมดอายุแล้ว" });
      return;
    }
    if (inv.used_count >= inv.max_uses) {
      res.status(410).json({ error: "ลิงก์เชิญถูกใช้งานครบจำนวนแล้ว" });
      return;
    }
    role = inv.role;
    districtCode = inv.district_code;
    subdistrictCode = inv.subdistrict_code;
    if (!organization && inv.organization) organization = inv.organization;
    autoApprove = true;
    validInviteToken = inv.token;
  } else {
    // Public self-registration only permits local officer roles
    if (role !== "amphoe_officer" && role !== "tambon_officer") {
      res.status(400).json({
        error: "การลงทะเบียนด้วยตนเองรองรับเฉพาะเจ้าหน้าที่อำเภอและเจ้าหน้าที่ตำบล",
      });
      return;
    }
  }

  if (role === "amphoe_officer") {
    if (!districtCode) {
      res.status(400).json({ error: "กรุณาเลือกอำเภอรับผิดชอบ" });
      return;
    }
    subdistrictCode = null;
  } else if (role === "tambon_officer") {
    if (!districtCode || !subdistrictCode) {
      res.status(400).json({ error: "กรุณาเลือกอำเภอและตำบลรับผิดชอบ" });
      return;
    }
  } else {
    districtCode = null;
    subdistrictCode = null;
  }

  if (!organization) {
    if (subdistrictCode) {
      const { rows: sRows } = await pool.query(
        `SELECT s.name_th, dist.name_th AS dist_name
         FROM subdistricts s JOIN districts dist ON dist.code = s.district_code
         WHERE s.code = $1`,
        [subdistrictCode],
      );
      if (sRows[0]) {
        organization = `อบต.${sRows[0].name_th.replace(/^ต\./, "")} อ.${sRows[0].dist_name}`;
      }
    } else if (districtCode) {
      const { rows: dRows } = await pool.query(
        "SELECT name_th FROM districts WHERE code = $1",
        [districtCode],
      );
      if (dRows[0]) {
        organization = `ที่ทำการปกครองอำเภอ${dRows[0].name_th}`;
      }
    }
    if (!organization) organization = "สำนักงาน ปภ. จังหวัดขอนแก่น";
  }

  const finalUsername = d.username
    ? d.username.replace(/[^a-zA-Z0-9._-]/g, "")
    : phoneDigits;
  if (finalUsername.length < 3) {
    res.status(400).json({ error: "ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร" });
    return;
  }

  const { rows: dup } = await pool.query(
    `SELECT id FROM users
     WHERE LOWER(username) = LOWER($1)
        OR regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') = $2`,
    [finalUsername, phoneDigits],
  );
  if (dup[0]) {
    res.status(409).json({
      error: "ชื่อผู้ใช้หรือเบอร์โทรศัพท์นี้มีบัญชีในระบบแล้ว กรุณาเข้าสู่ระบบ",
    });
    return;
  }

  const hash = await bcrypt.hash(d.password, 10);
  const cleanLineId = d.line_id.replace(/^@/, "").trim();

  const { rows: createdRows } = await pool.query(
    `INSERT INTO users (
       username, password_hash, full_name, role,
       district_code, subdistrict_code, organization,
       phone, line_id, is_active, approval_status
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      finalUsername,
      hash,
      d.full_name,
      role,
      districtCode,
      subdistrictCode,
      organization,
      d.phone,
      cleanLineId,
      autoApprove,
      autoApprove ? "approved" : "pending",
    ],
  );
  const created = createdRows[0];

  if (validInviteToken) {
    await pool.query(
      "UPDATE user_invites SET used_count = used_count + 1 WHERE token = $1",
      [validInviteToken],
    );
  }

  if (autoApprove) {
    const authUser: AuthUser = {
      id: created.id,
      username: created.username,
      fullName: created.full_name,
      role: created.role,
      districtCode: created.district_code,
      subdistrictCode: created.subdistrict_code,
      organization: created.organization,
    };
    const token = signToken(authUser);
    res.status(201).json({
      autoApproved: true,
      token,
      user: {
        ...authUser,
        phone: created.phone || "",
        lineId: created.line_id || "",
      },
    });
    return;
  }

  res.status(201).json({
    autoApproved: false,
    message:
      "ส่งคำขอลงทะเบียนเรียบร้อยแล้ว กรุณารอผู้ดูแลระบบหรือเจ้าหน้าที่อำเภออนุมัติสิทธิ์",
    username: created.username,
  });
});
