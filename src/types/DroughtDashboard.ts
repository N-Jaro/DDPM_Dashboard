export type VillageRiskLevel =
  | 'พื้นที่เสี่ยงมาก'
  | 'พื้นที่เสี่ยงปานกลาง'
  | 'พื้นที่เฝ้าระวัง'
  | 'ไม่มีความเสี่ยง';

export interface VillageRiskPoint {
  id: string;
  villageName: string;
  villageNo: string;
  subdistrictName: string;
  subdistrictCode: string;
  districtName: string;
  provinceName: string;
  risk: VillageRiskLevel;
  latitude: number;
  longitude: number;
  /** Synthetic assessment details shown only in the clearly marked demo mode. */
  population?: number;
  households?: number;
  vulnerablePeople?: number;
  waterDaysRemaining?: number;
  assessedAt?: string;
}

export interface WaterMeasurementRecord {
  id: string;
  waterSourceId: string;
  areaName: string;
  sourceName?: string;
  measuredAt: string;
  totalM3: number;
  reserveM3: number;
  usableM3: number;
  demandM3PerDay: number;
  estimatedDays?: number | null;
  verificationStatus?: string;
}

export interface RainMeasurementRecord {
  id: string;
  stationId: string;
  stationName?: string;
  areaName: string;
  measuredAt: string;
  accumulationHours: number;
  rainMm: number;
  quality?: string;
}

export type ResourceStatus =
  | 'พร้อมใช้'
  | 'จองแล้ว'
  | 'กำลังขนย้าย'
  | 'กำลังปฏิบัติงาน'
  | 'ซ่อมบำรุง'
  | 'รอยืนยันข้อมูล'
  | 'AVAILABLE'
  | 'RESERVED'
  | 'MOVING'
  | 'IN_TRANSIT'
  | 'IN_USE'
  | 'WORKING'
  | 'MAINTENANCE'
  | 'INSPECTION'
  | string;

export interface ResourceItem {
  id: string;
  name: string;
  kind: string;
  areaName: string;
  status: ResourceStatus;
  spec?: string;
  owner?: string;
  checkedAt?: string;
  locationVerified?: boolean;
  latitude?: number;
  longitude?: number;
  capability?: {
    lengthM?: number;
    shareableM3?: number;
    capacityM3?: number;
    usableM3?: number;
    reserveM3?: number;
    flowM3PerHour?: number;
    headM?: number;
    diameterIn?: number;
  };
}

export interface WaterSourceRecord {
  id: string;
  name: string;
  areaName: string;
  type?: string;
  capacityM3?: number;
  latestVolumeM3?: number;
  reserveM3?: number;
  shareableM3?: number;
  demandM3PerDay?: number;
  qualityStatus?: string;
  verified?: boolean;
  measuredAt?: string;
  latitude?: number;
  longitude?: number;
}

export type DroughtDataMode = 'demo' | 'live';
export type DroughtPriority = 'P1' | 'P2' | 'P3' | 'P4';
export type SupportRequestStatus =
  | 'ร่างรายงาน'
  | 'รับเรื่องแล้ว'
  | 'กำลังตรวจสอบ'
  | 'รอจัดสรร'
  | 'กำลังช่วยเหลือ'
  | 'ติดตามผล'
  | 'ปิดงานแล้ว';

/** A field report/case shared by the LINE service and the central dashboard. */
export interface SupportRequest {
  id: string;
  villageId: string;
  villageName: string;
  villageNo?: string;
  subdistrictName: string;
  districtName: string;
  issueKind: 'ขาดแคลนน้ำ' | 'น้ำท่วมขัง' | 'ระบบประปาขัดข้อง' | 'อื่นๆ';
  priority: DroughtPriority;
  priorityReason: string;
  affectedHouseholds?: number;
  affectedPeople?: number;
  requestedVolumeM3?: number;
  submittedAt: string;
  status: SupportRequestStatus;
  reporterRole?: string;
  occurredAt?: string;
  situationDetails?: string;
  vulnerablePeople?: number;
  requestedResources?: string;
  reporterName?: string;
  reporterContact?: string;
}

export interface FloodReport {
  id: string;
  villageId?: string;
  villageName: string;
  subdistrictName: string;
  districtName: string;
  reportedAt: string;
  standingWaterCm?: number;
  affectedPeople?: number;
  status: 'กำลังติดตาม' | 'คลี่คลายแล้ว' | 'ปิดงานแล้ว' | string;
  verificationStatus?: 'ยืนยันแล้ว' | 'รอยืนยันข้อมูล' | string;
}

/** Stable payload shape returned by the shared dashboard API. */
export interface DroughtDashboardSnapshot {
  schemaVersion: 1;
  dataMode: DroughtDataMode;
  dataAsOf: string;
  riskPoints: VillageRiskPoint[];
  waterMeasurements: WaterMeasurementRecord[];
  rainMeasurements: RainMeasurementRecord[];
  resources: ResourceItem[];
  waterSources: WaterSourceRecord[];
  supportRequests: SupportRequest[];
  floodReports?: FloodReport[];
}

