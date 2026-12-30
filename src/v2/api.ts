import type {
  ApiAccessLogRecord,
  ApiKeyRecord,
  ApiKeyScope,
  DashboardSummary,
  DemoAccount,
  DistrictItem,
  DroughtIssue,
  ManagedUser,
  OfficerContact,
  ResourceHistoryItem,
  ResourceRecord,
  ResourceStatus,
  SubdistrictItem,
  UserInviteRecord,
  UserProfile,
  UserRole,
  VillageItem,
} from "./types";

const TOKEN_KEY = "ddpm_v2_token";
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || "";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `เกิดข้อผิดพลาด (${res.status})`,
    );
  }
  return data as T;
}

export const api = {
  getDemoAccounts: () =>
    request<{ accounts: DemoAccount[] }>("/api/auth/demo-accounts"),

  login: (username: string, password: string) =>
    request<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<{ user: UserProfile }>("/api/auth/me"),

  getDistricts: () =>
    request<{ districts: DistrictItem[] }>("/api/areas/districts"),

  getSubdistricts: (districtCode?: string) =>
    request<{ subdistricts: SubdistrictItem[] }>(
      `/api/areas/subdistricts${districtCode ? `?districtCode=${encodeURIComponent(districtCode)}` : ""}`,
    ),

  getVillages: (subdistrictCode: string) =>
    request<{ villages: VillageItem[] }>(
      `/api/areas/villages?subdistrictCode=${encodeURIComponent(subdistrictCode)}`,
    ),

  getSummary: (scope?: "all" | "my_area") =>
    request<DashboardSummary>(
      `/api/areas/summary${scope === "my_area" ? "?scope=my_area" : ""}`,
    ),

  getContacts: (params?: { districtCode?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.districtCode && params.districtCode !== "all")
      qs.set("districtCode", params.districtCode);
    if (params?.search) qs.set("search", params.search);
    const q = qs.toString();
    return request<{ contacts: OfficerContact[] }>(
      `/api/areas/contacts${q ? `?${q}` : ""}`,
    );
  },

  getResourceHistory: (id: string) =>
    request<{ history: ResourceHistoryItem[] }>(
      `/api/resources/${encodeURIComponent(id)}/history`,
    ),

  getResources: (params?: {
    category?: string;
    status?: string;
    districtCode?: string;
    borrowedOnly?: boolean;
    scope?: "all" | "my_area";
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== "all")
      qs.set("category", params.category);
    if (params?.status && params.status !== "all")
      qs.set("status", params.status);
    if (params?.districtCode && params.districtCode !== "all")
      qs.set("districtCode", params.districtCode);
    if (params?.borrowedOnly) qs.set("borrowedOnly", "true");
    if (params?.scope === "my_area") qs.set("scope", "my_area");
    if (params?.search) qs.set("search", params.search);
    const q = qs.toString();
    return request<{ resources: ResourceRecord[] }>(
      `/api/resources${q ? `?${q}` : ""}`,
    );
  },

  createResource: (payload: {
    name: string;
    category: ResourceRecord["category"];
    kind: string;
    spec?: string;
    status?: ResourceStatus;
    owner_level: "province" | "amphoe" | "tambon";
    owner_name: string;
    owner_contact_name?: string;
    owner_contact_phone?: string;
    owner_contact_line_id?: string;
    owner_district_code?: string | null;
    owner_subdistrict_code?: string | null;
    latitude?: number;
    longitude?: number;
    water_capacity_m3?: number | null;
    water_current_m3?: number | null;
    water_percent?: number | null;
    notes?: string;
  }) =>
    request<{ resource: ResourceRecord }>("/api/resources", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  importResources: (payload: {
    mode: "upsert" | "skip";
    rows: Array<{
      id?: string;
      name: string;
      category: string;
      kind: string;
      spec?: string;
      status?: string;
      owner_level?: string;
      owner_name: string;
      district_name?: string;
      subdistrict_name?: string;
      owner_contact_name?: string;
      owner_contact_phone?: string;
      owner_contact_line_id?: string;
      latitude?: number | null;
      longitude?: number | null;
      water_capacity_m3?: number | null;
      water_current_m3?: number | null;
      water_percent?: number | null;
      notes?: string;
      row_label?: string;
    }>;
  }) =>
    request<{
      created: number;
      updated: number;
      skipped: number;
      errors: string[];
    }>("/api/resources/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateResourceStatus: (id: string, status: ResourceStatus, notes?: string) =>
    request<{ resource: ResourceRecord }>(
      `/api/resources/${encodeURIComponent(id)}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status, notes }),
      },
    ),

  updateWaterLevel: (
    id: string,
    payload: {
      water_capacity_m3?: number | null;
      water_current_m3?: number | null;
      water_percent?: number | null;
      photo_data?: string | null;
      notes?: string;
    },
  ) =>
    request<{ resource: ResourceRecord }>(
      `/api/resources/${encodeURIComponent(id)}/water-level`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),

  borrowResource: (
    id: string,
    payload: {
      target_district_code: string;
      target_subdistrict_code?: string | null;
      borrowed_by_org: string;
      issue_id?: number | null;
      expected_return_at?: string | null;
      note?: string;
      owner_contacted?: boolean;
    },
  ) =>
    request<{ resource: ResourceRecord }>(
      `/api/resources/${encodeURIComponent(id)}/borrow`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  returnResource: (id: string) =>
    request<{ resource: ResourceRecord }>(
      `/api/resources/${encodeURIComponent(id)}/return`,
      { method: "POST" },
    ),

  getIssues: (params?: {
    status?: string;
    districtCode?: string;
    scope?: "all" | "my_area";
  }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== "all")
      qs.set("status", params.status);
    if (params?.districtCode && params.districtCode !== "all")
      qs.set("districtCode", params.districtCode);
    if (params?.scope === "my_area") qs.set("scope", "my_area");
    const q = qs.toString();
    return request<{ issues: DroughtIssue[] }>(
      `/api/issues${q ? `?${q}` : ""}`,
    );
  },

  createIssue: (payload: {
    title: string;
    description?: string;
    district_code: string;
    subdistrict_code: string;
    village_name?: string;
    water_days_remaining: number;
    affected_households: number;
    affected_people: number;
    fragile_population: number;
    latitude?: number;
    longitude?: number;
    reporter_name?: string;
    reporter_phone?: string;
    reporter_line_id?: string;
    photo_data?: string | null;
  }) =>
    request<{ issue: DroughtIssue }>("/api/issues", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateIssue: (
    id: number,
    payload: {
      status?: DroughtIssue["status"];
      water_days_remaining?: number;
      affected_households?: number;
      affected_people?: number;
      fragile_population?: number;
      note?: string;
      release_resource_ids?: string[];
    },
  ) =>
    request<{ issue: DroughtIssue; released_count?: number }>(
      `/api/issues/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),

  verifyIssue: (
    id: number,
    payload: {
      decision: "verified" | "rejected";
      water_days_remaining?: number;
      affected_households?: number;
      affected_people?: number;
      fragile_population?: number;
      note?: string;
    },
  ) =>
    request<{ issue: DroughtIssue }>(`/api/issues/${id}/verify`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getIssueUpdates: (id: number) =>
    request<{
      updates: Array<{
        id: number;
        issue_id: number;
        status: string;
        note: string;
        actor_name: string | null;
        created_at: string;
      }>;
    }>(`/api/issues/${id}/updates`),

  getUsers: (params?: {
    role?: string;
    districtCode?: string;
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.role && params.role !== "all") qs.set("role", params.role);
    if (params?.districtCode && params.districtCode !== "all")
      qs.set("districtCode", params.districtCode);
    if (params?.status && params.status !== "all")
      qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    const q = qs.toString();
    return request<{ users: ManagedUser[] }>(
      `/api/users${q ? `?${q}` : ""}`,
    );
  },

  createUser: (payload: {
    username: string;
    password: string;
    full_name: string;
    role: UserRole;
    district_code?: string | null;
    subdistrict_code?: string | null;
    organization: string;
    phone?: string;
    line_id?: string;
  }) =>
    request<{ user: ManagedUser }>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateUser: (
    id: number,
    payload: {
      full_name?: string;
      role?: UserRole;
      district_code?: string | null;
      subdistrict_code?: string | null;
      organization?: string;
      phone?: string;
      line_id?: string;
      is_active?: boolean;
    },
  ) =>
    request<{ user: ManagedUser }>(`/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  resetUserPassword: (id: number, password: string) =>
    request<{ ok: boolean }>(`/api/users/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ password }),
    }),

  getPublicDistricts: () =>
    request<{ districts: DistrictItem[] }>("/api/public/districts"),

  getPublicSubdistricts: (districtCode: string) =>
    request<{ subdistricts: SubdistrictItem[] }>(
      `/api/public/subdistricts?districtCode=${encodeURIComponent(districtCode)}`,
    ),

  getInvite: (token: string) =>
    request<{ invite: UserInviteRecord }>(
      `/api/auth/invite/${encodeURIComponent(token)}`,
    ),

  registerOfficer: (payload: {
    username?: string;
    password: string;
    full_name: string;
    role?: UserRole;
    district_code?: string | null;
    subdistrict_code?: string | null;
    organization?: string;
    phone: string;
    line_id?: string;
    invite_token?: string;
  }) =>
    request<{
      autoApproved: boolean;
      token?: string;
      user?: UserProfile;
      message?: string;
      username?: string;
    }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getPendingUsers: () =>
    request<{ pending: ManagedUser[] }>("/api/users/pending"),

  approveUser: (id: number, decision: "approved" | "rejected") =>
    request<{ user: ManagedUser }>(`/api/users/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    }),

  getInvites: () =>
    request<{ invites: UserInviteRecord[] }>("/api/users/invites"),

  createInvite: (payload: {
    role: UserRole;
    district_code?: string | null;
    subdistrict_code?: string | null;
    organization?: string;
    max_uses?: number;
    expires_days?: number;
  }) =>
    request<{ invite: UserInviteRecord }>("/api/users/invites", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  importUsers: (
    rows: Array<{
      username?: string;
      full_name: string;
      role?: UserRole;
      district_name?: string;
      subdistrict_name?: string;
      organization?: string;
      phone?: string;
      line_id?: string;
      password?: string;
    }>,
  ) =>
    request<{ created: number; skipped: number; errors: string[] }>(
      "/api/users/import",
      {
        method: "POST",
        body: JSON.stringify({ rows }),
      },
    ),

  getApiKeys: () =>
    request<{ api_keys: ApiKeyRecord[]; available_scopes: ApiKeyScope[] }>(
      "/api/admin/api-keys",
    ),

  createApiKey: (payload: {
    name: string;
    organization?: string;
    scopes: ApiKeyScope[];
    allowed_district_code?: string | null;
    rate_limit_per_min?: number;
    expires_days?: number | null;
  }) =>
    request<{ api_key_record: ApiKeyRecord; raw_api_key: string }>(
      "/api/admin/api-keys",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  updateApiKey: (
    id: number,
    payload: {
      name?: string;
      organization?: string;
      scopes?: ApiKeyScope[];
      allowed_district_code?: string | null;
      rate_limit_per_min?: number;
      is_active?: boolean;
    },
  ) =>
    request<{ api_key_record: ApiKeyRecord }>(`/api/admin/api-keys/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteApiKey: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/api-keys/${id}`, {
      method: "DELETE",
    }),

  getApiKeyLogs: (id: number) =>
    request<{ logs: ApiAccessLogRecord[] }>(`/api/admin/api-keys/${id}/logs`),
};
