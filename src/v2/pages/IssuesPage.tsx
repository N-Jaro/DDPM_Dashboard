import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import { DroughtMap } from "../components/DroughtMap";
import { ResolveIssueModal } from "../components/ResolveIssueModal";
import {
  IconCheck,
  IconClipboard,
  IconList,
  IconMap,
  IconMapPin,
  IconPhone,
  IconPlus,
  IconSearch,
  IconTruck,
  IconX,
} from "../components/Icons";
import {
  CATEGORY_LABELS,
  getIssueAssignedResourceBadge,
  ISSUE_STATUS_META,
  VERIFICATION_STATUS_META,
  type DistrictItem,
  type DroughtIssue,
  type ResourceCategory,
  type ResourceRecord,
} from "../types";
import { formatRunOutDate, haversineKm, isStaleIssue } from "../utils/geo";

type TabKey = "pending_verify" | "unassigned" | "monitoring" | "resolved" | "all";
type SortField =
  | "water_days_remaining"
  | "district_name"
  | "affected_people"
  | "fragile_population"
  | "verification_status"
  | "status"
  | "created_at";
type SortDir = "asc" | "desc";

export function IssuesPage() {
  const { user, canWrite } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [viewMode, setViewMode] = useState<"table" | "map">("table");
  const [selectedMapIssue, setSelectedMapIssue] = useState<DroughtIssue | null>(
    null,
  );
  const [showIssuesOnMap, setShowIssuesOnMap] = useState(true);
  const [showResourcesOnMap, setShowResourcesOnMap] = useState(false);

  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [searchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const initialTab: TabKey =
    rawTab === "pending_verify"
      ? "pending_verify"
      : rawTab === "monitoring"
        ? "monitoring"
        : rawTab === "resolved"
          ? "resolved"
          : rawTab === "all"
            ? "all"
            : "unassigned";
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [search, setSearch] = useState("");
  const [districtFilter, setDistrictFilter] = useState("all");
  const [urgencyFilter, setUrgencyFilter] = useState<
    "all" | "critical" | "urgent" | "watch"
  >("all");
  const [sortField, setSortField] = useState<SortField>("water_days_remaining");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  // Verification modal state
  const [verifyTarget, setVerifyTarget] = useState<DroughtIssue | null>(null);
  const [verifyDays, setVerifyDays] = useState(0);
  const [verifyHouseholds, setVerifyHouseholds] = useState(0);
  const [verifyPeople, setVerifyPeople] = useState(0);
  const [verifyFragile, setVerifyFragile] = useState(0);
  const [verifyNote, setVerifyNote] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Smart Nearest-Resource Picker modal state
  const [pickerIssue, setPickerIssue] = useState<DroughtIssue | null>(null);
  const [pickerCategory, setPickerCategory] = useState<
    "all" | ResourceCategory
  >("all");
  const [pickerSearch, setPickerSearch] = useState("");
  const [borrowModal, setBorrowModal] = useState<{
    resource: ResourceRecord;
    issueId: number;
  } | null>(null);
  const [resolveTarget, setResolveTarget] = useState<DroughtIssue | null>(null);
  const [detailIssue, setDetailIssue] = useState<DroughtIssue | null>(null);
  const [detailUpdates, setDetailUpdates] = useState<
    Array<{
      id: number;
      status: string;
      note: string;
      actor_name: string | null;
      created_at: string;
    }>
  >([]);

  const [toast, setToast] = useState("");
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const load = useCallback(async () => {
    const [issRes, resRes, distRes] = await Promise.all([
      api.getIssues({ status: "all", scope }),
      api.getResources({ scope: "all" }),
      api.getDistricts(),
    ]);
    setIssues(issRes.issues);
    setResources(resRes.resources);
    setDistricts(distRes.districts);
    setSelectedMapIssue((prev) =>
      prev ? issRes.issues.find((i) => i.id === prev.id) || null : null,
    );
    setDetailIssue((prev) =>
      prev ? issRes.issues.find((i) => i.id === prev.id) || null : null,
    );
  }, [scope]);

  useEffect(() => {
    if (!detailIssue) {
      setDetailUpdates([]);
      return;
    }
    api
      .getIssueUpdates(detailIssue.id)
      .then((res) => setDetailUpdates(res.updates || []))
      .catch(() => setDetailUpdates([]));
  }, [detailIssue?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const pending = issues.filter(
      (i) =>
        (i.verification_status ?? "pending") === "pending" &&
        i.status !== "resolved",
    ).length;
    const unassigned = issues.filter(
      (i) =>
        i.status !== "resolved" &&
        (i.verification_status ?? "pending") === "verified" &&
        i.assigned_resources.length === 0,
    ).length;
    const monitoring = issues.filter(
      (i) =>
        i.status !== "resolved" &&
        i.verification_status !== "rejected" &&
        i.assigned_resources.length > 0,
    ).length;
    const resolved = issues.filter((i) => i.status === "resolved").length;
    return { pending, unassigned, monitoring, resolved, all: issues.length };
  }, [issues]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = issues.filter((i) => {
      const vStatus = i.verification_status ?? "pending";
      if (tab === "pending_verify") {
        if (vStatus !== "pending" || i.status === "resolved") return false;
      } else if (tab === "unassigned") {
        if (
          i.status === "resolved" ||
          vStatus !== "verified" ||
          i.assigned_resources.length > 0
        )
          return false;
      } else if (tab === "monitoring") {
        if (
          i.status === "resolved" ||
          vStatus === "rejected" ||
          i.assigned_resources.length === 0
        )
          return false;
      } else if (tab === "resolved") {
        if (i.status !== "resolved") return false;
      }

      if (districtFilter !== "all" && i.district_code !== districtFilter) {
        return false;
      }
      if (urgencyFilter === "critical" && i.water_days_remaining >= 7) {
        return false;
      }
      if (
        urgencyFilter === "urgent" &&
        (i.water_days_remaining < 7 || i.water_days_remaining > 15)
      ) {
        return false;
      }
      if (urgencyFilter === "watch" && i.water_days_remaining <= 15) {
        return false;
      }
      if (q) {
        const hay = [
          i.title,
          i.village_name,
          i.subdistrict_name,
          i.district_name,
          i.reporter_name,
          i.reporter_phone,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    const verifyOrder: Record<string, number> = {
      pending: 0,
      verified: 1,
      rejected: 2,
    };
    const statusOrder: Record<string, number> = {
      open: 0,
      in_progress: 1,
      resolved: 2,
    };

    return [...list].sort((a, b) => {
      switch (sortField) {
        case "water_days_remaining": {
          if (tab === "all") {
            const rank = (x: DroughtIssue) =>
              x.status === "resolved"
                ? 2
                : x.assigned_resources.length === 0
                  ? 0
                  : 1;
            const rDiff = rank(a) - rank(b);
            if (rDiff !== 0) return rDiff;
          }
          return (a.water_days_remaining - b.water_days_remaining) * mult;
        }
        case "district_name":
          return (
            `${a.district_name}${a.subdistrict_name}${a.village_name}`.localeCompare(
              `${b.district_name}${b.subdistrict_name}${b.village_name}`,
              "th",
            ) * mult
          );
        case "affected_people":
          return (a.affected_people - b.affected_people) * mult;
        case "fragile_population":
          return (a.fragile_population - b.fragile_population) * mult;
        case "verification_status":
          return (
            ((verifyOrder[a.verification_status ?? "pending"] ?? 0) -
              (verifyOrder[b.verification_status ?? "pending"] ?? 0)) *
            mult
          );
        case "status":
          return (
            ((statusOrder[a.status] ?? 0) - (statusOrder[b.status] ?? 0)) * mult
          );
        case "created_at":
          return (
            (new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime()) *
            mult
          );
        default:
          return 0;
      }
    });
  }, [issues, tab, districtFilter, urgencyFilter, search, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(
        field === "affected_people" ||
          field === "fragile_population" ||
          field === "created_at"
          ? "desc"
          : "asc",
      );
    }
  };

  const openVerifyModal = (issue: DroughtIssue) => {
    setVerifyTarget(issue);
    setVerifyDays(issue.water_days_remaining);
    setVerifyHouseholds(issue.affected_households);
    setVerifyPeople(issue.affected_people);
    setVerifyFragile(issue.fragile_population);
    setVerifyNote(issue.verification_note || "");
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

  const openResolveModal = (issue: DroughtIssue) => {
    setResolveTarget(issue);
  };

  const handleExportCsv = () => {
    const headers = [
      "ID",
      "น้ำคงเหลือ(วัน)",
      "หัวข้อ",
      "หมู่บ้าน",
      "ตำบล",
      "อำเภอ",
      "ครัวเรือน",
      "ประชาชน(คน)",
      "กลุ่มเปราะบาง(คน)",
      "การยืนยัน",
      "สถานะ",
      "ผู้แจ้งเหตุ",
      "เบอร์โทรผู้แจ้ง",
      "วันที่แจ้ง",
    ];
    const escape = (v: unknown) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filteredAndSorted.map((i) =>
      [
        i.id,
        i.water_days_remaining,
        i.title,
        i.village_name,
        i.subdistrict_name,
        i.district_name,
        i.affected_households,
        i.affected_people,
        i.fragile_population,
        VERIFICATION_STATUS_META[i.verification_status ?? "pending"].label,
        ISSUE_STATUS_META[i.status].label,
        i.reporter_name,
        i.reporter_phone,
        new Date(i.created_at).toLocaleString("th-TH"),
      ]
        .map(escape)
        .join(","),
    );
    const csv = "\uFEFF" + [headers.map(escape).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ddpm-drought-issues-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flash(`ส่งออกไฟล์ CSV (${filteredAndSorted.length} รายการ) แล้ว`);
  };

  const pickerResources = useMemo(() => {
    if (!pickerIssue) return [];
    const q = pickerSearch.trim().toLowerCase();
    return resources
      .filter((r) => r.status === "available" && r.category !== "water_source")
      .filter((r) => pickerCategory === "all" || r.category === pickerCategory)
      .filter((r) => {
        if (!q) return true;
        return [r.name, r.kind, r.owner_name, r.current_location_label]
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
  }, [pickerIssue, resources, pickerCategory, pickerSearch]);

  const sortArrow = (field: SortField) =>
    sortField === field ? (sortDir === "asc" ? " ▲" : " ▼") : " ↕";

  return (
    <div
      className={
        viewMode === "map"
          ? "flex flex-col gap-4 lg:h-[calc(100vh-48px)] lg:min-h-[640px]"
          : "space-y-4"
      }
    >
      {toast && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-3 text-sm font-medium text-white shadow-xl">
          <IconCheck size={16} className="text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            ตารางรับเรื่องและตรวจสอบจุดภัยแล้ง
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            รับแจ้งเหตุจากพื้นที่ · โทรตรวจสอบยืนยันกับผู้แจ้ง · ค้นหาและส่งทรัพยากรที่ใกล้ที่สุด
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200/80">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${viewMode === "table"
                  ? "bg-white font-semibold text-[#0F2942] shadow-xs"
                  : "font-medium text-slate-500 hover:text-slate-800"
                }`}
            >
              <IconList size={14} />
              <span>ตาราง</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${viewMode === "map"
                  ? "bg-white font-semibold text-[#0F2942] shadow-xs"
                  : "font-medium text-slate-500 hover:text-slate-800"
                }`}
            >
              <IconMap size={14} />
              <span>แผนที่</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <IconClipboard size={14} className="text-slate-500" />
            <span>ส่งออก CSV ({filteredAndSorted.length})</span>
          </button>

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#173a5c]"
            >
              <IconPlus size={15} />
              <span>แจ้งปัญหาภัยแล้งใหม่</span>
            </button>
          )}
        </div>
      </div>

      {/* Demo Review Note */}
      <div className="shrink-0 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-950">
        <span className="mr-1.5 inline-block rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
          DEMO NOTE
        </span>
        <strong>ยืนยันขั้นตอนกับเจ้าหน้าที่ ปภ.:</strong> รับแจ้งเหตุ →
        โทรตรวจสอบผู้แจ้ง (แก้ไขตัวเลขหน้างานได้) → ยืนยันเหตุจริง →
        กดส่งทรัพยากรใกล้จุดเกิดเหตุในหน้านี้ทันที (ปัจจุบันให้ ปภ.จังหวัด +
        เจ้าหน้าที่อำเภอในเขต กดยืนยันได้)
      </div>

      {/* Filter & Search Toolbar */}
      <div className="shrink-0 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Status / Verification Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  id: "pending_verify",
                  label: "รอโทรยืนยัน",
                  count: counts.pending,
                  tone:
                    counts.pending > 0
                      ? "bg-amber-50 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  badge:
                    counts.pending > 0
                      ? "bg-amber-500 text-white"
                      : "bg-white text-slate-700",
                },
                {
                  id: "unassigned",
                  label: "รอจัดสรรทรัพยากร",
                  count: counts.unassigned,
                  tone:
                    counts.unassigned > 0
                      ? "bg-red-50 text-red-900 ring-1 ring-red-200 hover:bg-red-100"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  badge:
                    counts.unassigned > 0
                      ? "bg-red-600 text-white"
                      : "bg-white text-slate-700",
                },
                {
                  id: "monitoring",
                  label: "กำลังช่วยเหลือ / ติดตาม",
                  count: counts.monitoring,
                  tone:
                    counts.monitoring > 0
                      ? "bg-sky-50 text-sky-900 ring-1 ring-sky-200 hover:bg-sky-100"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  badge:
                    counts.monitoring > 0
                      ? "bg-sky-600 text-white"
                      : "bg-white text-slate-700",
                },
                {
                  id: "resolved",
                  label: "แก้ไขแล้ว",
                  count: counts.resolved,
                  tone: "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  badge: "bg-white text-slate-700",
                },
                {
                  id: "all",
                  label: "ทั้งหมด",
                  count: counts.all,
                  tone: "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  badge: "bg-white text-slate-700",
                },
              ] as const
            ).map((t) => {
              const isActive = tab === t.id;
              const isClearable = isActive && t.id !== "all";
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setTab(isClearable ? "all" : t.id)
                  }
                  title={isClearable ? "คลิกอีกครั้งเพื่อล้างตัวกรอง" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-[#0F2942] text-white shadow-xs ring-2 ring-[#0F2942]/20"
                      : t.tone
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                      isActive ? "bg-white/20 text-white" : t.badge
                    }`}
                  >
                    {t.count}
                  </span>
                  {isClearable && (
                    <IconX size={12} className="ml-0.5 opacity-80" />
                  )}
                </button>
              );
            })}
          </div>

          {isLocal && (
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScope("my_area")}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${scope === "my_area"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                  }`}
              >
                เขตของฉัน
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${scope === "all"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                  }`}
              >
                ทั้งจังหวัด
              </button>
            </div>
          )}
        </div>

        {/* Search + District + Urgency */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <IconSearch
              size={15}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาหมู่บ้าน, ตำบล, อำเภอ, ชื่อเรื่อง, หรือชื่อ/เบอร์ผู้แจ้ง..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pr-3 pl-9 text-sm focus:border-slate-400 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="all">ทุกอำเภอ (26 อำเภอ)</option>
              {districts.map((d) => (
                <option key={d.code} value={d.code}>
                  อ.{d.name_th}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={urgencyFilter}
              onChange={(e) =>
                setUrgencyFilter(
                  e.target.value as "all" | "critical" | "urgent" | "watch",
                )
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="all">ทุกระดับความเร่งด่วน</option>
              <option value="critical">วิกฤต (น้ำเหลือ &lt; 7 วัน)</option>
              <option value="urgent">เร่งด่วน (7–15 วัน)</option>
              <option value="watch">เฝ้าระวัง (&gt; 15 วัน)</option>
            </select>
          </div>
        </div>

        {/* Active Filter Indicator Strip */}
        {(tab !== "all" ||
          search.trim() !== "" ||
          districtFilter !== "all" ||
          urgencyFilter !== "all") && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold">
                กำลังกรองข้อมูล: แสดง{" "}
                <strong className="text-[#0F2942]">
                  {filteredAndSorted.length}
                </strong>{" "}
                จากทั้งหมด <strong>{issues.length}</strong> รายการ
              </span>
              {tab !== "all" && (
                <button
                  type="button"
                  onClick={() => setTab("all")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 ring-1 ring-amber-300 hover:bg-amber-100"
                >
                  <span>
                    หมวด:{" "}
                    {tab === "pending_verify"
                      ? "รอโทรยืนยัน"
                      : tab === "unassigned"
                        ? "รอจัดสรรทรัพยากร"
                        : tab === "monitoring"
                          ? "กำลังช่วยเหลือ / ติดตาม"
                          : "แก้ไขแล้ว"}
                  </span>
                  <IconX size={11} />
                </button>
              )}
              {districtFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setDistrictFilter("all")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 ring-1 ring-amber-300 hover:bg-amber-100"
                >
                  <span>
                    อ.
                    {districts.find((d) => d.code === districtFilter)?.name_th ||
                      districtFilter}
                  </span>
                  <IconX size={11} />
                </button>
              )}
              {urgencyFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setUrgencyFilter("all")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 ring-1 ring-amber-300 hover:bg-amber-100"
                >
                  <span>
                    {urgencyFilter === "critical"
                      ? "วิกฤต (<7 วัน)"
                      : urgencyFilter === "urgent"
                        ? "เร่งด่วน (7–15 วัน)"
                        : "เฝ้าระวัง (>15 วัน)"}
                  </span>
                  <IconX size={11} />
                </button>
              )}
              {search.trim() !== "" && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 ring-1 ring-amber-300 hover:bg-amber-100"
                >
                  <span>ค้นหา: “{search.trim()}”</span>
                  <IconX size={11} />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setTab("all");
                setSearch("");
                setDistrictFilter("all");
                setUrgencyFilter("all");
              }}
              className="shrink-0 rounded-lg bg-[#0F2942] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#173a5c]"
            >
              แสดงทั้งหมด ({issues.length})
            </button>
          </div>
        )}
      </div>

      {/* Map View Mode */}
      {viewMode === "map" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:min-h-0 lg:flex-1">
          <div className="h-[480px] lg:col-span-8 lg:h-full lg:min-h-0">
            <DroughtMap
              issues={filteredAndSorted}
              resources={resources}
              showIssues={showIssuesOnMap}
              showResources={showResourcesOnMap}
              showResolved={tab === "resolved" || tab === "all"}
              activeIssueCount={filteredAndSorted.length}
              onToggleIssues={() => setShowIssuesOnMap((v) => !v)}
              onToggleResources={() => setShowResourcesOnMap((v) => !v)}
              selectedIssueId={selectedMapIssue?.id ?? null}
              onSelectIssue={(iss) => setSelectedMapIssue(iss)}
              fillHeight
            />
          </div>

          <div className="lg:col-span-4 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs max-h-[540px] lg:max-h-none lg:h-full">
            {selectedMapIssue ? (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMapIssue(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#173a5c]"
                  >
                    <span>←</span>
                    <span>กลับรายการ ({filteredAndSorted.length})</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${VERIFICATION_STATUS_META[
                          selectedMapIssue.verification_status ?? "pending"
                        ].bg
                        } ${VERIFICATION_STATUS_META[
                          selectedMapIssue.verification_status ?? "pending"
                        ].text
                        }`}
                    >
                      {
                        VERIFICATION_STATUS_META[
                          selectedMapIssue.verification_status ?? "pending"
                        ].label
                      }
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedMapIssue(null)}
                      aria-label="ปิดรายละเอียด"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4">
                  <div>
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${ISSUE_STATUS_META[selectedMapIssue.status].bg} ${ISSUE_STATUS_META[selectedMapIssue.status].text}`}
                    >
                      {ISSUE_STATUS_META[selectedMapIssue.status].label}
                    </span>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900 leading-snug">
                      {selectedMapIssue.title}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <IconMapPin size={12} />
                      <span>
                        {selectedMapIssue.village_name
                          ? `${selectedMapIssue.village_name} · `
                          : ""}
                        {selectedMapIssue.subdistrict_name} อ.
                        {selectedMapIssue.district_name}
                      </span>
                    </p>
                  </div>

                  {(selectedMapIssue.verification_status ?? "pending") ===
                    "pending" &&
                    selectedMapIssue.status !== "resolved" && (
                      <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                        <div className="font-bold">
                          ขั้นตอนที่ 1: ต้องโทรตรวจสอบยืนยันเหตุก่อนดำเนินการ
                        </div>
                        <p className="text-[11px] leading-relaxed text-amber-900/90">
                          {selectedMapIssue.can_verify
                            ? "กรุณาโทรสอบถามผู้แจ้งเพื่อยืนยันข้อเท็จจริงก่อนจัดส่งทรัพยากรหรือปิดงาน"
                            : "เรื่องนี้รอเจ้าหน้าที่อำเภอหรือ ปภ.จังหวัด โทรตรวจสอบยืนยันเหตุจริงก่อนจึงจะส่งทรัพยากรและปิดงานได้"}
                        </p>
                      </div>
                    )}

                  {selectedMapIssue.photo_data ? (
                    <img
                      src={selectedMapIssue.photo_data}
                      alt="ภาพถ่ายหน้างาน"
                      className="h-36 w-full rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-400">
                      <span>📷</span>
                      <span>ยังไม่มีภาพถ่ายหน้างาน</span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-red-50/80 p-2.5">
                      <div className="text-lg font-bold tabular-nums text-red-700">
                        {selectedMapIssue.water_days_remaining} วัน
                      </div>
                      <div className="text-[10px] text-red-700/80">น้ำเหลือ</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <div className="text-lg font-bold tabular-nums text-slate-900">
                        {selectedMapIssue.affected_people.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        คน ({selectedMapIssue.affected_households} คร.)
                      </div>
                    </div>
                    <div className="rounded-xl bg-red-50/50 p-2.5">
                      <div className="text-lg font-bold tabular-nums text-red-700">
                        {selectedMapIssue.fragile_population}
                      </div>
                      <div className="text-[10px] text-red-600">เปราะบาง</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500">
                        ผู้แจ้งเหตุ
                      </div>
                      <div className="font-medium text-slate-900 truncate">
                        {selectedMapIssue.reporter_name}
                      </div>
                    </div>
                    {selectedMapIssue.reporter_phone && (
                      <a
                        href={`tel:${selectedMapIssue.reporter_phone.replace(/[^0-9+]/g, "")}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-xs font-medium text-white"
                      >
                        <IconPhone size={12} />
                        <span>{selectedMapIssue.reporter_phone}</span>
                      </a>
                    )}
                  </div>

                  {selectedMapIssue.assigned_resources.length > 0 ? (
                    <div className="space-y-2 rounded-xl border border-sky-200/90 bg-sky-50/50 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                        <IconTruck size={14} className="text-sky-700" />
                        <span>
                          ทรัพยากรที่กำลังช่วยเหลือจุดนี้ (
                          {selectedMapIssue.assigned_resources.length})
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {selectedMapIssue.assigned_resources.map((ar) => {
                          const stMeta = getIssueAssignedResourceBadge(ar);
                          return (
                            <div
                              key={ar.id}
                              className="rounded-lg border border-sky-100 bg-white px-2.5 py-2"
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {ar.name}
                                </span>
                                <span
                                  className={`shrink-0 rounded-full border px-1.5 py-0.2 text-[10px] font-medium ${stMeta.bg} ${stMeta.text}`}
                                >
                                  {stMeta.label}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                                สังกัด: {ar.owner_name}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    selectedMapIssue.status !== "resolved" && (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-xs text-amber-900">
                        <IconTruck
                          size={14}
                          className="shrink-0 text-amber-700"
                        />
                        <span>ยังไม่มีรถน้ำหรือเครื่องจักรส่งเข้าช่วยจุดนี้</span>
                      </div>
                    )
                  )}

                  <div className="space-y-2 pt-1">
                    {(selectedMapIssue.verification_status ?? "pending") ===
                      "pending" &&
                      selectedMapIssue.status !== "resolved" &&
                      selectedMapIssue.can_verify && (
                        <button
                          type="button"
                          onClick={() => openVerifyModal(selectedMapIssue)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-semibold text-white hover:bg-amber-700"
                        >
                          <IconPhone size={14} />
                          <span>โทรตรวจ / ยืนยันเหตุ</span>
                        </button>
                      )}

                    {selectedMapIssue.status !== "resolved" &&
                      (selectedMapIssue.verification_status ?? "pending") !==
                        "pending" &&
                      canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          setPickerCategory("all");
                          setPickerSearch("");
                          setPickerIssue(selectedMapIssue);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2.5 text-xs font-medium text-white hover:bg-[#173a5c]"
                      >
                        <IconTruck size={14} />
                        <span>ค้นหาและส่งทรัพยากรใกล้สุด</span>
                      </button>
                    )}

                    {selectedMapIssue.status !== "resolved" &&
                      (selectedMapIssue.verification_status ?? "pending") !==
                        "pending" &&
                      selectedMapIssue.can_manage && (
                        <button
                          type="button"
                          onClick={() => openResolveModal(selectedMapIssue)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                        >
                          <IconCheck size={14} />
                          <span>ยืนยันแก้ไขแล้ว</span>
                        </button>
                      )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="shrink-0 border-b border-slate-100 px-4 py-3">
                  <div className="text-sm font-semibold text-slate-900">
                    จุดแจ้งเหตุบนแผนที่ ({filteredAndSorted.length})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    คลิกรายการหรือหมุดบนแผนที่เพื่อซูมและตรวจสอบ
                  </div>
                </div>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
                  {filteredAndSorted.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-400">
                      ไม่พบจุดแจ้งเหตุที่ตรงกับเงื่อนไข
                    </div>
                  ) : (
                    filteredAndSorted.map((iss) => {
                      const isResolved = iss.status === "resolved";
                      const isCritical =
                        !isResolved && iss.water_days_remaining < 7;
                      const isUrgent =
                        !isResolved &&
                        !isCritical &&
                        iss.water_days_remaining <= 15;
                      const cardTone = isResolved
                        ? "border-emerald-200/80 border-l-emerald-600 bg-emerald-50/40 hover:bg-emerald-50/70"
                        : isCritical
                          ? "border-red-200/80 border-l-red-600 bg-red-50/70 hover:bg-red-50"
                          : isUrgent
                            ? "border-orange-200/80 border-l-orange-500 bg-orange-50/70 hover:bg-orange-50"
                            : "border-yellow-200/80 border-l-yellow-500 bg-yellow-50/60 hover:bg-yellow-50";
                      const dayBoxTone = isResolved
                        ? "bg-emerald-600 text-white"
                        : isCritical
                          ? "bg-red-600 text-white"
                          : isUrgent
                            ? "bg-orange-600 text-white"
                            : "bg-yellow-400 text-yellow-950";
                      const vKey = iss.verification_status ?? "pending";

                      return (
                        <button
                          key={iss.id}
                          type="button"
                          onClick={() => setSelectedMapIssue(iss)}
                          className={`flex w-full items-center gap-3 rounded-xl border border-l-4 p-2.5 text-left transition ${cardTone}`}
                        >
                          {/* Prominent Water Days Left Block */}
                          <div
                            className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-lg shadow-xs ${dayBoxTone}`}
                          >
                            {isResolved ? (
                              <>
                                <IconCheck size={18} />
                                <span className="mt-0.5 text-[9px] font-medium">
                                  แก้ไขแล้ว
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-xl font-bold leading-none tabular-nums">
                                  {iss.water_days_remaining}
                                </span>
                                <span className="mt-0.5 text-[10px] font-medium opacity-95">
                                  วัน
                                </span>
                              </>
                            )}
                          </div>

                          {/* Location + Prominent Impact Numbers */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {iss.village_name
                                  ? `${iss.village_name} · ${iss.subdistrict_name}`
                                  : `${iss.subdistrict_name} อ.${iss.district_name}`}
                              </span>
                              {vKey === "pending" && !isResolved ? (
                                <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-300">
                                  รอตรวจ
                                </span>
                              ) : (
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                    isResolved
                                      ? "bg-white/90 text-emerald-800 ring-1 ring-emerald-200"
                                      : iss.status === "in_progress"
                                        ? "bg-white/90 text-amber-800 ring-1 ring-amber-200"
                                        : "bg-white/90 text-emerald-800 ring-1 ring-emerald-200"
                                  }`}
                                >
                                  {isResolved
                                    ? "แก้ไขแล้ว"
                                    : iss.status === "in_progress"
                                      ? "กำลังช่วย"
                                      : "ยืนยันแล้ว"}
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                              <span className="text-sm font-bold tabular-nums text-slate-900">
                                {iss.affected_people.toLocaleString()}{" "}
                                <span className="text-[11px] font-medium text-slate-600">
                                  คน
                                </span>
                              </span>
                              <span className="text-sm font-bold tabular-nums text-red-700">
                                เปราะบาง {iss.fragile_population}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                ({iss.affected_households} คร.
                                {!isResolved && (
                                  <>
                                    {" "}
                                    · ส่งภายใน{" "}
                                    <strong className="text-slate-700">
                                      {formatRunOutDate(
                                        iss.updated_at,
                                        iss.water_days_remaining,
                                      )}
                                    </strong>
                                  </>
                                )}
                                )
                              </span>
                            </div>

                            {(iss.assigned_resources.length > 0 ||
                              (!isResolved &&
                                isStaleIssue(iss.updated_at, 3))) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {iss.assigned_resources.length > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-sky-100/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 ring-1 ring-sky-200">
                                    <IconTruck size={10} />
                                    ส่งช่วยแล้ว {iss.assigned_resources.length}{" "}
                                    รายการ
                                  </span>
                                )}
                                {!isResolved &&
                                  isStaleIssue(iss.updated_at, 3) && (
                                    <span className="inline-flex items-center rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800 ring-1 ring-red-200">
                                      ขาดอัปเดต 3+ วัน
                                    </span>
                                  )}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Sortable Data Table */}
      {viewMode === "table" && (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("water_days_remaining")}
                      className="hover:text-slate-900"
                    >
                      น้ำเหลือ{sortArrow("water_days_remaining")}
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("district_name")}
                      className="hover:text-slate-900"
                    >
                      พื้นที่ / จุดแจ้งเหตุ{sortArrow("district_name")}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("affected_people")}
                      className="hover:text-slate-900"
                    >
                      ผู้ได้รับผลกระทบ{sortArrow("affected_people")}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("fragile_population")}
                      className="hover:text-slate-900"
                    >
                      เปราะบาง{sortArrow("fragile_population")}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("verification_status")}
                      className="hover:text-slate-900"
                    >
                      การยืนยัน{sortArrow("verification_status")}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("status")}
                      className="hover:text-slate-900"
                    >
                      สถานะช่วยเหลือ{sortArrow("status")}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    ผู้แจ้งเหตุ (โทรตรวจ)
                  </th>
                  <th className="whitespace-nowrap px-3.5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("created_at")}
                      className="hover:text-slate-900"
                    >
                      วันที่แจ้ง{sortArrow("created_at")}
                    </button>
                  </th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-slate-50 px-3.5 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAndSorted.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-6 py-12 text-center text-sm text-slate-400"
                    >
                      ไม่พบรายการแจ้งเหตุที่ตรงกับเงื่อนไขการค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredAndSorted.map((iss) => {
                    const vKey = iss.verification_status ?? "pending";
                    const vMeta = VERIFICATION_STATUS_META[vKey];
                    const sMeta = ISSUE_STATUS_META[iss.status];
                    const dayTone =
                      iss.water_days_remaining < 7
                        ? "bg-red-600 text-white"
                        : iss.water_days_remaining <= 15
                          ? "bg-orange-600 text-white"
                          : "bg-yellow-400 text-yellow-950";

                    return (
                      <tr
                        key={iss.id}
                        onClick={() => setDetailIssue(iss)}
                        className={`cursor-pointer transition hover:bg-slate-50/80 ${vKey === "pending" && iss.status !== "resolved"
                            ? "bg-amber-50/25"
                            : ""
                          }`}
                      >
                        {/* Water Days + Next Delivery Deadline */}
                        <td className="whitespace-nowrap px-3.5 py-3 align-top">
                          <span
                            className={`inline-flex min-w-[54px] items-center justify-center rounded-lg px-2 py-1 text-xs font-bold tabular-nums shadow-xs ${dayTone}`}
                          >
                            {iss.water_days_remaining} วัน
                          </span>
                          {iss.status !== "resolved" && (
                            <div className="mt-1 text-[10px] font-medium text-slate-500">
                              ภายใน{" "}
                              {formatRunOutDate(
                                iss.updated_at,
                                iss.water_days_remaining,
                              )}
                            </div>
                          )}
                        </td>

                        {/* Location + Title */}
                        <td className="max-w-[280px] px-3.5 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900 leading-snug">
                            {iss.source_channel === "line" && (
                              <span className="inline-flex items-center rounded bg-[#06C755] px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wide text-white">
                                LINE
                              </span>
                            )}
                            <span>
                              {iss.village_name
                                ? `${iss.village_name} · ${iss.subdistrict_name}`
                                : iss.subdistrict_name}{" "}
                              <span className="font-medium text-slate-600">
                                อ.{iss.district_name}
                              </span>
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">
                            {iss.title}
                          </div>
                          {iss.assigned_resources.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {iss.assigned_resources.map((ar) => (
                                <span
                                  key={ar.id}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200"
                                >
                                  <IconTruck size={10} />
                                  {ar.name}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>

                        {/* People & Households */}
                        <td className="whitespace-nowrap px-3.5 py-3 align-top">
                          <div className="font-bold tabular-nums text-slate-900">
                            {iss.affected_people.toLocaleString()} คน
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {iss.affected_households.toLocaleString()} ครัวเรือน
                          </div>
                        </td>

                        {/* Fragile */}
                        <td className="whitespace-nowrap px-3.5 py-3 align-top">
                          <span className="font-bold tabular-nums text-red-700">
                            {iss.fragile_population} คน
                          </span>
                        </td>

                        {/* Verification */}
                        <td className="whitespace-nowrap px-3.5 py-3 align-top">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${vMeta.bg} ${vMeta.text}`}
                          >
                            {vMeta.label}
                          </span>
                        </td>

                        {/* Relief Status */}
                        <td className="whitespace-nowrap px-3.5 py-3 align-top">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${sMeta.bg} ${sMeta.text}`}
                          >
                            {sMeta.label}
                          </span>
                        </td>

                        {/* Reporter + Direct Call / LINE Contact */}
                        <td
                          className="whitespace-nowrap px-3.5 py-3 align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="font-medium text-slate-800">
                            {iss.reporter_name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {iss.reporter_phone && (
                              <a
                                href={`tel:${iss.reporter_phone.replace(/[^0-9+]/g, "")}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-[#0F2942] hover:bg-[#0F2942] hover:text-white transition"
                              >
                                <IconPhone size={11} />
                                <span>{iss.reporter_phone}</span>
                              </a>
                            )}
                            {iss.reporter_line_id && (
                              <a
                                href={`https://line.me/ti/p/~${encodeURIComponent(iss.reporter_line_id.replace(/^@/, ""))}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#06C755]/12 px-2 py-0.5 text-[11px] font-semibold text-[#059669] ring-1 ring-[#06C755]/30 hover:bg-[#06C755] hover:text-white transition"
                              >
                                <span>LINE: {iss.reporter_line_id}</span>
                              </a>
                            )}
                          </div>
                        </td>

                        {/* Created Date */}
                        <td className="whitespace-nowrap px-3.5 py-3 align-top text-[11px] text-slate-500">
                          {new Date(iss.created_at).toLocaleDateString("th-TH", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>

                        {/* Actions */}
                        <td
                          className="sticky right-0 z-10 whitespace-nowrap bg-white px-3.5 py-3 align-top text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {vKey === "pending" &&
                              iss.status !== "resolved" &&
                              iss.can_verify && (
                                <button
                                  type="button"
                                  onClick={() => openVerifyModal(iss)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                                >
                                  <IconPhone size={12} />
                                  <span>โทรตรวจ / ยืนยัน</span>
                                </button>
                              )}

                            {vKey === "pending" &&
                              iss.status !== "resolved" &&
                              !iss.can_verify && (
                                <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                                  รออำเภอ/ปภ. ยืนยัน
                                </span>
                              )}

                            {iss.status !== "resolved" &&
                              vKey !== "pending" &&
                              canWrite && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPickerCategory("all");
                                  setPickerSearch("");
                                  setPickerIssue(iss);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#173a5c]"
                              >
                                <IconTruck size={12} />
                                <span>ส่งทรัพยากร</span>
                              </button>
                            )}

                            {iss.status !== "resolved" &&
                              vKey !== "pending" &&
                              iss.can_manage && (
                              <button
                                type="button"
                                onClick={() => openResolveModal(iss)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                              >
                                <IconCheck size={12} />
                                <span>แก้ไขแล้ว</span>
                              </button>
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
      )}

      {/* Verify Phone Call Modal */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  โทรตรวจสอบและยืนยันเหตุภัยแล้ง
                </h2>
                <p className="text-xs text-slate-500">
                  {verifyTarget.village_name
                    ? `${verifyTarget.village_name} · `
                    : ""}
                  {verifyTarget.subdistrict_name} อ.{verifyTarget.district_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* Direct Phone Call Box */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">
                    ผู้แจ้งเหตุจากพื้นที่
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {verifyTarget.reporter_name}
                  </div>
                  <div className="text-xs text-slate-600">
                    {verifyTarget.title}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {verifyTarget.reporter_phone && (
                    <a
                      href={`tel:${verifyTarget.reporter_phone.replace(/[^0-9+]/g, "")}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#173a5c]"
                    >
                      <IconPhone size={14} />
                      <span>โทร {verifyTarget.reporter_phone}</span>
                    </a>
                  )}
                  {verifyTarget.reporter_line_id && (
                    <a
                      href={`https://line.me/ti/p/~${encodeURIComponent(verifyTarget.reporter_line_id.replace(/^@/, ""))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#06C755] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#05a847]"
                    >
                      <span>LINE: {verifyTarget.reporter_line_id}</span>
                    </a>
                  )}
                </div>
              </div>

              {verifyTarget.photo_data && (
                <img
                  src={verifyTarget.photo_data}
                  alt="ภาพถ่ายหน้างาน"
                  className="h-40 w-full rounded-xl border border-slate-200 object-cover"
                />
              )}

              {/* Quick-Adjust Numbers During Phone Verification */}
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700">
                  ตรวจสอบ / แก้ไขตัวเลขหลังโทรสอบถาม (ถ้ามีการเปลี่ยนแปลง)
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      น้ำเหลือ (วัน)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyDays}
                      onChange={(e) => setVerifyDays(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      ครัวเรือน
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyHouseholds}
                      onChange={(e) =>
                        setVerifyHouseholds(Number(e.target.value))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      ประชาชน (คน)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyPeople}
                      onChange={(e) => setVerifyPeople(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-red-600">
                      เปราะบาง (คน)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={verifyFragile}
                      onChange={(e) => setVerifyFragile(Number(e.target.value))}
                      className="w-full rounded-xl border border-red-300 px-3 py-2 text-sm font-semibold text-red-700"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  บันทึกผลการโทรตรวจสอบ
                </label>
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="เช่น โทรยืนยันกับ อบต. แล้ว ขาดแคลนน้ำจริง ต้องการรถน้ำด่วน"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => submitVerify("rejected")}
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  แจ้งซ้ำ / ไม่พบเหตุ
                </button>
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => submitVerify("verified")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <IconCheck size={14} />
                  <span>{verifyBusy ? "กำลังบันทึก..." : "ยืนยันเหตุจริง"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Smart Nearest-Resource Picker Modal */}
      {pickerIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  เลือกทรัพยากรที่ใกล้ที่สุดเพื่อส่งช่วย
                </h2>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                  <IconMapPin size={12} />
                  <span>
                    {pickerIssue.village_name
                      ? `${pickerIssue.village_name} · `
                      : ""}
                    {pickerIssue.subdistrict_name} อ.{pickerIssue.district_name}{" "}
                    (น้ำเหลือ {pickerIssue.water_days_remaining} วัน)
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerIssue(null)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>

            {/* Picker Filters */}
            <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: "ทั้งหมด" },
                    { id: "vehicle", label: "รถน้ำ / ยานพาหนะ" },
                    { id: "pump", label: "เครื่องสูบน้ำ" },
                    { id: "machine", label: "เครื่องจักรกล" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPickerCategory(c.id)}
                    className={`rounded-lg px-3 py-1 text-xs font-medium transition ${pickerCategory === c.id
                        ? "bg-[#0F2942] text-white"
                        : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <IconSearch
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="ค้นหาชื่อเครื่องจักร, รถน้ำ, หรือหน่วยงานเจ้าของ..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs"
                />
              </div>
            </div>

            {/* Distance-Sorted List */}
            <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-5 py-2">
              {pickerResources.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  ไม่พบทรัพยากรพร้อมใช้ที่ตรงกับคำค้นหา
                </div>
              ) : (
                pickerResources.map(({ resource, distanceKm }) => (
                  <div
                    key={resource.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          ~{distanceKm} กม.
                        </span>
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {resource.name}
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-500">
                          {CATEGORY_LABELS[resource.category]}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 truncate">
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
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-[#0F2942] transition hover:bg-[#0F2942] hover:text-white"
                        >
                          <IconPhone size={12} />
                          <span>โทร</span>
                        </a>
                      )}
                      {(resource.can_manage ||
                        (canWrite && pickerIssue.can_manage)) && (
                        <button
                          type="button"
                          onClick={() => {
                            const targetIssueId = pickerIssue.id;
                            setPickerIssue(null);
                            setBorrowModal({
                              resource,
                              issueId: targetIssueId,
                            });
                          }}
                          className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                        >
                          {resource.can_manage ? "ส่งช่วย" : "บันทึกยืม"}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <CreateIssueWizard
          onClose={() => setShowCreate(false)}
          onCreated={load}
        />
      )}

      {/* Issue Detail Modal (from Table Row Click) */}
      {detailIssue && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs"
          onClick={() => setDetailIssue(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {detailIssue.source_channel === "line" && (
                    <span className="rounded bg-[#06C755] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      LINE
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${VERIFICATION_STATUS_META[detailIssue.verification_status ?? "pending"].bg} ${VERIFICATION_STATUS_META[detailIssue.verification_status ?? "pending"].text}`}
                  >
                    {
                      VERIFICATION_STATUS_META[
                        detailIssue.verification_status ?? "pending"
                      ].label
                    }
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${ISSUE_STATUS_META[detailIssue.status].bg} ${ISSUE_STATUS_META[detailIssue.status].text}`}
                  >
                    {ISSUE_STATUS_META[detailIssue.status].label}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900 leading-snug">
                  {detailIssue.title}
                </h3>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                  <IconMapPin size={12} />
                  <span>
                    {detailIssue.village_name
                      ? `${detailIssue.village_name} · `
                      : ""}
                    {detailIssue.subdistrict_name} อ.{detailIssue.district_name}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailIssue(null)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {(detailIssue.verification_status ?? "pending") === "pending" &&
                detailIssue.status !== "resolved" && (
                  <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <div className="font-bold">
                      ขั้นตอนที่ 1: ต้องโทรตรวจสอบยืนยันเหตุก่อนดำเนินการ
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-900/90">
                      {detailIssue.can_verify
                        ? "กรุณาโทรสอบถามผู้แจ้งเพื่อตรวจสอบข้อมูลจริงและกด \"โทรตรวจ / ยืนยัน\" ด้านล่างก่อนจัดส่งทรัพยากรหรือปิดงาน"
                        : "เรื่องนี้รอเจ้าหน้าที่อำเภอหรือ ปภ.จังหวัด โทรตรวจสอบยืนยันเหตุจริงก่อนจึงจะส่งทรัพยากรและปิดงานได้"}
                    </p>
                  </div>
                )}

              {detailIssue.photo_data ? (
                <img
                  src={detailIssue.photo_data}
                  alt="ภาพถ่ายหน้างาน"
                  className="max-h-56 w-full rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-400">
                  <span>📷</span>
                  <span>ยังไม่มีภาพถ่ายหน้างาน</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-red-50/80 p-3">
                  <div className="text-xl font-bold tabular-nums text-red-700">
                    {detailIssue.water_days_remaining} วัน
                  </div>
                  <div className="mt-0.5 text-[10px] text-red-700/80">
                    ส่งภายใน{" "}
                    {formatRunOutDate(
                      detailIssue.updated_at,
                      detailIssue.water_days_remaining,
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xl font-bold tabular-nums text-slate-900">
                    {detailIssue.affected_people.toLocaleString()}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    คน ({detailIssue.affected_households.toLocaleString()} คร.)
                  </div>
                </div>
                <div className="rounded-xl bg-red-50/50 p-3">
                  <div className="text-xl font-bold tabular-nums text-red-700">
                    {detailIssue.fragile_population}
                  </div>
                  <div className="mt-0.5 text-[10px] text-red-600">
                    กลุ่มเปราะบาง
                  </div>
                </div>
              </div>

              {detailIssue.description && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs text-slate-700">
                  <div className="text-[11px] font-semibold text-slate-500">
                    รายละเอียดเพิ่มเติม
                  </div>
                  <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-800">
                    {detailIssue.description}
                  </p>
                </div>
              )}

              {/* Reporter Contact */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-500">ผู้แจ้งเหตุ</div>
                  <div className="font-semibold text-slate-900">
                    {detailIssue.reporter_name}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {detailIssue.reporter_phone && (
                    <a
                      href={`tel:${detailIssue.reporter_phone.replace(/[^0-9+]/g, "")}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#173a5c]"
                    >
                      <IconPhone size={12} />
                      <span>{detailIssue.reporter_phone}</span>
                    </a>
                  )}
                  {detailIssue.reporter_line_id && (
                    <a
                      href={`https://line.me/ti/p/~${encodeURIComponent(detailIssue.reporter_line_id.replace(/^@/, ""))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2.5 py-1.5 text-xs font-semibold text-[#048C3C] ring-1 ring-[#06C755]/30 hover:bg-[#06C755] hover:text-white transition"
                    >
                      LINE: {detailIssue.reporter_line_id}
                    </a>
                  )}
                </div>
              </div>

              {/* Assigned Resources */}
              {detailIssue.assigned_resources.length > 0 ? (
                <div className="space-y-2 rounded-xl border border-sky-200/90 bg-sky-50/50 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                    <IconTruck size={14} className="text-sky-700" />
                    <span>
                      ทรัพยากรที่กำลังช่วยเหลือจุดนี้ (
                      {detailIssue.assigned_resources.length})
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {detailIssue.assigned_resources.map((ar) => {
                      const stMeta = getIssueAssignedResourceBadge(ar);
                      return (
                        <div
                          key={ar.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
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
                </div>
              ) : (
                detailIssue.status !== "resolved" && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-xs text-amber-900">
                    <IconTruck size={14} className="shrink-0 text-amber-700" />
                    <span>ยังไม่มีรถน้ำหรือเครื่องจักรส่งเข้าช่วยจุดนี้</span>
                  </div>
                )
              )}

              {/* Update History */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  ประวัติการดำเนินการล่าสุด
                </div>
                {detailUpdates.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">
                    ยังไม่มีบันทึกประวัติเพิ่มเติม
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {detailUpdates.slice(0, 8).map((u) => (
                      <div
                        key={u.id}
                        className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="font-medium text-slate-800">
                          {u.note}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {u.actor_name || "ระบบ"} ·{" "}
                          {new Date(u.created_at).toLocaleString("th-TH")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            {detailIssue.status !== "resolved" && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5">
                {(detailIssue.verification_status ?? "pending") === "pending" &&
                  detailIssue.can_verify && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailIssue;
                        setDetailIssue(null);
                        openVerifyModal(target);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <IconPhone size={13} />
                      <span>โทรตรวจ / ยืนยัน</span>
                    </button>
                  )}
                {(detailIssue.verification_status ?? "pending") !== "pending" &&
                  canWrite && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailIssue;
                      setDetailIssue(null);
                      setPickerCategory("all");
                      setPickerSearch("");
                      setPickerIssue(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173a5c]"
                  >
                    <IconTruck size={13} />
                    <span>ส่งทรัพยากร</span>
                  </button>
                )}
                {(detailIssue.verification_status ?? "pending") !== "pending" &&
                  detailIssue.can_manage && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailIssue;
                      setDetailIssue(null);
                      openResolveModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <IconCheck size={13} />
                    <span>ยืนยันแก้ไขแล้ว</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {resolveTarget && (
        <ResolveIssueModal
          issue={resolveTarget}
          onClose={() => setResolveTarget(null)}
          onResolved={(releasedCount) => {
            if (selectedMapIssue?.id === resolveTarget.id) {
              setSelectedMapIssue(null);
            }
            load();
            flash(
              releasedCount > 0
                ? `ปิดเรื่องแก้ไขและคืนทรัพยากร ${releasedCount} รายการกลับพร้อมใช้แล้ว`
                : "ปิดเรื่องแก้ไขปัญหาเรียบร้อยแล้ว",
            );
          }}
        />
      )}

      {borrowModal && (
        <BorrowResourceModal
          resource={borrowModal.resource}
          issues={issues}
          preselectedIssueId={borrowModal.issueId}
          onClose={() => setBorrowModal(null)}
          onSuccess={() => {
            load();
            flash("บันทึกการส่งทรัพยากรเข้าช่วยเหลือเรียบร้อยแล้ว");
          }}
        />
      )}
    </div>
  );
}
