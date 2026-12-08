import type { DroughtPriority, ResourceStatus, VillageRiskLevel } from '../types/DroughtDashboard';

export const DROUGHT_CONFIG = {
  waterRemainingDays: {
    redBelow: 7,
    yellowThrough: 15,
  },
  dataFreshnessWarningHours: 24,
  riskPriority: {
    'พื้นที่เสี่ยงมาก': { code: 'P1', label: 'วิกฤต' },
    'พื้นที่เสี่ยงปานกลาง': { code: 'P2', label: 'เร่งด่วน' },
    'พื้นที่เฝ้าระวัง': { code: 'P3', label: 'เฝ้าระวัง' },
    'ไม่มีความเสี่ยง': { code: 'P4', label: 'เตรียมพร้อม' },
  } satisfies Record<VillageRiskLevel, { code: DroughtPriority; label: string }>,
} as const;

/** Compatibility alias; the mapping still has one source of truth above. */
export const RISK_PRIORITY_CONFIG = DROUGHT_CONFIG.riskPriority;

export type CanonicalResourceStatus =
  | 'พร้อมใช้'
  | 'จองแล้ว'
  | 'กำลังขนย้าย'
  | 'กำลังปฏิบัติงาน'
  | 'ซ่อมบำรุง'
  | 'รอยืนยันข้อมูล';

export const RESOURCE_STATUS_CONFIG: Record<CanonicalResourceStatus, {
  label: string;
  icon: string;
  className: string;
}> = {
  'พร้อมใช้': { label: 'พร้อมใช้', icon: '✓', className: 'ready' },
  'จองแล้ว': { label: 'จองแล้ว', icon: '▣', className: 'reserved' },
  'กำลังขนย้าย': { label: 'กำลังขนย้าย', icon: '⇢', className: 'moving' },
  'กำลังปฏิบัติงาน': { label: 'กำลังปฏิบัติงาน', icon: '⚙', className: 'working' },
  'ซ่อมบำรุง': { label: 'ซ่อมบำรุง', icon: '⌁', className: 'maintenance' },
  'รอยืนยันข้อมูล': { label: 'รอยืนยันข้อมูล', icon: '?', className: 'unconfirmed' },
};

const RESOURCE_STATUS_ALIASES: Record<string, CanonicalResourceStatus> = {
  AVAILABLE: 'พร้อมใช้',
  RESERVED: 'จองแล้ว',
  MOVING: 'กำลังขนย้าย',
  IN_TRANSIT: 'กำลังขนย้าย',
  IN_USE: 'กำลังปฏิบัติงาน',
  WORKING: 'กำลังปฏิบัติงาน',
  MAINTENANCE: 'ซ่อมบำรุง',
  INSPECTION: 'รอยืนยันข้อมูล',
  'รอตรวจสภาพ': 'รอยืนยันข้อมูล',
  'ไม่ทราบสถานะ': 'รอยืนยันข้อมูล',
};

export function normalizeResourceStatus(status: ResourceStatus | string): CanonicalResourceStatus {
  if (status in RESOURCE_STATUS_CONFIG) return status as CanonicalResourceStatus;
  return RESOURCE_STATUS_ALIASES[status] ?? 'รอยืนยันข้อมูล';
}

export function resourceCategory(kind: string): 'รถน้ำ' | 'เครื่องสูบ' | 'ท่อส่งน้ำ' | 'อื่นๆ' {
  if (kind.includes('สูบ')) return 'เครื่องสูบ';
  if (kind.includes('ท่อ')) return 'ท่อส่งน้ำ';
  if (kind.includes('รถ') && kind.includes('น้ำ')) return 'รถน้ำ';
  return 'อื่นๆ';
}
