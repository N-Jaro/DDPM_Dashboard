import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export type UserRole =
  | "super_admin"
  | "executive"
  | "admin"
  | "amphoe_officer"
  | "tambon_officer";

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  districtCode: string | null;
  subdistrictCode: string | null;
  organization: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET =
  process.env.JWT_SECRET || "ddpm-khonkaen-drought-v2-secret-key";

export function signToken(user: AuthUser): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: "7d" });
}

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" });
    return;
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as AuthUser;
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" });
  }
}

export function requireSuperAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.user?.role !== "super_admin") {
    res
      .status(403)
      .json({ error: "เฉพาะผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น" });
    return;
  }
  next();
}

export function canManageArea(
  user: AuthUser,
  districtCode: string | null,
  subdistrictCode: string | null,
): boolean {
  if (user.role === "super_admin" || user.role === "admin") return true;
  if (user.role === "executive") return false;
  if (user.role === "amphoe_officer") {
    return Boolean(user.districtCode && user.districtCode === districtCode);
  }
  if (user.role === "tambon_officer") {
    return Boolean(
      user.subdistrictCode && user.subdistrictCode === subdistrictCode,
    );
  }
  return false;
}

export function canManageResource(
  user: AuthUser,
  resource: {
    owner_district_code: string | null;
    owner_subdistrict_code: string | null;
    current_district_code: string | null;
    current_subdistrict_code: string | null;
  },
): boolean {
  if (user.role === "super_admin" || user.role === "admin") return true;
  if (user.role === "executive") return false;
  if (user.role === "amphoe_officer") {
    return (
      (Boolean(user.districtCode) &&
        user.districtCode === resource.owner_district_code) ||
      (Boolean(user.districtCode) &&
        user.districtCode === resource.current_district_code)
    );
  }
  if (user.role === "tambon_officer") {
    return (
      (Boolean(user.subdistrictCode) &&
        user.subdistrictCode === resource.owner_subdistrict_code) ||
      (Boolean(user.subdistrictCode) &&
        user.subdistrictCode === resource.current_subdistrict_code)
    );
  }
  return false;
}
