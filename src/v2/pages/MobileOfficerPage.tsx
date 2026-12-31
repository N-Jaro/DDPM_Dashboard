import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import { DroughtMap } from "../components/DroughtMap";
import { ImportResourcesModal } from "../components/ImportResourcesModal";
import { InviteQrModal } from "../components/InviteQrModal";
import { LocationPickerMap } from "../components/LocationPickerMap";
import { MobileTeamTab } from "../components/MobileTeamTab";
import { ResolveIssueModal } from "../components/ResolveIssueModal";
import {
  IconAlert,
  IconCheck,
  IconClipboard,
  IconDroplet,
  IconLogOut,
  IconMap,
  IconMapPin,
  IconPhone,
  IconPlus,
  IconSearch,
  IconSwap,
  IconTruck,
  IconUsers,
  IconX,
} from "../components/Icons";
import { WaterLevelBox } from "../components/WaterLevelBox";
import {
  CATEGORY_LABELS,
  getIssueAssignedResourceBadge,
  ISSUE_STATUS_META,
  RESOURCE_STATUS_META,
  ROLE_LABELS,
  VERIFICATION_STATUS_META,
  type DroughtIssue,
  type ResourceCategory,
  type ResourceRecord,
  type ResourceStatus,
  type UserInviteRecord,
} from "../types";
import { formatRunOutDate, haversineKm } from "../utils/geo";
import { setPreferDesktop } from "../utils/device";

type MobileTab = "issues" | "resources" | "track" | "team";
type IssueSubTab = "pending_verify" | "unassigned" | "helping" | "resolved" | "all";
type ResourceSection = "equipment" | "water_source";
type RelationFilter = "all" | "own" | "borrowed_in" | "lent_out";
type StatusQuickFilter = "all" | "available" | "in_use" | "borrowed";

export function MobileOfficerPage() {
  const { user, logout, canWrite, boundaryText } = useAuth();
  const navigate = useNavigate();
  const isLocal =
    user?.role === "tambon_officer" || user?.role === "amphoe_officer";
  const canCreateInvite =
    user?.role === "super_admin" ||
    user?.role === "admin" ||
    user?.role === "amphoe_officer" ||
    user?.role === "tambon_officer";

  const [tab, setTab] = useState<MobileTab>("issues");
  const [issueSubTab, setIssueSubTab] = useState<IssueSubTab>("unassigned");
  const [resSection, setResSection] = useState<ResourceSection>("equipment");
  const [relationFilter, setRelationFilter] = useState<RelationFilter>("all");
  const [statusQuickFilter, setStatusQuickFilter] =
    useState<StatusQuickFilter>("all");
  const [resSearch, setResSearch] = useState("");
  const [trackView, setTrackView] = useState<"list" | "map">("map");

  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [allAvailableResources, setAllAvailableResources] = useState<
    ResourceRecord[]
  >([]);

  const [showCreate, setShowCreate] = useState(false);
  const [showAddResource, setShowAddResource] = useState(false);
  const [showImportExcel, setShowImportExcel] = useState(false);
  const [newResName, setNewResName] = useState("");
  const [newResCategory, setNewResCategory] = useState<ResourceCategory>("pump");
  const [newResKind, setNewResKind] = useState("เครื่องสูบน้ำ");
  const [newResSpec, setNewResSpec] = useState("");
  const [newResPhone, setNewResPhone] = useState("");
  const [newResCapM3, setNewResCapM3] = useState("");
  const [newResPct, setNewResPct] = useState("60");
  const [newResLat, setNewResLat] = useState<number | undefined>(undefined);
  const [newResLng, setNewResLng] = useState<number | undefined>(undefined);
  const [addResError, setAddResError] = useState("");
  const [addResBusy, setAddResBusy] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<DroughtIssue | null>(null);
  const [borrowModal, setBorrowModal] = useState<{
    resource: ResourceRecord;
    issueId?: number | null;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [toast, setToast] = useState("");

  // Mobile Phone Verification Modal
  const [verifyTarget, setVerifyTarget] = useState<DroughtIssue | null>(null);
  const [verifyDays, setVerifyDays] = useState(0);
  const [verifyHouseholds, setVerifyHouseholds] = useState(0);
  const [verifyPeople, setVerifyPeople] = useState(0);
  const [verifyFragile, setVerifyFragile] = useState(0);
  const [verifyNote, setVerifyNote] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Mobile Nearest-Resource Picker Modal
  const [pickerIssue, setPickerIssue] = useState<DroughtIssue | null>(null);
  const [pickerCategory, setPickerCategory] = useState<
    "all" | ResourceCategory
  >("all");
  const [pickerSearch, setPickerSearch] = useState("");

  // Mobile Invite Link + QR Modal
  const [showInviteSheet, setShowInviteSheet] = useState(false);
  const [invMaxUses, setInvMaxUses] = useState(10);
  const [invDays, setInvDays] = useState(7);
  const [invBusy, setInvBusy] = useState(false);
  const [invError, setInvError] = useState("");
  const [qrInvite, setQrInvite] = useState<{
    invite: UserInviteRecord;
    areaLabel?: string;
  } | null>(null);

  const handleQuickCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setInvError("");
    setInvBusy(true);
    try {
      const role =
        user.role === "tambon_officer" ? "tambon_officer" : "amphoe_officer";
      const res = await api.createInvite({
        role,
        district_code: user.districtCode,
        subdistrict_code:
          role === "tambon_officer" ? user.subdistrictCode : null,
        organization: user.organization || "",
        max_uses: invMaxUses,
        expires_days: invDays,
      });
      setShowInviteSheet(false);
      setQrInvite({
        invite: res.invite,
        areaLabel: boundaryText,
      });
      flash("สร้างลิงก์เชิญและ QR Code เรียบร้อยแล้ว");
    } catch (err) {
      setInvError(
        err instanceof Error ? err.message : "สร้างลิงก์เชิญไม่สำเร็จ",
      );
    } finally {
      setInvBusy(false);
    }
  };

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const load = useCallback(async () => {
    const scope = isLocal ? "my_area" : "all";
    const [issRes, resRes, availRes] = await Promise.all([
      api.getIssues({ scope }),
      api.getResources({ scope }),
      api.getResources({ status: "available" }),
    ]);
    setIssues(issRes.issues);
    setResources(resRes.resources);
    setAllAvailableResources(availRes.resources);
  }, [isLocal]);

  useEffect(() => {
    load();
  }, [load]);

  const getRelation = useCallback(
    (r: ResourceRecord): "own_home" | "lent_out" | "borrowed_in" | "other" => {
      if (!isLocal) return "other";
      const isMine =
        user?.role === "tambon_officer"
          ? Boolean(
            user.subdistrictCode &&
            r.owner_subdistrict_code === user.subdistrictCode,
          )
          : Boolean(
            user?.districtCode &&
            r.owner_district_code === user.districtCode,
          );
      const isHere =
        user?.role === "tambon_officer"
          ? Boolean(
            user.subdistrictCode &&
            r.current_subdistrict_code === user.subdistrictCode,
          )
          : Boolean(
            user?.districtCode &&
            r.current_district_code === user.districtCode,
          );
      if (isMine && r.is_borrowed) return "lent_out";
      if (isMine) return "own_home";
      if (!isMine && r.is_borrowed && isHere) return "borrowed_in";
      return "other";
    },
    [isLocal, user?.role, user?.districtCode, user?.subdistrictCode],
  );

  // Issues counts & filtered list (5 workflow tabs matching desktop)
  const issueCounts = useMemo(() => {
    const pending = issues.filter(
      (i) =>
        (i.verification_status ?? "pending") === "pending" &&
        i.status !== "resolved",
    ).length;
    const unassigned = issues.filter(
      (i) =>
        (i.verification_status ?? "pending") === "verified" &&
        i.status !== "resolved" &&
        i.assigned_resources.length === 0,
    ).length;
    const helping = issues.filter(
      (i) =>
        (i.verification_status ?? "pending") === "verified" &&
        i.status !== "resolved" &&
        i.assigned_resources.length > 0,
    ).length;
    const resolved = issues.filter((i) => i.status === "resolved").length;
    return { pending, unassigned, helping, resolved, all: issues.length };
  }, [issues]);

  const visibleIssues = useMemo(() => {
    if (issueSubTab === "pending_verify") {
      return issues.filter(
        (i) =>
          (i.verification_status ?? "pending") === "pending" &&
          i.status !== "resolved",
      );
    }
    if (issueSubTab === "unassigned") {
      return issues.filter(
        (i) =>
          (i.verification_status ?? "pending") === "verified" &&
          i.status !== "resolved" &&
          i.assigned_resources.length === 0,
      );
    }
    if (issueSubTab === "helping") {
      return issues.filter(
        (i) =>
          (i.verification_status ?? "pending") === "verified" &&
          i.status !== "resolved" &&
          i.assigned_resources.length > 0,
      );
    }
    if (issueSubTab === "resolved") {
      return issues.filter((i) => i.status === "resolved");
    }
    return issues;
  }, [issues, issueSubTab]);

  // Resources split: equipment vs water sources
  const allEquipment = useMemo(
    () => resources.filter((r) => r.category !== "water_source"),
    [resources],
  );
  const allWaterSources = useMemo(
    () => resources.filter((r) => r.category === "water_source"),
    [resources],
  );

  const relationCounts = useMemo(() => {
    let own = 0;
    let borrowedIn = 0;
    let lentOut = 0;
    for (const r of allEquipment) {
      const rel = getRelation(r);
      if (rel === "own_home") own++;
      else if (rel === "lent_out") {
        own++;
        lentOut++;
      } else if (rel === "borrowed_in") borrowedIn++;
    }
    return { all: allEquipment.length, own, borrowedIn, lentOut };
  }, [allEquipment, getRelation]);

  const statusCounts = useMemo(
    () => ({
      all: allEquipment.length,
      available: allEquipment.filter((r) => r.status === "available").length,
      in_use: allEquipment.filter((r) => r.status === "in_use").length,
      borrowed: allEquipment.filter((r) => r.is_borrowed).length,
    }),
    [allEquipment],
  );

  const visibleEquipment = useMemo(() => {
    const q = resSearch.trim().toLowerCase();
    return allEquipment.filter((r) => {
      if (isLocal) {
        const rel = getRelation(r);
        if (
          relationFilter === "own" &&
          rel !== "own_home" &&
          rel !== "lent_out"
        )
          return false;
        if (relationFilter === "borrowed_in" && rel !== "borrowed_in")
          return false;
        if (relationFilter === "lent_out" && rel !== "lent_out") return false;
      } else {
        if (statusQuickFilter === "available" && r.status !== "available")
          return false;
        if (statusQuickFilter === "in_use" && r.status !== "in_use")
          return false;
        if (statusQuickFilter === "borrowed" && !r.is_borrowed) return false;
      }
      if (q) {
        return [r.name, r.owner_name, r.current_location_label]
          .join(" ")
          .toLowerCase()
          .includes(q);
      }
      return true;
    });
  }, [
    allEquipment,
    isLocal,
    relationFilter,
    statusQuickFilter,
    resSearch,
    getRelation,
  ]);

  const visibleWaterSources = useMemo(() => {
    const q = resSearch.trim().toLowerCase();
    if (!q) return allWaterSources;
    return allWaterSources.filter((r) =>
      [r.name, r.owner_name, r.current_location_label]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [allWaterSources, resSearch]);

  const pickerResources = useMemo(() => {
    if (!pickerIssue) return [];
    const q = pickerSearch.trim().toLowerCase();
    return allAvailableResources
      .filter((r) => r.category !== "water_source")
      .filter((r) => pickerCategory === "all" || r.category === pickerCategory)
      .filter((r) => {
        if (!q) return true;
        return [r.name, r.kind, r.owner_name]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .map((r) => ({
        resource: r,
        distanceKm:
          Math.round(
            haversineKm(
              pickerIssue.latitude,
              pickerIssue.longitude,
              r.latitude,
              r.longitude,
            ) * 10,
          ) / 10,
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [pickerIssue, allAvailableResources, pickerCategory, pickerSearch]);

  const openVerifyModal = (iss: DroughtIssue) => {
    setVerifyTarget(iss);
    setVerifyDays(iss.water_days_remaining);
    setVerifyHouseholds(iss.affected_households);
    setVerifyPeople(iss.affected_people);
    setVerifyFragile(iss.fragile_population);
    setVerifyNote(iss.verification_note || "");
  };

  const submitVerify = async (decision: "verified" | "rejected") => {
    if (!verifyTarget) return;
    setVerifyBusy(true);
    try {
      await api.verifyIssue(verifyTarget.id, {
        decision,
        water_days_remaining: verifyDays,
        affected_households: verifyHouseholds,
        affected_people: verifyPeople,
        fragile_population: verifyFragile,
        note: verifyNote.trim(),
      });
      setVerifyTarget(null);
      await load();
      flash(
        decision === "verified"
          ? "ยืนยันเหตุภัยแล้งเรียบร้อยแล้ว"
          : "บันทึกเป็นแจ้งซ้ำ / ไม่พบเหตุแล้ว",
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleResourceStatus = async (
    r: ResourceRecord,
    status: ResourceStatus,
  ) => {
    setBusyId(r.id);
    try {
      await api.updateResourceStatus(r.id, status);
      await load();
      flash(`อัปเดต "${r.name}" เป็น ${RESOURCE_STATUS_META[status].label}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (r: ResourceRecord) => {
    setBusyId(r.id);
    try {
      await api.returnResource(r.id);
      await load();
      flash(
        r.is_borrowed
          ? `ส่งคืน "${r.name}" กลับต้นสังกัดแล้ว`
          : `"${r.name}" เสร็จภารกิจ กลับพร้อมใช้แล้ว`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAdjustWaterDays = async (iss: DroughtIssue, delta: number) => {
    const nextDays = Math.max(0, iss.water_days_remaining + delta);
    setBusyId(iss.id);
    try {
      await api.updateIssue(iss.id, {
        water_days_remaining: nextDays,
        note: `อัปเดตวันน้ำคงเหลือจากมือถือเป็น ${nextDays} วัน`,
      });
      await load();
      flash(`อัปเดตวันน้ำคงเหลือเป็น ${nextDays} วันแล้ว`);
    } finally {
      setBusyId(null);
    }
  };

  const openResolveModal = (iss: DroughtIssue) => {
    setResolveTarget(iss);
  };

  const openAddResourceModal = () => {
    setAddResError("");
    setNewResName("");
    const isWs = resSection === "water_source";
    setNewResCategory(isWs ? "water_source" : "pump");
    setNewResKind(isWs ? "สระเก็บน้ำ" : "เครื่องสูบน้ำ");
    setNewResSpec("");
    setNewResPhone(user?.phone || "");
    setNewResCapM3("");
    setNewResPct("60");
    setNewResLat(undefined);
    setNewResLng(undefined);
    setShowAddResource(true);
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setAddResError("");
    setAddResBusy(true);
    try {
      const ownerLevel =
        user.role === "tambon_officer"
          ? "tambon"
          : user.role === "amphoe_officer"
            ? "amphoe"
            : "province";
      const cap =
        newResCategory === "water_source" && newResCapM3.trim()
          ? Number(newResCapM3)
          : null;
      const pct =
        newResCategory === "water_source" && newResPct.trim()
          ? Number(newResPct)
          : null;
      await api.createResource({
        name: newResName.trim(),
        category: newResCategory,
        kind: newResKind.trim() || CATEGORY_LABELS[newResCategory],
        spec: newResSpec.trim(),
        owner_level: ownerLevel,
        owner_name: user.organization || boundaryText,
        owner_contact_name: user.fullName,
        owner_contact_phone: newResPhone.trim(),
        owner_district_code: user.districtCode,
        owner_subdistrict_code: user.subdistrictCode,
        latitude: newResLat,
        longitude: newResLng,
        water_capacity_m3: cap,
        water_percent: pct,
      });
      setShowAddResource(false);
      await load();
      flash(
        newResCategory === "water_source"
          ? "เพิ่มแหล่งน้ำใหม่เรียบร้อยแล้ว"
          : "เพิ่มทรัพยากรใหม่เรียบร้อยแล้ว",
      );
    } catch (err) {
      setAddResError(
        err instanceof Error ? err.message : "บันทึกทรัพยากรไม่สำเร็จ",
      );
    } finally {
      setAddResBusy(false);
    }
  };

  if (!user) return null;

  return (
    <div className="flex min-h-screen justify-center bg-slate-200/60">
      <div className="relative flex min-h-screen w-full max-w-md flex-col bg-[#EEF2F6] pb-24 shadow-2xl">
        {/* Modern Gradient Mobile Navy Header */}
        <header className="sticky top-0 z-20 overflow-hidden rounded-b-3xl bg-gradient-to-br from-[#081726] via-[#0F2942] to-[#15395b] px-4 py-4 text-white shadow-lg shadow-[#0F2942]/20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-amber-400/15 blur-2xl"
          />
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-amber-300">
                ปภ. ขอนแก่น · แอปเจ้าหน้าที่พื้นที่
              </div>
              <div className="mt-0.5 truncate text-base font-semibold leading-snug">
                {boundaryText}
              </div>
              <div className="truncate text-[11px] text-slate-300">
                {user.fullName} · {ROLE_LABELS[user.role]}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <div className="flex items-center gap-1.5">
                {canCreateInvite && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isLocal) {
                        setInvError("");
                        setShowInviteSheet(true);
                      } else {
                        setTab("team");
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
                  >
                    <IconUsers size={12} />
                    <span>เชิญ (QR)</span>
                  </button>
                )}
                <Link
                  to="/?desktop=1"
                  onClick={() => setPreferDesktop(true)}
                  className="hidden md:inline-flex items-center gap-1 rounded-lg bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                >
                  <IconMap size={12} />
                  <span>หน้าเว็บหลัก</span>
                </Link>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate("/login");
                }}
                className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
              >
                <IconLogOut size={12} />
                <span>สลับผู้ใช้</span>
              </button>
            </div>
          </div>
        </header>

        {toast && (
          <div className="sticky top-[88px] z-20 mx-4 mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-medium text-white shadow-lg">
            <IconCheck size={14} className="text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        <div className="flex-1 space-y-3.5 p-4">
          {/* TAB 1: ISSUES (Aligned with Overview + IssuesPage Verification & Nearest Resource Picker) */}
          {tab === "issues" && (
            <>
              {canWrite ? (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#0F2942] to-[#1b466e] px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#0F2942]/20 transition hover:brightness-110 active:scale-[0.99]"
                >
                  <IconPlus size={18} />
                  <span>แจ้งปัญหาภัยแล้งใหม่</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
                  โหมดผู้บริหาร (ดูข้อมูลภาพรวม — สลับเป็นเจ้าหน้าที่เพื่อแจ้งเหตุ)
                </div>
              )}

              {/* 5 Workflow Sub-tabs (matching desktop IssuesPage) */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    {
                      id: "pending_verify",
                      label: "รอโทรยืนยัน",
                      count: issueCounts.pending,
                      highlight: issueCounts.pending > 0,
                    },
                    {
                      id: "unassigned",
                      label: "รอจัดสรรทรัพยากร",
                      count: issueCounts.unassigned,
                      highlight: false,
                    },
                    {
                      id: "helping",
                      label: "กำลังช่วย",
                      count: issueCounts.helping,
                      highlight: false,
                    },
                    {
                      id: "resolved",
                      label: "แก้ไขแล้ว",
                      count: issueCounts.resolved,
                      highlight: false,
                    },
                    {
                      id: "all",
                      label: "ทั้งหมด",
                      count: issueCounts.all,
                      highlight: false,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setIssueSubTab(issueSubTab === t.id && t.id !== "all" ? "all" : t.id)
                    }
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition ${issueSubTab === t.id
                        ? "bg-[#0F2942] text-white"
                        : t.highlight
                          ? "bg-amber-50 text-amber-900 ring-1 ring-amber-300"
                          : "bg-white text-slate-600 ring-1 ring-slate-200"
                      }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`rounded-full px-1.5 text-[10px] font-bold ${issueSubTab === t.id
                          ? "bg-white/20 text-white"
                          : t.highlight
                            ? "bg-amber-500 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                    >
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              {visibleIssues.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center text-sm font-medium text-emerald-800">
                  ไม่มีรายการแจ้งเหตุในหมวดนี้
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleIssues.map((iss) => {
                    const isCritical = iss.water_days_remaining < 7;
                    const isUrgent =
                      !isCritical && iss.water_days_remaining <= 15;
                    const cardTone =
                      iss.status === "resolved"
                        ? "border-slate-200 bg-white"
                        : isCritical
                          ? "border-red-200 border-l-red-600 bg-red-50/40"
                          : isUrgent
                            ? "border-orange-200 border-l-orange-500 bg-orange-50/40"
                            : "border-yellow-200 border-l-yellow-500 bg-yellow-50/35";
                    const dayTone = isCritical
                      ? "bg-red-600 text-white"
                      : isUrgent
                        ? "bg-orange-600 text-white"
                        : "bg-yellow-400 text-yellow-950";
                    const vKey = iss.verification_status ?? "pending";
                    const vMeta = VERIFICATION_STATUS_META[vKey];

                    return (
                      <div
                        key={iss.id}
                        className={`space-y-3 rounded-2xl border border-l-4 p-3.5 shadow-xs ${cardTone}`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-xl shadow-xs ${dayTone}`}
                          >
                            <span className="text-xl font-bold leading-none tabular-nums">
                              {iss.water_days_remaining}
                            </span>
                            <span className="mt-0.5 text-[10px] font-medium">
                              วัน
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded-full border px-2 py-0.2 text-[10px] font-semibold ${vMeta.bg} ${vMeta.text}`}
                              >
                                {vMeta.label}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.2 text-[10px] font-medium ${ISSUE_STATUS_META[iss.status].bg} ${ISSUE_STATUS_META[iss.status].text}`}
                              >
                                {ISSUE_STATUS_META[iss.status].label}
                              </span>
                            </div>
                            <div className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
                              {iss.village_name
                                ? `${iss.village_name} · ${iss.subdistrict_name}`
                                : `${iss.subdistrict_name} อ.${iss.district_name}`}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {iss.title} · ส่งภายใน{" "}
                              <strong className="text-slate-700">
                                {formatRunOutDate(
                                  iss.updated_at,
                                  iss.water_days_remaining,
                                )}
                              </strong>
                            </div>
                          </div>
                        </div>

                        {/* Impact Numbers */}
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-white/80 px-3 py-2 text-xs">
                          <span className="text-sm font-bold tabular-nums text-slate-900">
                            {iss.affected_people.toLocaleString()}{" "}
                            <span className="text-[11px] font-normal text-slate-500">
                              คน
                            </span>
                          </span>
                          <span className="text-sm font-bold tabular-nums text-red-700">
                            เปราะบาง {iss.fragile_population}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            ({iss.affected_households} ครัวเรือน)
                          </span>
                        </div>

                        {iss.photo_data ? (
                          <img
                            src={iss.photo_data}
                            alt="ภาพถ่ายหน้างาน"
                            className="h-32 w-full rounded-xl border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-1.5 text-[11px] text-slate-400">
                            ยังไม่มีภาพถ่ายหน้างาน
                          </div>
                        )}

                        {iss.assigned_resources.length > 0 && (
                          <div className="space-y-1.5 rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-xs">
                            <div className="flex items-center gap-1.5 font-semibold text-sky-950">
                              <IconTruck size={13} className="text-sky-700" />
                              <span>
                                ทรัพยากรที่กำลังช่วยเหลือ (
                                {iss.assigned_resources.length})
                              </span>
                            </div>
                            {iss.assigned_resources.map((ar) => {
                              const stMeta = getIssueAssignedResourceBadge(ar);
                              return (
                                <div
                                  key={ar.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 truncate">
                                      {ar.name}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      สังกัด: {ar.owner_name}
                                    </div>
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${stMeta.bg} ${stMeta.text}`}
                                  >
                                    {stMeta.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {iss.reporter_phone && (
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs">
                            <span className="truncate text-slate-600">
                              ผู้แจ้ง: <strong className="text-slate-900">{iss.reporter_name}</strong>
                            </span>
                            <a
                              href={`tel:${iss.reporter_phone.replace(/[^0-9+]/g, "")}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1 text-[11px] font-medium text-white"
                            >
                              <IconPhone size={11} />
                              <span>{iss.reporter_phone}</span>
                            </a>
                          </div>
                        )}

                        {iss.can_manage && iss.status !== "resolved" && (
                          <div className="flex items-center justify-between rounded-xl bg-white/80 px-3 py-2 text-xs">
                            <span className="font-medium text-slate-700">
                              ปรับวันน้ำคงเหลือ
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() => handleAdjustWaterDays(iss, -1)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
                              >
                                −1
                              </button>
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() => handleAdjustWaterDays(iss, 1)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
                              >
                                +1
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Verify-First Banner & Context-aware Action Buttons */}
                        {iss.status !== "resolved" &&
                          (vKey === "pending" ? (
                            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                              <div className="text-xs font-bold text-amber-950">
                                ขั้นตอนที่ 1: ต้องโทรตรวจสอบยืนยันเหตุก่อนดำเนินการ
                              </div>
                              <div className="text-[11px] text-amber-800">
                                ยืนยันเหตุจริงก่อนจึงจะจัดส่งทรัพยากรหรือปิดงานได้
                              </div>
                              {iss.can_verify && (
                                <button
                                  type="button"
                                  onClick={() => openVerifyModal(iss)}
                                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white shadow-xs"
                                >
                                  <IconPhone size={13} />
                                  <span>โทรตรวจ / ยืนยันเหตุจริง</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPickerCategory("all");
                                    setPickerSearch("");
                                    setPickerIssue(iss);
                                  }}
                                  className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#0F2942] py-2.5 text-xs font-medium text-white"
                                >
                                  <IconTruck size={13} />
                                  <span>ส่งทรัพยากร</span>
                                </button>
                              )}
                              {iss.can_manage && (
                                <button
                                  type="button"
                                  disabled={busyId === iss.id}
                                  onClick={() => openResolveModal(iss)}
                                  className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white"
                                >
                                  <IconCheck size={14} />
                                  <span>ยืนยันแก้ไขแล้ว</span>
                                </button>
                              )}
                            </div>
                          ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* TAB 2: RESOURCES (Separated Equipment vs Water Sources + Local Ownership Tabs) */}
          {tab === "resources" && (
            <div className="space-y-3">
              {canWrite && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={openAddResourceModal}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#0F2942] px-3 py-2.5 text-xs font-semibold text-white shadow-xs"
                  >
                    <IconPlus size={14} />
                    <span>
                      {resSection === "water_source"
                        ? "เพิ่มแหล่งน้ำ"
                        : "เพิ่มทรัพยากร"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportExcel(true)}
                    className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900 shadow-xs"
                  >
                    <IconClipboard size={14} />
                    <span>นำเข้า Excel</span>
                  </button>
                </div>
              )}

              {/* Equipment vs Water Source Toggle */}
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
                <button
                  type="button"
                  onClick={() => setResSection("equipment")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${resSection === "equipment"
                      ? "bg-[#0F2942] text-white"
                      : "text-slate-600"
                    }`}
                >
                  <IconTruck size={14} />
                  <span>อุปกรณ์ ({allEquipment.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setResSection("water_source")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${resSection === "water_source"
                      ? "bg-sky-700 text-white"
                      : "text-slate-600"
                    }`}
                >
                  <IconDroplet size={14} />
                  <span>แหล่งน้ำ ({allWaterSources.length})</span>
                </button>
              </div>

              {/* Search */}
              <div className="relative">
                <IconSearch
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={resSearch}
                  onChange={(e) => setResSearch(e.target.value)}
                  placeholder={
                    resSection === "water_source"
                      ? "ค้นหาชื่อแหล่งน้ำ..."
                      : "ค้นหาเครื่องสูบน้ำ, รถน้ำ, หน่วยงาน..."
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs"
                />
              </div>

              {resSection === "equipment" ? (
                <>
                  {/* Ownership / Status Quick Tabs */}
                  <div className="flex flex-wrap gap-1.5">
                    {isLocal
                      ? (
                        [
                          {
                            id: "all",
                            label: "ทั้งหมดในเขต",
                            count: relationCounts.all,
                          },
                          {
                            id: "own",
                            label: "ของสังกัดฉัน",
                            count: relationCounts.own,
                          },
                          {
                            id: "borrowed_in",
                            label: "ยืมเข้ามาช่วย",
                            count: relationCounts.borrowedIn,
                          },
                          {
                            id: "lent_out",
                            label: "ให้ยืมออก",
                            count: relationCounts.lentOut,
                          },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setRelationFilter(t.id)}
                          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium ${relationFilter === t.id
                              ? "bg-[#0F2942] text-white"
                              : "bg-white text-slate-700 ring-1 ring-slate-200"
                            }`}
                        >
                          <span>{t.label}</span>
                          <span className="font-bold">({t.count})</span>
                        </button>
                      ))
                      : (
                        [
                          {
                            id: "all",
                            label: "ทั้งหมด",
                            count: statusCounts.all,
                          },
                          {
                            id: "available",
                            label: "พร้อมใช้",
                            count: statusCounts.available,
                          },
                          {
                            id: "in_use",
                            label: "กำลังใช้",
                            count: statusCounts.in_use,
                          },
                          {
                            id: "borrowed",
                            label: "ถูกยืม",
                            count: statusCounts.borrowed,
                          },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setStatusQuickFilter(t.id)}
                          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium ${statusQuickFilter === t.id
                              ? "bg-[#0F2942] text-white"
                              : "bg-white text-slate-700 ring-1 ring-slate-200"
                            }`}
                        >
                          <span>{t.label}</span>
                          <span className="font-bold">({t.count})</span>
                        </button>
                      ))}
                  </div>

                  {/* Compact Equipment List */}
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                    {visibleEquipment.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        ไม่พบอุปกรณ์ในหมวดนี้
                      </div>
                    ) : (
                      visibleEquipment.map((r) => {
                        const meta = RESOURCE_STATUS_META[r.status];
                        const rel = getRelation(r);
                        return (
                          <div key={r.id} className="space-y-2.5 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-600">
                                    {CATEGORY_LABELS[r.category]}
                                  </span>
                                  {rel === "own_home" && (
                                    <span className="rounded bg-sky-50 px-1.5 py-0.2 text-[10px] font-semibold text-sky-900">
                                      ของสังกัดฉัน
                                    </span>
                                  )}
                                  {rel === "borrowed_in" && (
                                    <span className="rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-900">
                                      ยืมเข้ามาช่วยในเขต
                                    </span>
                                  )}
                                  {rel === "lent_out" && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-900">
                                      ให้พื้นที่อื่นยืมออก
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 text-sm font-semibold text-slate-900">
                                  {r.name}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  เจ้าของ: {r.owner_name} ·{" "}
                                  {r.current_location_label}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.bg} ${meta.text}`}
                              >
                                {meta.label}
                              </span>
                            </div>

                            {(r.borrowed_issue_title || r.is_borrowed) && (
                              <div
                                className={`space-y-0.5 rounded-xl border px-2.5 py-2 text-[11px] ${
                                  r.is_borrowed
                                    ? "border-amber-200 bg-amber-50/80 text-amber-950"
                                    : "border-sky-200 bg-sky-50/80 text-sky-950"
                                }`}
                              >
                                {r.borrowed_issue_title && (
                                  <div className="flex items-start gap-1 font-semibold text-slate-900">
                                    <IconMapPin
                                      size={12}
                                      className={`mt-0.5 shrink-0 ${
                                        r.is_borrowed
                                          ? "text-amber-700"
                                          : "text-sky-700"
                                      }`}
                                    />
                                    <span>
                                      กำลังช่วย: {r.borrowed_issue_title}
                                    </span>
                                  </div>
                                )}
                                {r.is_borrowed && r.borrowed_by_org && (
                                  <div className="text-amber-900">
                                    ถูกยืมโดย: {r.borrowed_by_org}
                                    {r.expected_return_at
                                      ? ` · คืน ${new Date(r.expected_return_at).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`
                                      : ""}
                                  </div>
                                )}
                              </div>
                            )}

                            {r.can_manage && (
                              <div className="space-y-2">
                                {!r.is_borrowed && (
                                  <div className="grid grid-cols-3 gap-1.5">
                                    {(
                                      [
                                        { st: "available", label: "พร้อมใช้" },
                                        { st: "in_use", label: "กำลังใช้" },
                                        { st: "maintenance", label: "ซ่อมบำรุง" },
                                      ] as const
                                    ).map((b) => (
                                      <button
                                        key={b.st}
                                        type="button"
                                        disabled={busyId === r.id}
                                        onClick={() =>
                                          handleResourceStatus(r, b.st)
                                        }
                                        className={`rounded-lg py-1.5 text-[11px] font-medium ${r.status === b.st
                                            ? "bg-[#0F2942] text-white"
                                            : "bg-slate-100 text-slate-600"
                                          }`}
                                      >
                                        {b.label}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {r.is_borrowed ? (
                                  <button
                                    type="button"
                                    disabled={busyId === r.id}
                                    onClick={() => handleReturn(r)}
                                    className="flex w-full items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-xs font-medium text-white"
                                  >
                                    <IconCheck size={14} />
                                    <span>ส่งคืนต้นสังกัดแล้ว</span>
                                  </button>
                                ) : r.status === "in_use" &&
                                  r.borrowed_issue_id ? (
                                  <button
                                    type="button"
                                    disabled={busyId === r.id}
                                    onClick={() => handleReturn(r)}
                                    className="flex w-full items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-xs font-medium text-white"
                                  >
                                    <IconCheck size={14} />
                                    <span>เสร็จภารกิจ / กลับพร้อมใช้</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBorrowModal({ resource: r })
                                    }
                                    className="flex w-full items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 py-2 text-xs font-medium text-amber-900"
                                  >
                                    <IconSwap size={13} />
                                    <span>ส่งช่วยพื้นที่ / ให้ยืม</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                /* Dedicated Water Sources List */
                <div className="space-y-3">
                  {visibleWaterSources.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                      ไม่พบแหล่งน้ำในเขตพื้นที่นี้
                    </div>
                  ) : (
                    visibleWaterSources.map((r) => (
                      <div
                        key={r.id}
                        className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs"
                      >
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {r.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {r.owner_name} · {r.current_location_label}
                          </div>
                        </div>
                        <WaterLevelBox
                          resource={r}
                          onUpdated={() => {
                            load();
                            flash(`อัปเดตปริมาณน้ำ "${r.name}" แล้ว`);
                          }}
                          compact
                        />
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TRACK (Map + History List) */}
          {tab === "track" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  ติดตามสถานการณ์ ({issues.length})
                </h2>
                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setTrackView("list")}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${trackView === "list"
                        ? "bg-[#0F2942] text-white"
                        : "text-slate-600"
                      }`}
                  >
                    รายการ
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrackView("map")}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${trackView === "map"
                        ? "bg-[#0F2942] text-white"
                        : "text-slate-600"
                      }`}
                  >
                    แผนที่
                  </button>
                </div>
              </div>

              {trackView === "map" ? (
                <DroughtMap
                  issues={issues.filter((i) => i.status !== "resolved")}
                  resources={resources}
                  showIssues
                  showResources
                  heightClass="h-[400px]"
                />
              ) : (
                (() => {
                  const activeSorted = [...issues]
                    .filter(
                      (i) =>
                        i.status !== "resolved" &&
                        i.verification_status !== "rejected",
                    )
                    .sort(
                      (a, b) =>
                        a.water_days_remaining - b.water_days_remaining,
                    );
                  const needHelp = activeSorted.filter(
                    (i) => i.assigned_resources.length === 0,
                  );
                  const helping = activeSorted.filter(
                    (i) => i.assigned_resources.length > 0,
                  );
                  const resolvedList = issues.filter(
                    (i) => i.status === "resolved",
                  );

                  const renderTrackCard = (iss: DroughtIssue) => {
                    const isResolved = iss.status === "resolved";
                    const isCritical = iss.water_days_remaining < 7;
                    const isUrgent =
                      !isCritical && iss.water_days_remaining <= 15;
                    const vKey = iss.verification_status ?? "pending";
                    const isPending = vKey === "pending" && !isResolved;
                    const hasRes = iss.assigned_resources.length > 0;

                    const cardTone = isResolved
                      ? "border-slate-200 border-l-emerald-500 bg-white opacity-80"
                      : isCritical
                        ? "border-red-200/90 border-l-red-600 bg-red-50/35"
                        : isUrgent
                          ? "border-orange-200/90 border-l-orange-500 bg-orange-50/35"
                          : "border-yellow-200/90 border-l-yellow-500 bg-yellow-50/30";
                    const dayTone = isResolved
                      ? "bg-emerald-600 text-white"
                      : isCritical
                        ? "bg-red-600 text-white"
                        : isUrgent
                          ? "bg-orange-600 text-white"
                          : "bg-yellow-400 text-yellow-950";

                    const badge = isResolved
                      ? {
                          label: "แก้ไขแล้ว",
                          cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
                        }
                      : isPending
                        ? {
                            label: "รอตรวจ",
                            cls: "border-amber-300 bg-amber-50 text-amber-800",
                          }
                        : hasRes
                          ? {
                              label: "กำลังช่วย",
                              cls: "border-amber-200 bg-amber-50 text-amber-900",
                            }
                          : {
                              label: "ยืนยันแล้ว",
                              cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
                            };

                    return (
                      <button
                        key={iss.id}
                        type="button"
                        onClick={() => {
                          setTab("issues");
                          setIssueSubTab(
                            isResolved
                              ? "resolved"
                              : isPending
                                ? "pending_verify"
                                : hasRes
                                  ? "helping"
                                  : "unassigned",
                          );
                        }}
                        className={`flex w-full items-start gap-3 rounded-2xl border border-l-4 p-3 text-left shadow-xs transition active:scale-[0.99] ${cardTone}`}
                      >
                        {/* Left Days-Remaining Urgency Tile */}
                        <div
                          className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl shadow-xs ${dayTone}`}
                        >
                          <span className="text-lg font-bold leading-none tabular-nums">
                            {isResolved ? "✓" : iss.water_days_remaining}
                          </span>
                          <span className="mt-0.5 text-[10px] font-medium">
                            {isResolved ? "เสร็จ" : "วัน"}
                          </span>
                        </div>

                        {/* Right Scannable Summary */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="truncate text-xs font-bold text-slate-900">
                              {iss.village_name
                                ? `${iss.village_name} · ${iss.subdistrict_name}`
                                : `${iss.subdistrict_name} อ.${iss.district_name}`}
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.2 text-[10px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px]">
                            <span className="font-bold tabular-nums text-slate-900">
                              {iss.affected_people.toLocaleString()}{" "}
                              <span className="font-normal text-slate-500">
                                คน
                              </span>
                            </span>
                            <span className="font-bold tabular-nums text-red-700">
                              เปราะบาง {iss.fragile_population}
                            </span>
                            <span className="text-slate-500">
                              ({iss.affected_households} คร. · ส่งภายใน{" "}
                              {formatRunOutDate(
                                iss.updated_at,
                                iss.water_days_remaining,
                              )}
                              )
                            </span>
                          </div>

                          {hasRes && (
                            <div className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-900">
                              <IconTruck size={11} className="text-sky-700" />
                              <span>
                                ส่งช่วยแล้ว {iss.assigned_resources.length} รายการ
                              </span>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  };

                  return (
                    <div className="space-y-4">
                      {needHelp.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-xs font-bold text-red-800">
                              รอจัดสรรทรัพยากร / รอตรวจ ({needHelp.length})
                            </span>
                            <span className="text-[10px] text-slate-400">
                              เรียงจากน้ำเหลือน้อยสุด
                            </span>
                          </div>
                          <div className="space-y-2">
                            {needHelp.map(renderTrackCard)}
                          </div>
                        </div>
                      )}

                      {helping.length > 0 && (
                        <div className="space-y-2">
                          <div className="px-1 text-xs font-bold text-sky-900">
                            กำลังช่วยเหลือ / ติดตาม ({helping.length})
                          </div>
                          <div className="space-y-2">
                            {helping.map(renderTrackCard)}
                          </div>
                        </div>
                      )}

                      {resolvedList.length > 0 && (
                        <div className="space-y-2">
                          <div className="px-1 text-xs font-bold text-emerald-800">
                            แก้ไขเรียบร้อยแล้ว ({resolvedList.length})
                          </div>
                          <div className="space-y-2">
                            {resolvedList.map(renderTrackCard)}
                          </div>
                        </div>
                      )}

                      {issues.length === 0 && (
                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center text-xs font-medium text-emerald-800">
                          ไม่มีจุดแจ้งเหตุภัยแล้งในขณะนี้
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          )}
          {/* TAB 4: TEAM (Approvals, Scoped Invite QR, Roster, Contacts, Manual) */}
          {tab === "team" && <MobileTeamTab onFlash={flash} />}
        </div>

        {/* Frosted Floating Bottom Tab Bar (4 tabs — full platform parity on mobile) */}
        <nav className="fixed bottom-0 left-1/2 z-30 grid w-full max-w-md -translate-x-1/2 grid-cols-4 border-t border-slate-200/80 bg-white/92 px-2 py-1.5 backdrop-blur-md shadow-[0_-6px_24px_rgba(15,41,66,0.08)]">
          {[
            {
              id: "issues",
              Icon: IconAlert,
              label: "แจ้งเหตุ",
              badge: issueCounts.pending,
            },
            { id: "resources", Icon: IconTruck, label: "ทรัพยากร", badge: 0 },
            { id: "track", Icon: IconMap, label: "แผนที่", badge: 0 },
            { id: "team", Icon: IconUsers, label: "ทีมงาน", badge: 0 },
          ].map(({ id, Icon, label, badge }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as MobileTab)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-2xl py-2 text-[11px] font-medium transition ${tab === id
                  ? "bg-[#0F2942] text-white font-semibold shadow-sm"
                  : "text-slate-500 hover:bg-slate-100/70"
                }`}
            >
              <Icon size={18} />
              <span>{label}</span>
              {badge > 0 && (
                <span className="absolute top-1 right-3 rounded-full bg-amber-500 px-1.5 text-[9px] font-bold text-white ring-2 ring-white">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Mobile Phone Verification Modal */}
        {verifyTarget && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 sm:items-center">
            <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    โทรตรวจสอบและยืนยันเหตุ
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {verifyTarget.village_name
                      ? `${verifyTarget.village_name} · `
                      : ""}
                    {verifyTarget.subdistrict_name} อ.
                    {verifyTarget.district_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200"
                >
                  <IconX size={15} />
                </button>
              </div>
              <div className="space-y-3 p-4">
                {verifyTarget.reporter_phone && (
                  <a
                    href={`tel:${verifyTarget.reporter_phone.replace(/[^0-9+]/g, "")}`}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F2942] py-2.5 text-xs font-semibold text-white"
                  >
                    <IconPhone size={14} />
                    <span>
                      โทรหาผู้แจ้ง ({verifyTarget.reporter_name} ·{" "}
                      {verifyTarget.reporter_phone})
                    </span>
                  </a>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500">
                      น้ำเหลือ (วัน)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyDays}
                      onChange={(e) => setVerifyDays(Number(e.target.value))}
                      className="mt-0.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500">
                      ครัวเรือน
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyHouseholds}
                      onChange={(e) =>
                        setVerifyHouseholds(Number(e.target.value))
                      }
                      className="mt-0.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500">
                      ประชาชน (คน)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyPeople}
                      onChange={(e) => setVerifyPeople(Number(e.target.value))}
                      className="mt-0.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-red-600">
                      เปราะบาง (คน)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyFragile}
                      onChange={(e) => setVerifyFragile(Number(e.target.value))}
                      className="mt-0.5 w-full rounded-xl border border-red-300 px-3 py-2 text-sm font-semibold text-red-700"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="บันทึกผลการโทรตรวจสอบ..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={() => submitVerify("rejected")}
                    className="rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-red-700"
                  >
                    แจ้งซ้ำ / ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={() => submitVerify("verified")}
                    className="rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white"
                  >
                    ยืนยันเหตุจริง
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Nearest-Resource Picker Modal */}
        {pickerIssue && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 sm:items-center">
            <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    เลือกทรัพยากรใกล้จุดเกิดเหตุ
                  </h3>
                  <p className="flex items-center gap-1 text-[11px] text-slate-500">
                    <IconMapPin size={11} />
                    <span>
                      {pickerIssue.village_name || pickerIssue.subdistrict_name}{" "}
                      อ.{pickerIssue.district_name}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerIssue(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200"
                >
                  <IconX size={15} />
                </button>
              </div>
              <div className="space-y-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: "all", label: "ทั้งหมด" },
                      { id: "vehicle", label: "รถน้ำ" },
                      { id: "pump", label: "เครื่องสูบ" },
                      { id: "machine", label: "เครื่องจักร" },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPickerCategory(c.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${pickerCategory === c.id
                          ? "bg-[#0F2942] text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200"
                        }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="ค้นหาอุปกรณ์ / หน่วยงาน..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-4 py-1">
                {pickerResources.map(({ resource, distanceKm }) => (
                  <div
                    key={resource.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700">
                          ~{distanceKm} กม.
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {resource.name}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-500">
                        {resource.owner_name}
                        {resource.owner_contact_name
                          ? ` · ${resource.owner_contact_name}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {resource.owner_contact_phone && (
                        <a
                          href={`tel:${resource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                          title={`โทร ${resource.owner_contact_name || resource.owner_name} (${resource.owner_contact_phone})`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-[#0F2942]"
                        >
                          <IconPhone size={11} />
                          <span>โทร</span>
                        </a>
                      )}
                      {(resource.can_manage ||
                        (canWrite && pickerIssue.can_manage)) && (
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = pickerIssue.id;
                            setPickerIssue(null);
                            setBorrowModal({ resource, issueId: targetId });
                          }}
                          className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {resource.can_manage ? "ส่งช่วย" : "บันทึกยืม"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {showCreate && (
          <CreateIssueWizard
            compact
            onClose={() => setShowCreate(false)}
            onCreated={() => {
              load();
              flash("ส่งแจ้งปัญหาภัยแล้งขึ้นแผนที่เรียบร้อยแล้ว");
            }}
          />
        )}

        {resolveTarget && (
          <ResolveIssueModal
            issue={resolveTarget}
            onClose={() => setResolveTarget(null)}
            onResolved={(releasedCount) => {
              load();
              flash(
                releasedCount > 0
                  ? `ปิดงานและคืนทรัพยากร ${releasedCount} รายการกลับพร้อมใช้แล้ว`
                  : "ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว",
              );
            }}
          />
        )}

        {borrowModal && (
          <BorrowResourceModal
            resource={borrowModal.resource}
            issues={issues}
            preselectedIssueId={borrowModal.issueId ?? null}
            onClose={() => setBorrowModal(null)}
            onSuccess={() => {
              load();
              flash("บันทึกการส่งทรัพยากรเรียบร้อยแล้ว");
            }}
          />
        )}

        {showInviteSheet && isLocal && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 sm:items-center sm:p-3">
            <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <div className="text-[11px] font-medium text-emerald-700">
                    เชิญทีมงานเข้าเขต (อนุมัติอัตโนมัติ)
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    สร้างลิงก์เชิญ & QR Code
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInviteSheet(false)}
                  aria-label="ปิดหน้าต่าง"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
                >
                  <IconX size={16} />
                </button>
              </div>
              <form onSubmit={handleQuickCreateInvite} className="mt-3.5 space-y-3.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                  <div className="font-bold text-slate-900">
                    บทบาท: {ROLE_LABELS[user.role]}
                  </div>
                  <div className="mt-0.5 text-slate-600">
                    พื้นที่: {boundaryText}
                  </div>
                </div>
                {invError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {invError}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      จำกัดจำนวน (คน)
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
                      หมดอายุใน (วัน)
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
                <button
                  type="submit"
                  disabled={invBusy}
                  className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  {invBusy ? "กำลังสร้าง..." : "สร้างลิงก์และแสดง QR Code"}
                </button>
              </form>
            </div>
          </div>
        )}

        {showAddResource && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 sm:items-center sm:p-3">
            <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-bold text-slate-900">
                  {newResCategory === "water_source"
                    ? "เพิ่มแหล่งน้ำใหม่"
                    : "เพิ่มทรัพยากรใหม่"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddResource(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200"
                >
                  <IconX size={16} />
                </button>
              </div>
              <form onSubmit={handleAddResource} className="mt-3.5 space-y-3 text-xs">
                {addResError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                    {addResError}
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    หมวดหมู่ *
                  </label>
                  <select
                    value={newResCategory}
                    onChange={(e) => {
                      const c = e.target.value as ResourceCategory;
                      setNewResCategory(c);
                      setNewResKind(
                        c === "water_source"
                          ? "สระเก็บน้ำ"
                          : c === "vehicle"
                            ? "รถบรรทุกน้ำ"
                            : c === "pump"
                              ? "เครื่องสูบน้ำ"
                              : c === "machine"
                                ? "เครื่องจักรกล"
                                : "อุปกรณ์อื่นๆ",
                      );
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="vehicle">ยานพาหนะ/รถน้ำ</option>
                    <option value="pump">เครื่องสูบน้ำ</option>
                    <option value="machine">เครื่องจักรกล</option>
                    <option value="water_source">แหล่งน้ำดิบ</option>
                    <option value="other">อุปกรณ์อื่นๆ</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    ชื่อทรัพยากร / แหล่งน้ำ *
                  </label>
                  <input
                    type="text"
                    required
                    value={newResName}
                    onChange={(e) => setNewResName(e.target.value)}
                    placeholder="เช่น รถบรรทุกน้ำ อบต.ดงเค็ง #01"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      ชนิด/รุ่นย่อย
                    </label>
                    <input
                      type="text"
                      value={newResKind}
                      onChange={(e) => setNewResKind(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      ขนาด/สเปค
                    </label>
                    <input
                      type="text"
                      value={newResSpec}
                      onChange={(e) => setNewResSpec(e.target.value)}
                      placeholder="เช่น 12,000 ลิตร"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                {newResCategory === "water_source" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">
                        ความจุเต็ม (ลบ.ม.)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newResCapM3}
                        onChange={(e) => setNewResCapM3(e.target.value)}
                        placeholder="50000"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">
                        ระดับน้ำคงเหลือ (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={newResPct}
                        onChange={(e) => setNewResPct(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    เบอร์โทรผู้ดูแล
                  </label>
                  <input
                    type="tel"
                    value={newResPhone}
                    onChange={(e) => setNewResPhone(e.target.value)}
                    placeholder="089-123-4567"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    ปักหมุดพิกัด (ไม่บังคับ)
                  </label>
                  <LocationPickerMap
                    latitude={newResLat}
                    longitude={newResLng}
                    onChange={(lat, lng) => {
                      setNewResLat(lat);
                      setNewResLng(lng);
                    }}
                    heightClass="h-36"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addResBusy}
                  className="w-full rounded-xl bg-[#0F2942] py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  {addResBusy ? "กำลังบันทึก..." : "บันทึกข้อมูล"}
                </button>
              </form>
            </div>
          </div>
        )}

        {showImportExcel && (
          <ImportResourcesModal
            onClose={() => setShowImportExcel(false)}
            onImported={() => {
              load();
              flash("นำเข้าข้อมูลทรัพยากรจาก Excel เรียบร้อยแล้ว");
            }}
          />
        )}

        {qrInvite && (
          <InviteQrModal
            invite={qrInvite.invite}
            areaLabel={qrInvite.areaLabel}
            onClose={() => setQrInvite(null)}
          />
        )}
      </div>
    </div>
  );
}
