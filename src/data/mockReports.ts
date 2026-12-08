import { riskVillages } from "./riskArea";

export type LocalReportStatus = "pending" | "inProgress" | "completed";
export type LocalReportSeverity = "high" | "medium" | "watch";

export interface LocalReport {
  id: string;
  status: LocalReportStatus;
  severity: LocalReportSeverity;
  category: string;
  details: string;
  province: string;
  district: string;
  subdistrict: string;
  village: string;
  moo: string;
  households: number;
  people: number;
  lat: number;
  lng: number;
}

export const LOCAL_REPORT_STATUS_LABELS: Record<LocalReportStatus, string> = {
  pending: "รอตรวจสอบ",
  inProgress: "กำลังดำเนินการ",
  completed: "ดำเนินการแล้ว",
};

export const LOCAL_REPORT_SEVERITY_LABELS: Record<
  LocalReportSeverity,
  string
> = {
  high: "เสี่ยงสูง",
  medium: "เสี่ยงปานกลาง",
  watch: "เฝ้าระวัง",
};

export const LOCAL_REPORT_SEVERITY_ORDER: LocalReportSeverity[] = [
  "high",
  "medium",
  "watch",
];

const mockStatusCounts: Record<LocalReportStatus, number> = {
  pending: 24,
  inProgress: 38,
  completed: 66,
};

const reportCategories = [
  "ขาดแคลนน้ำอุปโภคบริโภค",
  "ขอรับการสนับสนุนน้ำ",
  "ระบบประปาหมู่บ้านขัดข้อง",
  "แจ้งสถานการณ์น้ำในพื้นที่",
];

const reportDetails = [
  "ประชาชนแจ้งว่าน้ำสำรองสำหรับอุปโภคบริโภคเริ่มไม่เพียงพอ",
  "ขอรับการสนับสนุนน้ำเพื่อบรรเทาความเดือดร้อนในครัวเรือน",
  "ระบบประปาหมู่บ้านขัดข้องและต้องการให้เจ้าหน้าที่เข้าตรวจสอบ",
  "รายงานสถานการณ์น้ำในพื้นที่เพื่อประกอบการติดตามและประเมิน",
];

const reportSeverities: LocalReportSeverity[] = [
  "high",
  "medium",
  "watch",
  "high",
  "watch",
  "medium",
  "watch",
  "medium",
];

const reportLocations = [
  ...new Map(
    riskVillages
      .filter(
        (village) =>
          Number.isFinite(village.lat) && Number.isFinite(village.lng),
      )
      .map((village) => [`${village.lat},${village.lng}`, village] as const),
  ).values(),
];

if (reportLocations.length === 0) {
  throw new Error("Cannot create mock reports without valid map coordinates.");
}

const totalMockReports = Object.values(mockStatusCounts).reduce(
  (total, count) => total + count,
  0,
);

function getReportStatus(index: number): LocalReportStatus {
  if (index < mockStatusCounts.pending) return "pending";
  if (index < mockStatusCounts.pending + mockStatusCounts.inProgress) {
    return "inProgress";
  }
  return "completed";
}

export const mockReports: LocalReport[] = Array.from(
  { length: totalMockReports },
  (_, index) => {
    const locationIndex = Math.floor(
      ((index + 0.5) * reportLocations.length) / totalMockReports,
    );
    const location = reportLocations[locationIndex];

    return {
      id: `RPT-${String(index + 1).padStart(3, "0")}`,
      status: getReportStatus(index),
      severity: reportSeverities[index % reportSeverities.length],
      category: reportCategories[index % reportCategories.length],
      details: reportDetails[index % reportDetails.length],
      province: location.province,
      district: location.district,
      subdistrict: location.subdistrict,
      village: location.village,
      moo: location.moo,
      households: 12 + ((index * 13) % 75),
      people: (12 + ((index * 13) % 75)) * (2 + (index % 3)),
      lat: location.lat,
      lng: location.lng,
    };
  },
);
