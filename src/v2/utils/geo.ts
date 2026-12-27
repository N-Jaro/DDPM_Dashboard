import type { DashboardSummary, DroughtIssue, ResourceRecord } from "../types";

export function formatRunOutDate(
  updatedAt: string,
  daysRemaining: number,
): string {
  const base = new Date(updatedAt);
  const ms = Number.isNaN(base.getTime()) ? Date.now() : base.getTime();
  const target = new Date(ms + Math.max(0, daysRemaining) * 86400_000);
  return target.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
  });
}

export function isStaleIssue(updatedAt: string, days = 3): boolean {
  const t = new Date(updatedAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t > days * 86400_000;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface ResourceWithDistance {
  resource: ResourceRecord;
  distanceKm: number;
}

export function findNearestAvailableResources(
  issue: Pick<DroughtIssue, "latitude" | "longitude">,
  resources: ResourceRecord[],
  limit = 5,
): ResourceWithDistance[] {
  return resources
    .filter(
      (r) =>
        r.category !== "water_source" &&
        r.status === "available" &&
        Number.isFinite(r.latitude) &&
        Number.isFinite(r.longitude),
    )
    .map((resource) => ({
      resource,
      distanceKm: haversineKm(
        issue.latitude,
        issue.longitude,
        resource.latitude,
        resource.longitude,
      ),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

export function formatLineDailySummary(
  summary: DashboardSummary | null,
  issues: DroughtIssue[],
  resources: ResourceRecord[],
  scopeLabel: string,
): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timeStr = now.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const active = issues.filter(
    (i) => i.status !== "resolved" && i.verification_status !== "rejected",
  );
  const verifiedActive = active.filter(
    (i) => i.verification_status === "verified",
  );
  const pendingActive = active.filter(
    (i) => (i.verification_status ?? "pending") === "pending",
  );
  const overdue = resources.filter((r) => r.is_overdue);

  const vCount = summary?.issues.verified_active_issues ?? verifiedActive.length;
  const pCount = summary?.issues.pending_verify_issues ?? pendingActive.length;
  const vCrit = summary?.issues.verified_critical_issues ?? 0;
  const vHh = summary?.issues.verified_affected_households ?? 0;
  const vPpl = summary?.issues.verified_affected_people ?? 0;
  const vFragile = summary?.issues.verified_fragile_population ?? 0;

  const lines: string[] = [
    `📊 สรุปสถานการณ์ภัยแล้ง ปภ.จังหวัดขอนแก่น`,
    `📅 วันที่ ${dateStr} เวลา ${timeStr} น.`,
    `📍 ขอบเขต: ${scopeLabel}`,
    ``,
    `✅ ยืนยันเหตุแล้ว: ${vCount} จุด (วิกฤต <7 วัน: ${vCrit} จุด)`,
    `👥 ผู้ได้รับผลกระทบ (ยืนยันแล้ว): ${vHh.toLocaleString()} ครัวเรือน / ${vPpl.toLocaleString()} คน (เปราะบาง ${vFragile} คน)`,
    ...(pCount > 0
      ? [`⏳ อยู่ระหว่างรอโทรตรวจสอบเพิ่มเติม: ${pCount} จุด (ยังไม่รวมในยอดทางการ)`]
      : []),
    `🚒 เครื่องจักร/รถน้ำพร้อมใช้: ${summary?.resources.available_resources ?? 0}/${summary?.resources.total_resources ?? 0} รายการ | ส่งช่วย/ถูกยืมข้ามพื้นที่: ${summary?.resources.borrowed_resources ?? 0} รายการ${overdue.length > 0 ? ` (ครบกำหนดคืน ${overdue.length})` : ""}`,
  ];

  if (active.length > 0) {
    lines.push(``, `🔴 รายการจุดเร่งด่วน:`);
    active.slice(0, 6).forEach((iss, idx) => {
      const tag =
        (iss.verification_status ?? "pending") === "verified"
          ? "[ยืนยันแล้ว]"
          : "[รอตรวจ]";
      lines.push(
        `${idx + 1}. ${tag} ${iss.village_name ? `${iss.village_name} ` : ""}${iss.subdistrict_name} อ.${iss.district_name} — น้ำเหลือ ${iss.water_days_remaining} วัน (${iss.affected_households} คร., ${iss.affected_people} คน, เปราะบาง ${iss.fragile_population})`,
      );
    });
  }

  lines.push(``, `🔗 ดูแผนที่และสั่งการ: ${window.location.origin}/`);
  return lines.join("\n");
}

export function compressImageToDataUrl(
  file: File,
  maxWidth = 900,
  quality = 0.72,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านไฟล์ภาพไม่สำเร็จ"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ไฟล์ภาพไม่ถูกต้อง"));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("ไม่สามารถย่อขนาดภาพได้"));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
