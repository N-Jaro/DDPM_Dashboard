import type { DashboardSummary, DroughtIssue, ResourceRecord } from "../types";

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

  const active = issues.filter((i) => i.status !== "resolved");
  const overdue = resources.filter((r) => r.is_overdue);

  const lines: string[] = [
    `📊 สรุปสถานการณ์ภัยแล้ง ปภ.จังหวัดขอนแก่น`,
    `📅 วันที่ ${dateStr} เวลา ${timeStr} น.`,
    `📍 ขอบเขต: ${scopeLabel}`,
    ``,
    `🚨 จุดแจ้งเหตุที่ต้องดูแล: ${summary?.issues.active_issues ?? active.length} จุด (วิกฤต <7 วัน: ${summary?.issues.critical_issues ?? 0} จุด)`,
    `👥 ผู้ได้รับผลกระทบ: ${(summary?.issues.affected_households ?? 0).toLocaleString()} ครัวเรือน / ${(summary?.issues.affected_people ?? 0).toLocaleString()} คน (กลุ่มเปราะบาง ${summary?.issues.fragile_population ?? 0} คน)`,
    `🚒 ทรัพยากรพร้อมใช้: ${summary?.resources.available_resources ?? 0} รายการ | ถูกยืมช่วยพื้นที่อื่น: ${summary?.resources.borrowed_resources ?? 0} รายการ${overdue.length > 0 ? ` (ครบกำหนดคืน ${overdue.length})` : ""}`,
  ];

  if (active.length > 0) {
    lines.push(``, `🔴 รายการจุดเร่งด่วน:`);
    active.slice(0, 6).forEach((iss, idx) => {
      lines.push(
        `${idx + 1}. ${iss.subdistrict_name} อ.${iss.district_name} — น้ำเหลือ ${iss.water_days_remaining} วัน (${iss.affected_households} ครัวเรือน, ${iss.affected_people} คน, เปราะบาง ${iss.fragile_population})`,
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
