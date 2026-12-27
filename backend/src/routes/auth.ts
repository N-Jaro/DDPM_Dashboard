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
  const { rows } = await pool.query(
    `SELECT u.*, d.name_th AS district_name, s.name_th AS subdistrict_name
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     WHERE u.username = $1 AND u.is_active = TRUE`,
    [username.trim()],
  );
  const row = rows[0];
  if (!row) {
    res.status(401).json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" });
    return;
  }

  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) {
    res.status(401).json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" });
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
    },
  });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.full_name, u.role, u.organization, u.phone,
            u.district_code, d.name_th AS district_name,
            u.subdistrict_code, s.name_th AS subdistrict_name
     FROM users u
     LEFT JOIN districts d ON d.code = u.district_code
     LEFT JOIN subdistricts s ON s.code = u.subdistrict_code
     WHERE u.id = $1`,
    [req.user!.id],
  );
  if (!rows[0]) {
    res.status(404).json({ error: "ไม่พบข้อมูลผู้ใช้งาน" });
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
    },
  });
});
