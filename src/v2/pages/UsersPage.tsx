import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { ApiKeysPanel } from "../components/ApiKeysPanel";
import { InviteQrModal } from "../components/InviteQrModal";
import {
  IconCheck,
  IconClipboard,
  IconPhone,
  IconPlus,
  IconSearch,
  IconShield,
  IconUsers,
  IconX,
} from "../components/Icons";
import {
  ROLE_LABELS,
  type DistrictItem,
  type ManagedUser,
  type SubdistrictItem,
  type UserInviteRecord,
  type UserRole,
} from "../types";

const ROLE_BADGE: Record<UserRole, string> = {
  super_admin: "bg-purple-50 text-purple-800 border-purple-200",
  admin: "bg-[#0F2942]/10 text-[#0F2942] border-[#0F2942]/20",
  executive: "bg-indigo-50 text-indigo-800 border-indigo-200",
  amphoe_officer: "bg-sky-50 text-sky-800 border-sky-200",
  tambon_officer: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

const ALL_ROLES: UserRole[] = [
  "super_admin",
  "admin",
  "executive",
  "amphoe_officer",
  "tambon_officer",
];

type PageTab = "pending" | "users" | "invites" | "api_keys";

function parseCsvLines(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, "")));
}

export function UsersPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const isTambon = user?.role === "tambon_officer";
  const canOnboard =
    user?.role === "super_admin" ||
    user?.role === "admin" ||
    user?.role === "amphoe_officer" ||
    user?.role === "tambon_officer";

  const [activeTab, setActiveTab] = useState<PageTab>(
    isSuperAdmin ? "users" : isTambon ? "invites" : "pending",
  );
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [pendingUsers, setPendingUsers] = useState<ManagedUser[]>([]);
  const [invites, setInvites] = useState<UserInviteRecord[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [subdistricts, setSubdistricts] = useState<SubdistrictItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Create / Edit modal state
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [formUsername, setFormUsername] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formRole, setFormRole] = useState<UserRole>("tambon_officer");
  const [formDistrict, setFormDistrict] = useState("");
  const [formSubdistrict, setFormSubdistrict] = useState("");
  const [formOrg, setFormOrg] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formLineId, setFormLineId] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetSaving, setResetSaving] = useState(false);

  // Invite modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invRole, setInvRole] = useState<UserRole>("tambon_officer");
  const [invDistrict, setInvDistrict] = useState(user?.districtCode || "");
  const [invSubdistrict, setInvSubdistrict] = useState(
    user?.subdistrictCode || "",
  );
  const [invSubdistricts, setInvSubdistricts] = useState<SubdistrictItem[]>([]);
  const [invOrg, setInvOrg] = useState(
    user?.role === "tambon_officer" ? user.organization || "" : "",
  );
  const [invMaxUses, setInvMaxUses] = useState(10);
  const [invDays, setInvDays] = useState(7);
  const [invError, setInvError] = useState("");
  const [invSaving, setInvSaving] = useState(false);
  const [qrInvite, setQrInvite] = useState<{
    invite: UserInviteRecord;
    areaLabel?: string;
  } | null>(null);

  // Bulk CSV Import modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<{
    created: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 3800);
  };

  const load = useCallback(async () => {
    if (!canOnboard) return;
    setLoading(true);
    try {
      const [dRes, pRes, iRes, uRes] = await Promise.all([
        api.getDistricts(),
        api.getPendingUsers().catch(() => ({ pending: [] })),
        api.getInvites().catch(() => ({ invites: [] })),
        api.getUsers().catch(() => ({ users: [] })),
      ]);
      setDistricts(dRes.districts);
      setPendingUsers(pRes.pending);
      setInvites(iRes.invites);
      setUsers(uRes.users);
    } finally {
      setLoading(false);
    }
  }, [canOnboard, isSuperAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!formDistrict) {
      setSubdistricts([]);
      return;
    }
    api
      .getSubdistricts(formDistrict)
      .then((r) => setSubdistricts(r.subdistricts))
      .catch(() => setSubdistricts([]));
  }, [formDistrict]);

  useEffect(() => {
    if (!invDistrict) {
      setInvSubdistricts([]);
      return;
    }
    api
      .getSubdistricts(invDistrict)
      .then((r) => setInvSubdistricts(r.subdistricts))
      .catch(() => setInvSubdistricts([]));
  }, [invDistrict]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (districtFilter !== "all" && u.district_code !== districtFilter)
        return false;
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "inactive" && u.is_active) return false;
      if (q) {
        const hay =
          `${u.username} ${u.full_name} ${u.organization} ${u.phone} ${u.line_id} ${u.district_name || ""} ${u.subdistrict_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, roleFilter, districtFilter, statusFilter, search]);

  const stats = useMemo(() => {
    const active = users.filter((u) => u.is_active).length;
    const local = users.filter(
      (u) => u.role === "amphoe_officer" || u.role === "tambon_officer",
    ).length;
    return {
      total: users.length,
      active,
      pending: pendingUsers.length,
      local,
    };
  }, [users, pendingUsers.length]);

  if (!canOnboard) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <IconShield size={32} className="mx-auto text-red-600" />
        <h1 className="mt-2 text-lg font-bold text-red-900">
          ไม่มีสิทธิ์เข้าถึงหน้านี้
        </h1>
        <p className="mt-1 text-sm text-red-700">
          เฉพาะผู้ดูแลระบบหรือเจ้าหน้าที่อำเภอเท่านั้นที่สามารถจัดการ/อนุมัติผู้ใช้งานได้
        </p>
      </div>
    );
  }

  const openCreateModal = () => {
    setModalMode("create");
    setEditingUser(null);
    setFormUsername("");
    setFormPassword("");
    setFormFullName("");
    setFormRole("tambon_officer");
    setFormDistrict(districts[0]?.code || "");
    setFormSubdistrict("");
    setFormOrg("");
    setFormPhone("");
    setFormLineId("");
    setFormError("");
  };

  const openEditModal = (target: ManagedUser) => {
    setModalMode("edit");
    setEditingUser(target);
    setFormUsername(target.username);
    setFormPassword("");
    setFormFullName(target.full_name);
    setFormRole(target.role);
    setFormDistrict(target.district_code || "");
    setFormSubdistrict(target.subdistrict_code || "");
    setFormOrg(target.organization);
    setFormPhone(target.phone || "");
    setFormLineId(target.line_id || "");
    setFormError("");
  };

  const autoFillOrg = (role: UserRole, distCode: string, subCode: string) => {
    if (modalMode !== "create") return;
    if (role === "super_admin") {
      setFormOrg("ศูนย์เทคโนโลยีสารสนเทศ ปภ. จังหวัดขอนแก่น");
    } else if (role === "admin") {
      setFormOrg("สำนักงาน ปภ. จังหวัดขอนแก่น");
    } else if (role === "executive") {
      setFormOrg("ศาลากลางจังหวัดขอนแก่น");
    } else if (role === "amphoe_officer") {
      const d = districts.find((x) => x.code === distCode);
      if (d) setFormOrg(`ที่ทำการปกครองอำเภอ${d.name_th}`);
    } else if (role === "tambon_officer") {
      const d = districts.find((x) => x.code === distCode);
      const s = subdistricts.find((x) => x.code === subCode);
      if (d && s) {
        setFormOrg(`อบต.${s.name_th.replace(/^ต\./, "")} อ.${d.name_th}`);
      }
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const needsDistrict =
        formRole === "amphoe_officer" || formRole === "tambon_officer";
      const needsSubdistrict = formRole === "tambon_officer";

      if (modalMode === "create") {
        await api.createUser({
          username: formUsername.trim(),
          password: formPassword,
          full_name: formFullName.trim(),
          role: formRole,
          district_code: needsDistrict ? formDistrict || null : null,
          subdistrict_code: needsSubdistrict ? formSubdistrict || null : null,
          organization: formOrg.trim(),
          phone: formPhone.trim(),
          line_id: formLineId.trim().replace(/^@/, ""),
        });
        flash(`สร้างบัญชี "${formUsername.trim()}" เรียบร้อยแล้ว`);
      } else if (editingUser) {
        await api.updateUser(editingUser.id, {
          full_name: formFullName.trim(),
          role: formRole,
          district_code: needsDistrict ? formDistrict || null : null,
          subdistrict_code: needsSubdistrict ? formSubdistrict || null : null,
          organization: formOrg.trim(),
          phone: formPhone.trim(),
          line_id: formLineId.trim().replace(/^@/, ""),
        });
        flash(`อัปเดตข้อมูล "${formFullName.trim()}" เรียบร้อยแล้ว`);
      }
      setModalMode(null);
      await load();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "บันทึกข้อมูลผู้ใช้งานไม่สำเร็จ",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (target: ManagedUser) => {
    try {
      await api.updateUser(target.id, { is_active: !target.is_active });
      flash(
        target.is_active
          ? `ระงับการใช้งาน "${target.username}" แล้ว`
          : `เปิดใช้งาน "${target.username}" อีกครั้งแล้ว`,
      );
      await load();
    } catch (err) {
      flash(err instanceof Error ? err.message : "เปลี่ยนสถานะไม่สำเร็จ");
    }
  };

  const handleApprove = async (
    target: ManagedUser,
    decision: "approved" | "rejected",
  ) => {
    try {
      await api.approveUser(target.id, decision);
      flash(
        decision === "approved"
          ? `อนุมัติบัญชี "${target.full_name}" เรียบร้อยแล้ว — เข้าใช้งานได้ทันที`
          : `ปฏิเสธคำขอของ "${target.full_name}" แล้ว`,
      );
      await load();
    } catch (err) {
      flash(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvError("");
    setInvSaving(true);
    try {
      const effectiveRole: UserRole =
        user?.role === "tambon_officer"
          ? "tambon_officer"
          : user?.role === "amphoe_officer"
            ? "amphoe_officer"
            : invRole;
      const effectiveDist =
        user?.role === "amphoe_officer" || user?.role === "tambon_officer"
          ? user.districtCode
          : effectiveRole === "amphoe_officer" ||
              effectiveRole === "tambon_officer"
            ? invDistrict || null
            : null;
      const effectiveSub =
        user?.role === "tambon_officer"
          ? user.subdistrictCode
          : effectiveRole === "tambon_officer"
            ? invSubdistrict || null
            : null;

      const res = await api.createInvite({
        role: effectiveRole,
        district_code: effectiveDist,
        subdistrict_code: effectiveSub,
        organization: invOrg.trim(),
        max_uses: invMaxUses,
        expires_days: invDays,
      });
      const distName =
        districts.find((d) => d.code === effectiveDist)?.name_th ||
        (effectiveDist && user?.districtCode === effectiveDist
          ? user.districtName
          : null);
      const subName =
        invSubdistricts.find((s) => s.code === effectiveSub)?.name_th ||
        (effectiveSub && user?.subdistrictCode === effectiveSub
          ? user.subdistrictName
          : null);
      const areaLabel = subName
        ? `${subName}${distName ? ` อ.${distName}` : ""}`
        : distName
          ? `อ.${distName}`
          : "ทั้งจังหวัดขอนแก่น";

      setShowInviteModal(false);
      setActiveTab("invites");
      setQrInvite({ invite: res.invite, areaLabel });
      flash("สร้างลิงก์เชิญเฉพาะพื้นที่เรียบร้อยแล้ว");
      await load();
    } catch (err) {
      setInvError(
        err instanceof Error ? err.message : "สร้างลิงก์เชิญไม่สำเร็จ",
      );
    } finally {
      setInvSaving(false);
    }
  };

  const copyInvite = (inv: UserInviteRecord, withMessage: boolean) => {
    const url = `${window.location.origin}/register?invite=${inv.token}`;
    const areaText = inv.subdistrict_name
      ? `${inv.subdistrict_name} อ.${inv.district_name}`
      : inv.district_name
        ? `อ.${inv.district_name}`
        : "ทั้งจังหวัดขอนแก่น";
    const payload = withMessage
      ? `เชิญลงทะเบียนเจ้าหน้าที่ระบบบริหารจัดการภัยแล้ง ปภ.ขอนแก่น\nบทบาท: ${ROLE_LABELS[inv.role]} (${areaText})\nคลิกลงทะเบียน (อนุมัติทันที): ${url}`
      : url;
    navigator.clipboard?.writeText(payload).catch(() => {});
    setCopiedToken(`${inv.token}-${withMessage ? "msg" : "url"}`);
    window.setTimeout(() => setCopiedToken(null), 2000);
  };

  const downloadCsvTemplate = () => {
    const sample = [
      "username,full_name,role,district_name,subdistrict_name,organization,phone,line_id,password",
      "tambon_demo1,นายทดสอบ ระบบหนึ่ง,tambon_officer,บ้านไผ่,ในเมือง,เทศบาลในเมือง อ.บ้านไผ่,081-111-2222,demo1.bp,ddpm1234",
      "amphoe_demo1,นางสาวทดสอบ อำเภอ,amphoe_officer,น้ำพอง,,ที่ทำการปกครองอำเภอน้ำพอง,082-333-4444,demo1.np,ddpm1234",
    ].join("\n");
    const blob = new Blob(["\uFEFF" + sample], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ddpm_officers_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkImport = async () => {
    const lines = parseCsvLines(csvText);
    if (lines.length < 2) {
      setImportResult({
        created: 0,
        skipped: 0,
        errors: ["กรุณาวางข้อมูล CSV อย่างน้อย 1 แถว (รวมหัวตาราง)"],
      });
      return;
    }
    const header = lines[0].map((h) => h.toLowerCase());
    const idx = (name: string) => header.indexOf(name);
    const rows = lines.slice(1).map((cols) => ({
      username: cols[idx("username")] || "",
      full_name: cols[idx("full_name")] || cols[1] || "",
      role: (cols[idx("role")] || "tambon_officer") as UserRole,
      district_name: cols[idx("district_name")] || "",
      subdistrict_name: cols[idx("subdistrict_name")] || "",
      organization: cols[idx("organization")] || "",
      phone: cols[idx("phone")] || "",
      line_id: cols[idx("line_id")] || "",
      password: cols[idx("password")] || "ddpm1234",
    }));

    setImportBusy(true);
    try {
      const res = await api.importUsers(rows);
      setImportResult(res);
      if (res.created > 0) {
        flash(`นำเข้าบัญชีเจ้าหน้าที่สำเร็จ ${res.created} บัญชี`);
        await load();
      }
    } catch (err) {
      setImportResult({
        created: 0,
        skipped: 0,
        errors: [err instanceof Error ? err.message : "นำเข้าข้อมูลไม่สำเร็จ"],
      });
    } finally {
      setImportBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError("");
    setResetSaving(true);
    try {
      await api.resetUserPassword(resetTarget.id, newPassword);
      flash(`ตั้งรหัสผ่านใหม่ให้ "${resetTarget.username}" เรียบร้อยแล้ว`);
      setResetTarget(null);
      setNewPassword("");
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : "เปลี่ยนรหัสผ่านไม่สำเร็จ",
      );
    } finally {
      setResetSaving(false);
    }
  };

  const needsDistrict =
    formRole === "amphoe_officer" || formRole === "tambon_officer";
  const needsSubdistrict = formRole === "tambon_officer";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <IconUsers size={22} className="text-[#0F2942]" />
            <h1 className="text-xl font-bold text-slate-900">
              {isSuperAdmin
                ? "จัดการผู้ใช้งานและเปิดสิทธิ์เจ้าหน้าที่"
                : "อนุมัติคำขอลงทะเบียนและเชิญเจ้าหน้าที่ในเขต"}
            </h1>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            {isSuperAdmin
              ? "อนุมัติคำขอลงทะเบียน สร้างลิงก์เชิญเฉพาะพื้นที่ นำเข้าไฟล์ CSV และจัดการบัญชีทั้งจังหวัด"
              : "อนุมัติเจ้าหน้าที่ที่ลงทะเบียนใหม่และสร้างลิงก์เชิญสำหรับส่งเข้ากลุ่ม LINE"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setInvError("");
              setInvRole("tambon_officer");
              setInvDistrict(user?.districtCode || districts[0]?.code || "");
              setInvSubdistrict("");
              setInvOrg("");
              setShowInviteModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            <IconPlus size={14} />
            <span>สร้างลิงก์เชิญเข้าเขต</span>
          </button>

          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportResult(null);
                  setCsvText("");
                  setShowImportModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>นำเข้า CSV</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#173a5c]"
              >
                <IconPlus size={14} />
                <span>เพิ่มผู้ใช้งาน</span>
              </button>
            </>
          )}
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900">
          <IconCheck size={16} className="text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      {/* KPI Strip (Super Admin) */}
      {isSuperAdmin && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              ผู้ใช้งานทั้งหมด
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {stats.total}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
            <div className="text-xs font-medium text-amber-800">
              รออนุมัติลงทะเบียน
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
              {stats.pending}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">กำลังใช้งาน</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
              {stats.active}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              เจ้าหน้าที่อำเภอ / ตำบล
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
              {stats.local}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("pending")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === "pending"
              ? "bg-amber-600 text-white shadow-xs"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <span>คำขอรออนุมัติ</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
              activeTab === "pending"
                ? "bg-white/20 text-white"
                : pendingUsers.length > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-500"
            }`}
          >
            {pendingUsers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("users")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === "users"
              ? "bg-[#0F2942] text-white shadow-xs"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <span>
            {isSuperAdmin
              ? "รายชื่อผู้ใช้งานทั้งหมด"
              : user?.role === "amphoe_officer" ||
                  user?.role === "tambon_officer"
                ? "เจ้าหน้าที่ในเขตของฉัน"
                : "รายชื่อเจ้าหน้าที่ในพื้นที่"}
          </span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
              activeTab === "users"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {users.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("invites")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === "invites"
              ? "bg-emerald-700 text-white shadow-xs"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <span>ลิงก์เชิญเฉพาะพื้นที่</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
              activeTab === "invites"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {invites.length}
          </span>
        </button>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab("api_keys")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === "api_keys"
                ? "bg-purple-700 text-white shadow-xs"
                : "bg-white text-purple-900 border border-purple-200 hover:bg-purple-50"
            }`}
          >
            <IconShield size={13} />
            <span>API Keys (เชื่อมต่อภายนอก)</span>
          </button>
        )}
      </div>

      {/* TAB 1: Pending Approval Queue */}
      {activeTab === "pending" && (
        <div className="space-y-3">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
              กำลังโหลดคำขอรออนุมัติ...
            </div>
          ) : pendingUsers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              ไม่มีคำขอลงทะเบียนค้างอนุมัติในขณะนี้
            </div>
          ) : (
            pendingUsers.map((p) => {
              const areaLabel = p.subdistrict_name
                ? `${p.subdistrict_name} อ.${p.district_name}`
                : p.district_name
                  ? `อ.${p.district_name}`
                  : "ทั้งจังหวัดขอนแก่น";
              return (
                <div
                  key={p.id}
                  className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {p.full_name}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${ROLE_BADGE[p.role]}`}
                      >
                        {ROLE_LABELS[p.role]}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        @{p.username}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      {p.organization} · เขต: <strong>{areaLabel}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {p.phone && (
                        <a
                          href={`tel:${p.phone.replace(/[^0-9+]/g, "")}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-[#0F2942] hover:bg-[#0F2942] hover:text-white transition"
                        >
                          <IconPhone size={11} />
                          <span>{p.phone}</span>
                        </a>
                      )}
                      {p.line_id && (
                        <a
                          href={`https://line.me/ti/p/~${encodeURIComponent(p.line_id.replace(/^@/, ""))}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2.5 py-1 text-[11px] font-semibold text-[#048C3C] hover:bg-[#06C755] hover:text-white transition"
                        >
                          LINE: {p.line_id}
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApprove(p, "approved")}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <IconCheck size={14} />
                      <span>อนุมัติเข้าใช้งาน</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprove(p, "rejected")}
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      ไม่อนุมัติ
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Scoped Officers / All Users Table */}
      {activeTab === "users" && (
        <>
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="relative min-w-[220px] flex-1">
              <IconSearch
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อ, username, หน่วยงาน, เบอร์โทร, LINE ID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-[#0F2942] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">ทุกบทบาท</option>
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            {user?.role !== "amphoe_officer" &&
              user?.role !== "tambon_officer" && (
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="all">ทุกอำเภอ</option>
                {districts.map((d) => (
                  <option key={d.code} value={d.code}>
                    อ.{d.name_th}
                  </option>
                ))}
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">ทุกสถานะ</option>
              <option value="active">ใช้งานอยู่</option>
              <option value="inactive">ระงับ / รออนุมัติ</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3">ผู้ใช้งาน</th>
                    <th className="whitespace-nowrap px-4 py-3">บทบาท</th>
                    <th className="whitespace-nowrap px-4 py-3">
                      หน่วยงาน / เขตพื้นที่
                    </th>
                    <th className="whitespace-nowrap px-4 py-3">
                      ช่องทางติดต่อ (โทร / LINE)
                    </th>
                    <th className="whitespace-nowrap px-4 py-3">สถานะ</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">
                      จัดการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-slate-400"
                      >
                        กำลังโหลดรายชื่อผู้ใช้งาน...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-slate-400"
                      >
                        ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไข
                      </td>
                    </tr>
                  ) : (
                    filtered.map((u) => {
                      const isSelf = u.id === user?.id;
                      const areaLabel = u.subdistrict_name
                        ? `${u.subdistrict_name} อ.${u.district_name}`
                        : u.district_name
                          ? `อ.${u.district_name}`
                          : "ทั้งจังหวัดขอนแก่น";

                      return (
                        <tr
                          key={u.id}
                          className={`transition hover:bg-slate-50/70 ${!u.is_active ? "bg-slate-50/60 opacity-80" : ""}`}
                        >
                          <td className="px-4 py-3 align-top">
                            <div className="font-semibold text-slate-900">
                              {u.full_name}
                              {isSelf && (
                                <span className="ml-1.5 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                  คุณ
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              @{u.username}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 align-top">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ROLE_BADGE[u.role]}`}
                            >
                              {ROLE_LABELS[u.role]}
                            </span>
                          </td>

                          <td className="px-4 py-3 align-top">
                            <div className="font-medium text-slate-800">
                              {u.organization}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              เขต: {areaLabel}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {u.phone && (
                                <a
                                  href={`tel:${u.phone.replace(/[^0-9+]/g, "")}`}
                                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-[#0F2942] hover:bg-[#0F2942] hover:text-white transition"
                                >
                                  <IconPhone size={11} />
                                  <span>{u.phone}</span>
                                </a>
                              )}
                              {u.line_id && (
                                <a
                                  href={`https://line.me/ti/p/~${encodeURIComponent(u.line_id.replace(/^@/, ""))}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2 py-1 text-[11px] font-semibold text-[#048C3C] ring-1 ring-[#06C755]/25 hover:bg-[#06C755] hover:text-white transition"
                                >
                                  LINE: {u.line_id}
                                </a>
                              )}
                              {!u.phone && !u.line_id && (
                                <span className="text-slate-400">—</span>
                              )}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 align-top">
                            {u.approval_status === "pending" ? (
                              <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                                รออนุมัติ
                              </span>
                            ) : (
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                                  u.is_active
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-slate-300 bg-slate-100 text-slate-600"
                                }`}
                              >
                                {u.is_active ? "ใช้งานอยู่" : "ระงับสิทธิ์"}
                              </span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 align-top text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {u.approval_status === "pending" ? (
                                <button
                                  type="button"
                                  onClick={() => handleApprove(u, "approved")}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  อนุมัติ
                                </button>
                              ) : isSuperAdmin ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(u)}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    แก้ไข
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetTarget(u);
                                      setNewPassword("");
                                      setResetError("");
                                    }}
                                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                                  >
                                    รีเซ็ตรหัส
                                  </button>
                                  {!isSelf && (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleActive(u)}
                                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                                        u.is_active
                                          ? "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                                          : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      }`}
                                    >
                                      {u.is_active ? "ระงับ" : "เปิดใช้"}
                                    </button>
                                  )}
                                </>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  อนุมัติแล้ว
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* TAB 3: Area Invite Links */}
      {activeTab === "invites" && (
        <div className="space-y-3">
          {invites.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              ยังไม่มีลิงก์เชิญที่ใช้งานได้ — กด "สร้างลิงก์เชิญเข้าเขต" เพื่อสร้างลิงก์ส่งเข้ากลุ่ม LINE ของอำเภอ/ตำบล
            </div>
          ) : (
            invites.map((inv) => {
              const areaText = inv.subdistrict_name
                ? `${inv.subdistrict_name} อ.${inv.district_name}`
                : inv.district_name
                  ? `อ.${inv.district_name}`
                  : "ทั้งจังหวัดขอนแก่น";
              const inviteUrl = `${window.location.origin}/register?invite=${inv.token}`;
              return (
                <div
                  key={inv.token}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${ROLE_BADGE[inv.role]}`}
                      >
                        {ROLE_LABELS[inv.role]}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {areaText}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        ใช้แล้ว {inv.used_count}/{inv.max_uses} คน
                      </span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-500">
                      {inviteUrl}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      หมดอายุ:{" "}
                      {new Date(inv.expires_at).toLocaleDateString("th-TH", {
                        day: "numeric",
                        month: "short",
                        year: "2-digit",
                      })}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQrInvite({ invite: inv, areaLabel: areaText })}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#0F2942]/30 bg-[#0F2942]/5 px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-[#0F2942]/10"
                    >
                      <span>แสดง QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyInvite(inv, false)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <IconClipboard size={13} />
                      <span>
                        {copiedToken === `${inv.token}-url`
                          ? "คัดลอกลิงก์แล้ว ✓"
                          : "คัดลอกลิงก์"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyInvite(inv, true)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#06C755] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#05a847]"
                    >
                      <IconClipboard size={13} />
                      <span>
                        {copiedToken === `${inv.token}-msg`
                          ? "คัดลอกข้อความแล้ว ✓"
                          : "คัดลอกส่ง LINE"}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: Super Admin API Keys */}
      {activeTab === "api_keys" && isSuperAdmin && (
        <ApiKeysPanel districts={districts} onFlash={flash} />
      )}

      {/* Create Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                สร้างลิงก์เชิญเจ้าหน้าที่เฉพาะพื้นที่
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateInvite} className="space-y-3.5 p-5">
              {invError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {invError}
                </div>
              )}
              {user?.role !== "amphoe_officer" &&
                user?.role !== "tambon_officer" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    บทบาทที่จะได้รับ
                  </label>
                  <select
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="tambon_officer">เจ้าหน้าที่ตำบล</option>
                    <option value="amphoe_officer">เจ้าหน้าที่อำเภอ</option>
                    {(isSuperAdmin || user?.role === "admin") && (
                      <>
                        <option value="admin">ผู้ดูแลระบบ (ปภ.จังหวัด)</option>
                        <option value="executive">ผู้บริหารจังหวัด</option>
                      </>
                    )}
                  </select>
                </div>
              )}
              {(invRole === "amphoe_officer" ||
                invRole === "tambon_officer" ||
                user?.role === "amphoe_officer" ||
                user?.role === "tambon_officer") && (
                <div
                  className={
                    user?.role === "amphoe_officer"
                      ? ""
                      : "grid grid-cols-2 gap-2.5"
                  }
                >
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      อำเภอ
                    </label>
                    <select
                      required
                      disabled={
                        user?.role === "amphoe_officer" ||
                        user?.role === "tambon_officer"
                      }
                      value={invDistrict}
                      onChange={(e) => {
                        setInvDistrict(e.target.value);
                        setInvSubdistrict("");
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    >
                      <option value="">— เลือกอำเภอ —</option>
                      {districts.map((d) => (
                        <option key={d.code} value={d.code}>
                          อ.{d.name_th}
                        </option>
                      ))}
                    </select>
                  </div>
                  {user?.role !== "amphoe_officer" &&
                    (invRole === "tambon_officer" ||
                      user?.role === "tambon_officer") && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        ตำบล
                      </label>
                      <select
                        required
                        disabled={user?.role === "tambon_officer"}
                        value={invSubdistrict}
                        onChange={(e) => setInvSubdistrict(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                      >
                        <option value="">— เลือกตำบล —</option>
                        {invSubdistricts.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name_th}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    จำกัดจำนวนผู้สมัคร (คน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={invMaxUses}
                    onChange={(e) => setInvMaxUses(Number(e.target.value) || 5)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    หมดอายุภายใน (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={invDays}
                    onChange={(e) => setInvDays(Number(e.target.value) || 7)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={invSaving}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {invSaving ? "กำลังสร้าง..." : "สร้างลิงก์เชิญ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal (Super Admin) */}
      {showImportModal && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                นำเข้าบัญชีเจ้าหน้าที่จากไฟล์ CSV / Excel
              </h2>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            <div className="space-y-3.5 p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                <span className="text-slate-600">
                  รองรับคอลัมน์:{" "}
                  <code className="font-mono text-[11px] text-slate-800">
                    username,full_name,role,district_name,subdistrict_name,organization,phone,line_id,password
                  </code>
                </span>
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-[#0F2942] hover:bg-slate-100"
                >
                  ดาวน์โหลดไฟล์ตัวอย่าง CSV
                </button>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  เลือกไฟล์ CSV (UTF-8) หรือวางข้อมูลด้านล่าง
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file.text().then((t) => setCsvText(t));
                  }}
                  className="mb-2 block w-full text-xs text-slate-600"
                />
                <textarea
                  rows={7}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="username,full_name,role,district_name,subdistrict_name,organization,phone,line_id,password"
                  className="w-full rounded-xl border border-slate-300 p-3 font-mono text-[11px]"
                />
              </div>

              {importResult && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                  <div className="font-semibold text-slate-900">
                    นำเข้าสำเร็จ: {importResult.created} · ข้ามซ้ำ:{" "}
                    {importResult.skipped} · ผิดพลาด: {importResult.errors.length}
                  </div>
                  {importResult.errors.length > 0 && (
                    <ul className="list-disc pl-4 text-red-700 space-y-0.5">
                      {importResult.errors.slice(0, 10).map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  disabled={importBusy || !csvText.trim()}
                  onClick={handleBulkImport}
                  className="rounded-xl bg-[#0F2942] px-5 py-2 font-bold text-white hover:bg-[#173a5c] disabled:opacity-50"
                >
                  {importBusy ? "กำลังนำเข้า..." : "เริ่มนำเข้าบัญชี"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit User Modal */}
      {modalMode && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {modalMode === "create"
                  ? "เพิ่มผู้ใช้งานใหม่"
                  : `แก้ไขบัญชี @${editingUser?.username}`}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-3.5 p-5">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {formError}
                </div>
              )}

              {modalMode === "create" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      ชื่อผู้ใช้ (Username) *
                    </label>
                    <input
                      type="text"
                      required
                      value={formUsername}
                      onChange={(e) => setFormUsername(e.target.value)}
                      placeholder="เช่น tambon_nonhan"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      รหัสผ่านเริ่มต้น *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="อย่างน้อย 6 ตัวอักษร"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  ชื่อ-นามสกุล *
                </label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  placeholder="เช่น นายสมชาย ใจดี"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  บทบาท / สิทธิ์การใช้งาน *
                </label>
                <select
                  value={formRole}
                  disabled={editingUser?.id === user?.id}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setFormRole(nextRole);
                    autoFillOrg(nextRole, formDistrict, formSubdistrict);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              {needsDistrict && (
                <div className={needsSubdistrict ? "grid grid-cols-2 gap-3" : ""}>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      อำเภอรับผิดชอบ *
                    </label>
                    <select
                      required
                      value={formDistrict}
                      onChange={(e) => {
                        setFormDistrict(e.target.value);
                        setFormSubdistrict("");
                        autoFillOrg(formRole, e.target.value, "");
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">— เลือกอำเภอ —</option>
                      {districts.map((d) => (
                        <option key={d.code} value={d.code}>
                          อ.{d.name_th}
                        </option>
                      ))}
                    </select>
                  </div>

                  {needsSubdistrict && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        ตำบลรับผิดชอบ *
                      </label>
                      <select
                        required
                        value={formSubdistrict}
                        onChange={(e) => {
                          setFormSubdistrict(e.target.value);
                          autoFillOrg(formRole, formDistrict, e.target.value);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">— เลือกตำบล —</option>
                        {subdistricts.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name_th}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  หน่วยงาน *
                </label>
                <input
                  type="text"
                  required
                  value={formOrg}
                  onChange={(e) => setFormOrg(e.target.value)}
                  placeholder="เช่น อบต.ดงเค็ง อ.หนองสองห้อง"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    เบอร์โทรศัพท์
                  </label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="เช่น 089-123-4567"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    LINE ID
                  </label>
                  <input
                    type="text"
                    value={formLineId}
                    onChange={(e) => setFormLineId(e.target.value)}
                    placeholder="เช่น somchai.kk"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0F2942] px-5 py-2 text-xs font-bold text-white hover:bg-[#173a5c] disabled:opacity-50"
                >
                  {saving
                    ? "กำลังบันทึก..."
                    : modalMode === "create"
                      ? "สร้างบัญชีผู้ใช้"
                      : "บันทึกการแก้ไข"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                รีเซ็ตรหัสผ่าน
              </h2>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-3.5 p-5">
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                บัญชี: <strong>{resetTarget.full_name}</strong> (@
                {resetTarget.username})
              </div>
              {resetError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {resetError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร) *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={resetSaving}
                  className="rounded-xl bg-amber-600 px-5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {resetSaving ? "กำลังบันทึก..." : "ตั้งรหัสผ่านใหม่"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Auto-open QR Code Modal */}
      {qrInvite && (
        <InviteQrModal
          invite={qrInvite.invite}
          areaLabel={qrInvite.areaLabel}
          onClose={() => setQrInvite(null)}
        />
      )}
    </div>
  );
}
