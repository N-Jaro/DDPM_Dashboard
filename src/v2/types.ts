export type UserRole =
  | "super_admin"
  | "executive"
  | "admin"
  | "amphoe_officer"
  | "tambon_officer";

export interface UserProfile {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  districtCode: string | null;
  districtName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
  organization: string;
  phone: string;
  lineId?: string;
}

export interface DemoAccount {
  username: string;
  full_name: string;
  role: UserRole;
  organization: string;
  district_code: string | null;
  district_name: string | null;
  subdistrict_code: string | null;
  subdistrict_name: string | null;
}

export interface DistrictItem {
  code: string;
  name_th: string;
  center_lat: number;
  center_lng: number;
  subdistrict_count: number;
  village_count: number;
  high_risk_villages: number;
}

export interface SubdistrictItem {
  code: string;
  district_code: string;
  district_name: string;
  name_th: string;
  center_lat: number;
  center_lng: number;
  village_count: number;
  high_risk_villages: number;
}

export interface VillageItem {
  id: string;
  villageName: string;
  villageNo: string;
  subdistrictCode: string;
  risk: string;
  latitude: number;
  longitude: number;
}

export type ResourceCategory =
  | "water_source"
  | "pump"
  | "vehicle"
  | "machine"
  | "other";

export type ResourceStatus =
  | "available"
  | "in_use"
  | "borrowed"
  | "in_transit"
  | "maintenance";

export interface ResourceRecord {
  id: string;
  name: string;
  category: ResourceCategory;
  kind: string;
  spec: string;
  status: ResourceStatus;
  owner_level: "province" | "amphoe" | "tambon";
  owner_name: string;
  owner_district_code: string | null;
  owner_district_name: string | null;
  owner_subdistrict_code: string | null;
  owner_subdistrict_name: string | null;
  owner_lat?: number;
  owner_lng?: number;
  owner_contact_name?: string;
  owner_contact_phone?: string;
  owner_contact_line_id?: string;
  is_overdue?: boolean;
  current_district_code: string | null;
  current_district_name: string | null;
  current_subdistrict_code: string | null;
  current_subdistrict_name: string | null;
  current_location_label: string;
  is_borrowed: boolean;
  borrowed_by_org: string | null;
  borrowed_issue_id: number | null;
  borrowed_issue_title: string | null;
  borrowed_at: string | null;
  expected_return_at: string | null;
  latitude: number;
  longitude: number;
  water_capacity_m3?: number | null;
  water_current_m3?: number | null;
  water_percent?: number | null;
  photo_data?: string | null;
  notes: string;
  updated_at: string;
  can_manage: boolean;
}

export interface AssignedResourceSummary {
  id: string;
  name: string;
  kind: string;
  owner_name: string;
  owner_level?: "province" | "amphoe" | "tambon";
  status: ResourceStatus;
}

export interface DroughtIssue {
  id: number;
  title: string;
  description: string;
  district_code: string;
  district_name: string;
  subdistrict_code: string;
  subdistrict_name: string;
  village_name: string;
  water_days_remaining: number;
  affected_households: number;
  affected_people: number;
  fragile_population: number;
  severity: "critical" | "urgent" | "watch";
  status: "open" | "in_progress" | "resolved";
  latitude: number;
  longitude: number;
  reporter_name: string;
  reporter_phone: string;
  reporter_line_id?: string;
  resolved_at: string | null;
  resolution_note: string;
  verification_status?: "pending" | "verified" | "rejected";
  verified_at?: string | null;
  verified_by_name?: string | null;
  verification_note?: string;
  source_channel?: "web" | "mobile" | "line";
  reporter_line_user_id?: string | null;
  photo_data?: string | null;
  created_at: string;
  updated_at: string;
  assigned_resources: AssignedResourceSummary[];
  can_manage: boolean;
  can_verify?: boolean;
}

export interface DashboardSummary {
  issues: {
    total_issues: number;
    active_issues: number;
    verified_active_issues?: number;
    pending_verify_issues?: number;
    critical_issues: number;
    verified_critical_issues?: number;
    resolved_issues: number;
    affected_households: number;
    affected_people: number;
    fragile_population: number;
    verified_affected_households?: number;
    verified_affected_people?: number;
    verified_fragile_population?: number;
  };
  resources: {
    total_resources: number;
    available_resources: number;
    borrowed_resources: number;
    in_use_resources: number;
    maintenance_resources: number;
    water_sources_count?: number;
  };
}

export interface OfficerContact {
  id: number;
  full_name: string;
  role: UserRole;
  organization: string;
  phone: string;
  line_id?: string;
  district_code: string | null;
  district_name: string | null;
  subdistrict_code: string | null;
  subdistrict_name: string | null;
}

export interface ManagedUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  organization: string;
  phone: string;
  line_id: string;
  district_code: string | null;
  district_name: string | null;
  subdistrict_code: string | null;
  subdistrict_name: string | null;
  is_active: boolean;
  approval_status?: "pending" | "approved" | "rejected";
  created_at: string;
}

export interface UserInviteRecord {
  token: string;
  role: UserRole;
  district_code: string | null;
  district_name: string | null;
  subdistrict_code: string | null;
  subdistrict_name: string | null;
  organization: string;
  max_uses: number;
  used_count: number;
  expires_at: string;
  created_by_name?: string | null;
  remaining_uses?: number;
}

export interface ResourceHistoryItem {
  id: number;
  resource_id: string;
  issue_id: number | null;
  action: "assign" | "borrow" | "return" | "status_change";
  borrowed_by_org: string | null;
  note: string;
  actor_name: string | null;
  created_at: string;
}

export type ApiKeyScope =
  | "summary:read"
  | "areas:read"
  | "issues:read"
  | "resources:read"
  | "pii:read";

export interface ApiKeyRecord {
  id: number;
  name: string;
  organization: string;
  key_prefix: string;
  scopes: ApiKeyScope[];
  allowed_district_code: string | null;
  allowed_district_name?: string | null;
  rate_limit_per_min: number;
  is_active: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  request_count: number;
  created_by_name?: string | null;
  created_at: string;
}

export interface ApiAccessLogRecord {
  id: number;
  method: string;
  path: string;
  status_code: number;
  ip_address: string;
  response_ms: number;
  created_at: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "ผู้ดูแลระบบสูงสุด (Super Admin)",
  executive: "ผู้บริหารจังหวัด",
  admin: "ผู้ดูแลระบบ (ปภ.จังหวัด)",
  amphoe_officer: "เจ้าหน้าที่อำเภอ",
  tambon_officer: "เจ้าหน้าที่ตำบล",
};

export const CATEGORY_LABELS: Record<ResourceCategory, string> = {
  water_source: "แหล่งน้ำ",
  pump: "เครื่องสูบน้ำ",
  vehicle: "ยานพาหนะ/รถน้ำ",
  machine: "เครื่องจักรกล",
  other: "อุปกรณ์อื่นๆ",
};

export const RESOURCE_STATUS_META: Record<
  ResourceStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  available: {
    label: "พร้อมใช้งาน",
    bg: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-800",
    dot: "#059669",
  },
  in_use: {
    label: "กำลังใช้งานในพื้นที่",
    bg: "bg-sky-50 border-sky-200",
    text: "text-sky-800",
    dot: "#0284C7",
  },
  borrowed: {
    label: "ใช้งานข้ามพื้นที่",
    bg: "bg-amber-50 border-amber-300",
    text: "text-amber-900",
    dot: "#D97706",
  },
  in_transit: {
    label: "กำลังเคลื่อนย้าย",
    bg: "bg-indigo-50 border-indigo-200",
    text: "text-indigo-800",
    dot: "#4F46E5",
  },
  maintenance: {
    label: "ซ่อมบำรุง",
    bg: "bg-slate-100 border-slate-300",
    text: "text-slate-700",
    dot: "#64748B",
  },
};

export const ISSUE_STATUS_META: Record<
  DroughtIssue["status"],
  { label: string; bg: string; text: string }
> = {
  open: {
    label: "รอการช่วยเหลือ",
    bg: "bg-red-50 border-red-200",
    text: "text-red-800",
  },
  in_progress: {
    label: "กำลังดำเนินการ",
    bg: "bg-amber-50 border-amber-200",
    text: "text-amber-900",
  },
  resolved: {
    label: "แก้ไขเรียบร้อยแล้ว",
    bg: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-800",
  },
};

export const VERIFICATION_STATUS_META: Record<
  "pending" | "verified" | "rejected",
  { label: string; bg: string; text: string }
> = {
  pending: {
    label: "รอโทรยืนยัน",
    bg: "bg-amber-50 border-amber-300",
    text: "text-amber-900",
  },
  verified: {
    label: "ยืนยันเหตุแล้ว",
    bg: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-800",
  },
  rejected: {
    label: "แจ้งซ้ำ / ยกเลิก",
    bg: "bg-slate-100 border-slate-300",
    text: "text-slate-600",
  },
};

export const OWNER_LEVEL_LABELS: Record<
  "province" | "amphoe" | "tambon",
  string
> = {
  province: "ระดับจังหวัด",
  amphoe: "ระดับอำเภอ",
  tambon: "ระดับตำบล",
};

/** Context-aware badge for a resource shown inside an Issue detail panel */
export function getIssueAssignedResourceBadge(ar: AssignedResourceSummary): {
  label: string;
  bg: string;
  text: string;
} {
  if (ar.status === "maintenance") {
    return {
      label: "ขัดข้อง / ซ่อมบำรุง",
      bg: "bg-red-50 border-red-200",
      text: "text-red-800",
    };
  }
  if (ar.status === "in_transit") {
    return {
      label: "กำลังเดินทางมา",
      bg: "bg-cyan-50 border-cyan-200",
      text: "text-cyan-900",
    };
  }
  if (ar.owner_level === "province") {
    return {
      label: "สนับสนุนจากจังหวัด",
      bg: "bg-indigo-50 border-indigo-200",
      text: "text-indigo-900",
    };
  }
  if (ar.status === "borrowed") {
    return {
      label: "ยืมจากต่างพื้นที่",
      bg: "bg-amber-50 border-amber-300",
      text: "text-amber-900",
    };
  }
  return {
    label: "ทรัพยากรในพื้นที่",
    bg: "bg-sky-50 border-sky-200",
    text: "text-sky-900",
  };
}
