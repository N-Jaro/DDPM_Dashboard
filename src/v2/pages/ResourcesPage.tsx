import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { DroughtMap, type ResourceHub } from "../components/DroughtMap";
import { ImportResourcesModal } from "../components/ImportResourcesModal";
import {
  IconCheck,
  IconClipboard,
  IconClock,
  IconDroplet,
  IconList,
  IconMap,
  IconMapPin,
  IconPhone,
  IconPlus,
  IconSearch,
  IconSwap,
  IconTruck,
  IconX,
} from "../components/Icons";
import { LocationPickerMap } from "../components/LocationPickerMap";
import { WaterLevelBox } from "../components/WaterLevelBox";
import {
  CATEGORY_LABELS,
  OWNER_LEVEL_LABELS,
  RESOURCE_STATUS_META,
  type DroughtIssue,
  type ResourceCategory,
  type ResourceHistoryItem,
  type ResourceRecord,
  type ResourceStatus,
} from "../types";

type SectionTab = "equipment" | "water_source";
type RelationFilter = "all" | "own" | "borrowed_in" | "lent_out";
type StatusQuickFilter = "all" | "available" | "in_use" | "borrowed";

export function ResourcesPage() {
  const { user, canWrite } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [section, setSection] = useState<SectionTab>("equipment");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [equipCategory, setEquipCategory] = useState<string>("all");
  const [relationFilter, setRelationFilter] = useState<RelationFilter>("all");
  const [statusQuickFilter, setStatusQuickFilter] =
    useState<StatusQuickFilter>("all");
  const [search, setSearch] = useState("");

  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [selectedResource, setSelectedResource] =
    useState<ResourceRecord | null>(null);
  const [selectedHub, setSelectedHub] = useState<ResourceHub | null>(null);
  const [detailModalResource, setDetailModalResource] =
    useState<ResourceRecord | null>(null);
  const [showIssuesOnMap, setShowIssuesOnMap] = useState(false);
  const [showResourcesOnMap, setShowResourcesOnMap] = useState(true);
  const [borrowItem, setBorrowItem] = useState<ResourceRecord | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<
    Record<string, ResourceHistoryItem[]>
  >({});

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<ResourceCategory>("pump");
  const [newKind, setNewKind] = useState("เครื่องสูบน้ำ");
  const [newSpec, setNewSpec] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactLineId, setNewContactLineId] = useState("");
  const [newCapacityM3, setNewCapacityM3] = useState("");
  const [newPercent, setNewPercent] = useState("60");
  const [newLat, setNewLat] = useState<number | undefined>(undefined);
  const [newLng, setNewLng] = useState<number | undefined>(undefined);
  const [newGpsText, setNewGpsText] = useState("");
  const [addError, setAddError] = useState("");

  const load = useCallback(async () => {
    const [resRes, issRes] = await Promise.all([
      api.getResources({
        scope,
        search: search.trim() || undefined,
      }),
      api.getIssues({ status: "active" }),
    ]);
    setResources(resRes.resources);
    setIssues(issRes.issues);
    setSelectedResource((prev) =>
      prev ? resRes.resources.find((r) => r.id === prev.id) || null : null,
    );
    setDetailModalResource((prev) =>
      prev ? resRes.resources.find((r) => r.id === prev.id) || null : null,
    );
  }, [scope, search]);

  useEffect(() => {
    load();
  }, [load]);

  const activeDetailId = detailModalResource?.id ?? selectedResource?.id ?? null;
  useEffect(() => {
    if (!activeDetailId) return;
    api
      .getResourceHistory(activeDetailId)
      .then((res) =>
        setHistoryMap((prev) => ({
          ...prev,
          [activeDetailId]: res.history,
        })),
      )
      .catch(() => {});
  }, [activeDetailId]);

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

  // Separate equipment vs water sources cleanly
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
    return allEquipment.filter((r) => {
      if (equipCategory !== "all" && r.category !== equipCategory) return false;
      if (isLocal && scope === "my_area") {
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
      return true;
    });
  }, [
    allEquipment,
    equipCategory,
    isLocal,
    scope,
    relationFilter,
    statusQuickFilter,
    getRelation,
  ]);

  const activeItems =
    section === "equipment" ? visibleEquipment : allWaterSources;
  const overdueCount = visibleEquipment.filter((r) => r.is_overdue).length;

  const handleQuickStatus = async (r: ResourceRecord, status: ResourceStatus) => {
    setBusyId(r.id);
    try {
      await api.updateResourceStatus(r.id, status);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (r: ResourceRecord) => {
    setBusyId(r.id);
    try {
      await api.returnResource(r.id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError("");
    try {
      const ownerLevel =
        user?.role === "tambon_officer"
          ? "tambon"
          : user?.role === "amphoe_officer"
            ? "amphoe"
            : "province";
      await api.createResource({
        name: newName.trim(),
        category: newCategory,
        kind: newKind.trim() || CATEGORY_LABELS[newCategory],
        spec: newSpec.trim(),
        owner_level: ownerLevel,
        owner_name: user?.organization || "สำนักงาน ปภ. จังหวัดขอนแก่น",
        owner_contact_name: newContactName.trim() || undefined,
        owner_contact_phone: newContactPhone.trim() || undefined,
        owner_contact_line_id: newContactLineId.trim().replace(/^@/, "") || undefined,
        owner_district_code: user?.districtCode,
        owner_subdistrict_code: user?.subdistrictCode,
        latitude: newLat,
        longitude: newLng,
        water_capacity_m3:
          newCategory === "water_source" && newCapacityM3
            ? Number(newCapacityM3)
            : null,
        water_percent:
          newCategory === "water_source" && newPercent !== ""
            ? Number(newPercent)
            : null,
      });
      setNewName("");
      setNewSpec("");
      setNewContactName("");
      setNewContactPhone("");
      setNewContactLineId("");
      setNewCapacityM3("");
      setNewPercent("60");
      setNewLat(undefined);
      setNewLng(undefined);
      setNewGpsText("");
      setShowAdd(false);
      load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "เพิ่มทรัพยากรไม่สำเร็จ");
    }
  };

  const openAddModal = () => {
    if (section === "water_source") {
      setNewCategory("water_source");
      setNewKind("แหล่งน้ำ");
    } else {
      setNewCategory("pump");
      setNewKind("เครื่องสูบน้ำ");
    }
    setShowAdd(true);
  };

  return (
    <div
      className={
        viewMode === "map"
          ? "flex flex-col gap-4 lg:h-[calc(100vh-48px)] lg:min-h-[640px]"
          : "space-y-4"
      }
    >
      {/* Header */}
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            ทรัพยากร แหล่งน้ำ และการยืมใช้งาน
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            แยกจัดการเครื่องจักร/รถน้ำออกจากแหล่งน้ำ พร้อมติดตามการยืม–คืนข้ามพื้นที่
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200/80">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                viewMode === "list"
                  ? "bg-white font-semibold text-[#0F2942] shadow-xs"
                  : "font-medium text-slate-500 hover:text-slate-800"
              }`}
            >
              <IconList size={14} />
              <span>รายการ</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                viewMode === "map"
                  ? "bg-white font-semibold text-[#0F2942] shadow-xs"
                  : "font-medium text-slate-500 hover:text-slate-800"
              }`}
            >
              <IconMap size={14} />
              <span>แผนที่</span>
            </button>
          </div>

          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 shadow-xs transition hover:bg-emerald-100"
              >
                <IconClipboard size={14} />
                <span>นำเข้า Excel</span>
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#173a5c]"
              >
                <IconPlus size={15} />
                <span>
                  {section === "water_source"
                    ? "เพิ่มแหล่งน้ำ"
                    : "เพิ่มทรัพยากร"}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Primary Section Underline Tab Bar + Scope Control */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200">
        <div className="-mb-px flex items-center gap-5">
          <button
            type="button"
            onClick={() => {
              setSection("equipment");
              setSelectedResource(null);
              setSelectedHub(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-semibold transition ${
              section === "equipment"
                ? "border-[#0F2942] text-[#0F2942]"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
            }`}
          >
            <IconTruck size={16} />
            <span>เครื่องจักร / รถน้ำ / อุปกรณ์</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                section === "equipment"
                  ? "bg-[#0F2942] text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {allEquipment.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSection("water_source");
              setSelectedResource(null);
              setSelectedHub(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-semibold transition ${
              section === "water_source"
                ? "border-sky-600 text-sky-700"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
            }`}
          >
            <IconDroplet size={16} />
            <span>แหล่งน้ำ</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                section === "water_source"
                  ? "bg-sky-600 text-white"
                  : "bg-sky-50 text-sky-700"
              }`}
            >
              {allWaterSources.length}
            </span>
          </button>
        </div>

        {isLocal && (
          <div className="mb-1.5 inline-flex items-center rounded-lg bg-slate-100 p-0.5 ring-1 ring-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setScope("my_area");
                setRelationFilter("all");
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] transition ${
                scope === "my_area"
                  ? "bg-white font-semibold text-slate-900 shadow-2xs"
                  : "font-medium text-slate-500 hover:text-slate-800"
              }`}
            >
              เขตของฉัน
            </button>
            <button
              type="button"
              onClick={() => {
                setScope("all");
                setRelationFilter("all");
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] transition ${
                scope === "all"
                  ? "bg-white font-semibold text-slate-900 shadow-2xs"
                  : "font-medium text-slate-500 hover:text-slate-800"
              }`}
            >
              ทั้งจังหวัด
            </button>
          </div>
        )}
      </div>

      {section === "equipment" && overdueCount > 0 && (
        <div className="flex shrink-0 items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-800">
          <IconClock size={15} />
          <span>
            มีทรัพยากรที่ถูกยืมเกินกำหนดส่งคืน {overdueCount} รายการ —
            โทรติดตามต้นสังกัดหรือกดรับคืนได้ทันที
          </span>
        </div>
      )}

      {/* Compact Single Filter & Search Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        {section === "equipment" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Ownership / Borrow Separation Pills */}
            {isLocal && scope === "my_area" ? (
              <>
                {(
                  [
                    {
                      id: "all",
                      label: "ทั้งหมดในเขต",
                      count: relationCounts.all,
                      tone: "bg-white text-slate-700 ring-1 ring-slate-200",
                    },
                    {
                      id: "own",
                      label: "ของสังกัดฉัน",
                      count: relationCounts.own,
                      tone: "bg-sky-50 text-sky-900 ring-1 ring-sky-200",
                    },
                    {
                      id: "borrowed_in",
                      label: "ยืมเข้ามาช่วยในเขต",
                      count: relationCounts.borrowedIn,
                      tone: "bg-indigo-50 text-indigo-900 ring-1 ring-indigo-200",
                    },
                    {
                      id: "lent_out",
                      label: "ให้พื้นที่อื่นยืมออก",
                      count: relationCounts.lentOut,
                      tone: "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
                    },
                  ] as const
                ).map((t) => {
                  const isActive = relationFilter === t.id;
                  const isClearable = isActive && t.id !== "all";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setRelationFilter(isClearable ? "all" : t.id)
                      }
                      title={
                        isClearable ? "คลิกอีกครั้งเพื่อล้างตัวกรอง" : undefined
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                        isActive
                          ? "bg-[#0F2942] text-white shadow-xs ring-2 ring-[#0F2942]/20"
                          : `${t.tone} hover:opacity-90`
                      }`}
                    >
                      <span>{t.label}</span>
                      <span
                        className={`rounded-full px-1.5 text-[10px] font-bold ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-white/90 text-slate-700"
                        }`}
                      >
                        {t.count}
                      </span>
                      {isClearable && (
                        <IconX size={11} className="ml-0.5 opacity-80" />
                      )}
                    </button>
                  );
                })}
              </>
            ) : (
              <>
                {(
                  [
                    {
                      id: "all",
                      label: "ทั้งหมด",
                      count: statusCounts.all,
                      tone: "bg-white text-slate-700 ring-1 ring-slate-200",
                    },
                    {
                      id: "available",
                      label: "พร้อมใช้งาน",
                      count: statusCounts.available,
                      tone: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
                    },
                    {
                      id: "in_use",
                      label: "กำลังใช้งานในพื้นที่",
                      count: statusCounts.in_use,
                      tone: "bg-sky-50 text-sky-900 ring-1 ring-sky-200",
                    },
                    {
                      id: "borrowed",
                      label: "ใช้งานข้ามพื้นที่",
                      count: statusCounts.borrowed,
                      tone: "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
                    },
                  ] as const
                ).map((t) => {
                  const isActive = statusQuickFilter === t.id;
                  const isClearable = isActive && t.id !== "all";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setStatusQuickFilter(isClearable ? "all" : t.id)
                      }
                      title={
                        isClearable ? "คลิกอีกครั้งเพื่อล้างตัวกรอง" : undefined
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                        isActive
                          ? "bg-[#0F2942] text-white shadow-xs ring-2 ring-[#0F2942]/20"
                          : `${t.tone} hover:opacity-90`
                      }`}
                    >
                      <span>{t.label}</span>
                      <span
                        className={`rounded-full px-1.5 text-[10px] font-bold ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-white/90 text-slate-700"
                        }`}
                      >
                        {t.count}
                      </span>
                      {isClearable && (
                        <IconX size={11} className="ml-0.5 opacity-80" />
                      )}
                    </button>
                  );
                })}
              </>
            )}

            <select
              value={equipCategory}
              onChange={(e) => setEquipCategory(e.target.value)}
              aria-label="กรองประเภทเครื่องจักร"
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-400 focus:outline-none"
            >
              <option value="all">ทุกประเภท</option>
              <option value="pump">เครื่องสูบน้ำ</option>
              <option value="vehicle">รถน้ำ / ยานพาหนะ</option>
              <option value="machine">เครื่องจักรกล</option>
            </select>
          </div>
        )}

        <div className="relative min-w-[240px] flex-1 max-w-md">
          <IconSearch
            size={14}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              section === "water_source"
                ? "ค้นหาชื่อแหล่งน้ำ, บ่อบาดาล, สระน้ำ, หรือหน่วยงานดูแล..."
                : "ค้นหาเครื่องสูบน้ำ, รถน้ำ, เครื่องจักร, หรือหน่วยงาน..."
            }
            className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs focus:border-slate-400 focus:outline-none"
          />
        </div>
      </div>

      {/* MAP VIEW MODE (Dynamically fills remaining viewport) */}
      {viewMode === "map" && (
        <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          <div className="h-[480px] lg:col-span-8 lg:h-full lg:min-h-0">
            <DroughtMap
              issues={issues}
              resources={activeItems}
              showIssues={showIssuesOnMap}
              showResources={showResourcesOnMap}
              activeIssueCount={issues.length}
              onToggleIssues={() => setShowIssuesOnMap((v) => !v)}
              onToggleResources={() => setShowResourcesOnMap((v) => !v)}
              selectedResourceId={selectedResource?.id ?? null}
              selectedHubKey={selectedHub?.key ?? null}
              onSelectResource={(r) => {
                setSelectedHub(null);
                setSelectedResource(r);
              }}
              onSelectHub={(hub) => {
                setSelectedResource(null);
                setSelectedHub(hub);
              }}
              fillHeight
            />
          </div>

          <div className="lg:col-span-4 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs max-h-[540px] lg:max-h-none lg:h-full">
            {selectedResource ? (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedResource(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#173a5c]"
                  >
                    <span>←</span>
                    <span>กลับรายการทั้งหมด</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                      {CATEGORY_LABELS[selectedResource.category]}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedResource(null)}
                      aria-label="ปิดรายละเอียด"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 leading-snug">
                      {selectedResource.name}
                    </h3>
                    {selectedResource.spec && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {selectedResource.spec}
                      </p>
                    )}
                  </div>

                  {selectedResource.category === "water_source" ? (
                    <WaterLevelBox
                      resource={selectedResource}
                      onUpdated={load}
                      compact
                    />
                  ) : selectedResource.photo_data ? (
                    <img
                      src={selectedResource.photo_data}
                      alt={selectedResource.name}
                      className="h-36 w-full rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-400">
                      <span>📷</span>
                      <span>ยังไม่มีภาพถ่ายทรัพยากร</span>
                    </div>
                  )}

                  <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">สังกัดเจ้าของ</span>
                      <span className="text-right font-medium text-slate-900">
                        {selectedResource.owner_name}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">ตำแหน่ง</span>
                      <span className="text-right font-medium text-slate-800">
                        {selectedResource.current_location_label}
                      </span>
                    </div>
                  </div>

                  {(selectedResource.borrowed_issue_id ||
                    selectedResource.is_borrowed) && (
                    <div
                      className={`space-y-1.5 rounded-xl border p-3 text-xs ${
                        selectedResource.is_borrowed
                          ? "border-amber-200/90 bg-amber-50/70 text-amber-950"
                          : "border-sky-200/90 bg-sky-50/70 text-sky-950"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <IconMapPin
                            size={13}
                            className={
                              selectedResource.is_borrowed
                                ? "text-amber-700"
                                : "text-sky-700"
                            }
                          />
                          <span>
                            {selectedResource.is_borrowed
                              ? "ถูกยืมไปช่วยจุดแจ้งเหตุ"
                              : "กำลังปฏิบัติงานที่จุดแจ้งเหตุ"}
                          </span>
                        </span>
                        {selectedResource.is_overdue && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            <IconClock size={10} />
                            เกินกำหนดคืน
                          </span>
                        )}
                      </div>
                      {selectedResource.borrowed_issue_title && (
                        <div className="font-semibold text-slate-900">
                          {selectedResource.borrowed_issue_title}
                        </div>
                      )}
                      {selectedResource.is_borrowed &&
                        selectedResource.borrowed_by_org && (
                          <div className="text-[11px] text-amber-900">
                            หน่วยงานผู้ยืม:{" "}
                            <span className="font-medium">
                              {selectedResource.borrowed_by_org}
                            </span>
                          </div>
                        )}
                      {selectedResource.expected_return_at && (
                        <div className="text-[11px] text-slate-600">
                          กำหนดคืน:{" "}
                          <span className="font-medium text-slate-800">
                            {new Date(
                              selectedResource.expected_return_at,
                            ).toLocaleDateString("th-TH", {
                              day: "numeric",
                              month: "short",
                              year: "2-digit",
                            })}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedResource.can_manage &&
                    selectedResource.category !== "water_source" && (
                      <div className="space-y-2">
                        {selectedResource.is_borrowed ? (
                          <button
                            type="button"
                            disabled={busyId === selectedResource.id}
                            onClick={() => handleReturn(selectedResource)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <IconCheck size={14} />
                            <span>
                              ส่งคืนต้นสังกัด ({selectedResource.owner_name})
                            </span>
                          </button>
                        ) : selectedResource.status === "in_use" &&
                          selectedResource.borrowed_issue_id ? (
                          <button
                            type="button"
                            disabled={busyId === selectedResource.id}
                            onClick={() => handleReturn(selectedResource)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <IconCheck size={14} />
                            <span>เสร็จภารกิจ / กลับพร้อมใช้</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setBorrowItem(selectedResource)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-medium text-white hover:bg-amber-700"
                          >
                            <IconSwap size={14} />
                            <span>ส่งช่วยพื้นที่ / ให้ยืม</span>
                          </button>
                        )}
                      </div>
                    )}

                  {/* Recent Updates */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-800">
                      อัปเดตล่าสุด
                    </div>
                    {(historyMap[selectedResource.id] || []).length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">
                        ยังไม่มีประวัติการอัปเดตล่าสุด
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(historyMap[selectedResource.id] || [])
                          .slice(0, 6)
                          .map((h) => (
                            <div
                              key={h.id}
                              className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                            >
                              <div className="font-medium text-slate-800">
                                {h.note}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                {h.actor_name || "เจ้าหน้าที่"} ·{" "}
                                {new Date(h.created_at).toLocaleString("th-TH")}
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {selectedHub
                        ? `${selectedHub.label} (${selectedHub.resources.length})`
                        : section === "water_source"
                          ? `แหล่งน้ำบนแผนที่ (${activeItems.length})`
                          : `ทรัพยากรบนแผนที่ (${activeItems.length})`}
                    </div>
                    <div className="text-xs text-slate-500">
                      {selectedHub
                        ? `พร้อมใช้ ${selectedHub.availableCount} รายการ`
                        : "คลิกบนแผนที่หรือรายการเพื่อดูรายละเอียด"}
                    </div>
                  </div>
                  {selectedHub && (
                    <button
                      type="button"
                      onClick={() => setSelectedHub(null)}
                      className="shrink-0 text-xs font-medium text-[#0F2942] hover:underline"
                    >
                      ดูทั้งหมด
                    </button>
                  )}
                </div>

                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
                  {(() => {
                    const baseItems = selectedHub
                      ? selectedHub.resources
                      : activeItems;
                    const hubIds = new Set(baseItems.map((r) => r.id));
                    const lentOutFromHub = selectedHub
                      ? resources.filter((r) => {
                          if (!r.is_borrowed || hubIds.has(r.id)) return false;
                          if (selectedHub.subdistrictCode) {
                            return (
                              r.owner_subdistrict_code ===
                              selectedHub.subdistrictCode
                            );
                          }
                          return (
                            Boolean(selectedHub.districtCode) &&
                            !r.owner_subdistrict_code &&
                            r.owner_district_code === selectedHub.districtCode
                          );
                        })
                      : [];

                    if (baseItems.length === 0 && lentOutFromHub.length === 0) {
                      return (
                        <div className="p-8 text-center text-sm text-slate-400">
                          ไม่พบรายการบนแผนที่ในหมวดนี้
                        </div>
                      );
                    }

                    return (
                      <>
                        {baseItems.map((r) => {
                          const rel = getRelation(r);
                          const isWater = r.category === "water_source";
                          const pct = r.water_percent ?? null;

                          let cardTone =
                            "border-slate-200/80 border-l-slate-400 bg-slate-50/70 hover:bg-slate-100/70";
                          let boxTone = "bg-slate-600 text-white";

                          if (isWater) {
                            if (pct !== null && pct < 20) {
                              cardTone =
                                "border-red-200/80 border-l-red-600 bg-red-50/70 hover:bg-red-50";
                              boxTone = "bg-red-600 text-white";
                            } else if (pct !== null && pct < 50) {
                              cardTone =
                                "border-amber-200/80 border-l-amber-500 bg-amber-50/70 hover:bg-amber-50";
                              boxTone = "bg-amber-500 text-white";
                            } else {
                              cardTone =
                                "border-sky-200/80 border-l-sky-600 bg-sky-50/60 hover:bg-sky-50";
                              boxTone = "bg-sky-600 text-white";
                            }
                          } else if (r.is_overdue) {
                            cardTone =
                              "border-red-200/80 border-l-red-600 bg-red-50/70 hover:bg-red-50";
                            boxTone = "bg-red-600 text-white";
                          } else if (r.status === "available") {
                            cardTone =
                              "border-emerald-200/80 border-l-emerald-600 bg-emerald-50/50 hover:bg-emerald-50/80";
                            boxTone = "bg-emerald-600 text-white";
                          } else if (r.status === "borrowed") {
                            cardTone =
                              "border-amber-200/80 border-l-amber-500 bg-amber-50/70 hover:bg-amber-50";
                            boxTone = "bg-amber-600 text-white";
                          } else if (r.status === "in_use") {
                            cardTone =
                              "border-sky-200/80 border-l-sky-600 bg-sky-50/60 hover:bg-sky-50";
                            boxTone = "bg-sky-600 text-white";
                          }

                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => setSelectedResource(r)}
                              className={`flex w-full items-center gap-3 rounded-xl border border-l-4 p-2.5 text-left transition ${cardTone}`}
                            >
                              {/* Prominent Left Status / Water Block */}
                              <div
                                className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-lg shadow-xs ${boxTone}`}
                              >
                                {isWater ? (
                                  pct !== null ? (
                                    <>
                                      <span className="text-base font-bold leading-none tabular-nums">
                                        {pct}%
                                      </span>
                                      <span className="mt-0.5 text-[9px] font-medium opacity-95">
                                        น้ำเหลือ
                                      </span>
                                    </>
                                  ) : (
                                    <IconDroplet size={18} />
                                  )
                                ) : r.status === "borrowed" ? (
                                  <>
                                    <IconSwap size={16} />
                                    <span className="mt-0.5 text-[9px] font-medium opacity-95">
                                      {r.is_overdue ? "เกินกำหนด" : "ข้ามเขต"}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <IconTruck size={16} />
                                    <span className="mt-0.5 text-[9px] font-medium opacity-95">
                                      {r.status === "available"
                                        ? "พร้อมใช้"
                                        : r.status === "in_use"
                                          ? "กำลังใช้"
                                          : "ซ่อมบำรุง"}
                                    </span>
                                  </>
                                )}
                              </div>

                              {/* Details */}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-xs font-semibold text-slate-900 truncate">
                                    {r.name}
                                  </span>
                                  {rel === "borrowed_in" && (
                                    <span className="shrink-0 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 ring-1 ring-indigo-200">
                                      ยืมเข้ามาช่วย
                                    </span>
                                  )}
                                  {rel === "lent_out" && (
                                    <span className="shrink-0 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-300">
                                      ให้ยืมออก
                                    </span>
                                  )}
                                  {rel === "own_home" && (
                                    <span className="shrink-0 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 ring-1 ring-sky-200">
                                      ของสังกัดฉัน
                                    </span>
                                  )}
                                </div>

                                <div className="mt-0.5 text-[11px] text-slate-600 truncate">
                                  {r.owner_name}
                                  {isWater &&
                                  r.water_current_m3 !== null &&
                                  r.water_current_m3 !== undefined
                                    ? ` · ${Number(r.water_current_m3).toLocaleString()} ลบ.ม.`
                                    : !isWater
                                      ? ` · ${CATEGORY_LABELS[r.category]}`
                                      : ""}
                                </div>

                                {r.borrowed_issue_title && (
                                  <div className="mt-1 flex items-center gap-1">
                                    <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-200 truncate">
                                      <IconMapPin
                                        size={10}
                                        className="shrink-0"
                                      />
                                      <span className="truncate">
                                        ช่วยจุด: {r.borrowed_issue_title}
                                      </span>
                                    </span>
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}

                        {lentOutFromHub.length > 0 && (
                          <div className="mt-2 space-y-2 rounded-xl border border-amber-200/90 bg-amber-50/50 p-2.5">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                              <IconSwap size={13} className="text-amber-700" />
                              <span>
                                ให้พื้นที่อื่นยืมออก ({lentOutFromHub.length})
                              </span>
                            </div>
                            {lentOutFromHub.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelectedResource(r)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-100 bg-white p-2.5 text-left text-xs hover:bg-amber-50/40"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">
                                    {r.name}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-amber-900 truncate">
                                    → ช่วยอยู่ที่: {r.current_location_label}
                                  </div>
                                </div>
                                <span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                                  ให้ยืมออก
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* LIST / TABLE VIEW MODE — EQUIPMENT */}
      {viewMode === "list" && section === "equipment" && (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">ทรัพยากร / ประเภท</th>
                  <th className="px-4 py-3">สังกัดเจ้าของ</th>
                  <th className="px-4 py-3">ตำแหน่งปัจจุบัน / การใช้งาน</th>
                  <th className="whitespace-nowrap px-4 py-3">สถานะ</th>
                  <th className="whitespace-nowrap px-4 py-3">ผู้ดูแล (โทร)</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {visibleEquipment.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-sm text-slate-400"
                    >
                      ไม่พบทรัพยากรในหมวดนี้
                    </td>
                  </tr>
                ) : (
                  visibleEquipment.map((r) => {
                    const meta = RESOURCE_STATUS_META[r.status];
                    const rel = getRelation(r);
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setDetailModalResource(r)}
                        className="cursor-pointer transition hover:bg-slate-50/70"
                      >
                        <td className="max-w-[260px] px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {CATEGORY_LABELS[r.category]}
                            </span>
                            {rel === "own_home" && (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 ring-1 ring-sky-200">
                                ของสังกัดฉัน
                              </span>
                            )}
                            {rel === "borrowed_in" && (
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-900 ring-1 ring-indigo-200">
                                ยืมเข้ามาช่วยในเขต
                              </span>
                            )}
                            {rel === "lent_out" && (
                              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-300">
                                ให้พื้นที่อื่นยืมออก
                              </span>
                            )}
                            {r.is_overdue && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                <IconClock size={10} />
                                เกินกำหนดคืน
                              </span>
                            )}
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {r.name}
                          </div>
                          {r.spec && (
                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {r.spec}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-slate-900">
                            {r.owner_name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {OWNER_LEVEL_LABELS[r.owner_level]}
                          </div>
                        </td>

                        <td className="max-w-[260px] px-4 py-3 align-top">
                          <div className="font-medium text-slate-800">
                            {r.current_location_label}
                          </div>
                          {(r.borrowed_issue_title || r.is_borrowed) && (
                            <div
                              className={`mt-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                                r.is_borrowed
                                  ? "border-amber-200 bg-amber-50/80 text-amber-950"
                                  : "border-sky-200 bg-sky-50/80 text-sky-950"
                              }`}
                            >
                              {r.borrowed_issue_title && (
                                <div className="flex items-start gap-1 font-semibold">
                                  <IconMapPin
                                    size={11}
                                    className="mt-0.5 shrink-0"
                                  />
                                  <span className="line-clamp-2">
                                    {r.borrowed_issue_title}
                                  </span>
                                </div>
                              )}
                              {r.is_borrowed && r.borrowed_by_org && (
                                <div className="mt-0.5 text-[10px] text-amber-900">
                                  ยืมโดย: {r.borrowed_by_org}
                                  {r.expected_return_at
                                    ? ` · คืน ${new Date(r.expected_return_at).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`
                                    : ""}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.bg} ${meta.text}`}
                          >
                            {meta.label}
                          </span>
                        </td>

                        <td
                          className="whitespace-nowrap px-4 py-3 align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {r.owner_contact_phone || r.owner_contact_line_id ? (
                            <div className="space-y-1">
                              {r.owner_contact_name && (
                                <div className="max-w-[160px] truncate text-[11px] font-medium text-slate-700">
                                  {r.owner_contact_name}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-1">
                                {r.owner_contact_phone && (
                                  <a
                                    href={`tel:${r.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-[#0F2942] hover:bg-[#0F2942] hover:text-white transition"
                                  >
                                    <IconPhone size={11} />
                                    <span>{r.owner_contact_phone}</span>
                                  </a>
                                )}
                                {r.owner_contact_line_id && (
                                  <a
                                    href={`https://line.me/ti/p/~${encodeURIComponent(r.owner_contact_line_id.replace(/^@/, ""))}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2 py-0.5 text-[10px] font-semibold text-[#048C3C] ring-1 ring-[#06C755]/25 hover:bg-[#06C755] hover:text-white transition"
                                  >
                                    LINE: {r.owner_contact_line_id}
                                  </a>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td
                          className="whitespace-nowrap px-4 py-3 align-top text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {r.can_manage && (
                              <>
                                {!r.is_borrowed && (
                                  <select
                                    value={r.status}
                                    disabled={busyId === r.id}
                                    onChange={(e) =>
                                      handleQuickStatus(
                                        r,
                                        e.target.value as ResourceStatus,
                                      )
                                    }
                                    aria-label="เปลี่ยนสถานะ"
                                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                                  >
                                    <option value="available">พร้อมใช้</option>
                                    <option value="in_use">ใช้งานในพื้นที่</option>
                                    <option value="maintenance">ซ่อมบำรุง</option>
                                  </select>
                                )}

                                {r.is_borrowed ? (
                                  <button
                                    type="button"
                                    disabled={busyId === r.id}
                                    onClick={() => handleReturn(r)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700"
                                  >
                                    <IconCheck size={12} />
                                    <span>ส่งคืนต้นสังกัด</span>
                                  </button>
                                ) : r.status === "in_use" &&
                                  r.borrowed_issue_id ? (
                                  <button
                                    type="button"
                                    disabled={busyId === r.id}
                                    onClick={() => handleReturn(r)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700"
                                  >
                                    <IconCheck size={12} />
                                    <span>เสร็จภารกิจ</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setBorrowItem(r)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                                  >
                                    <IconSwap size={12} />
                                    <span>ส่งช่วย / ให้ยืม</span>
                                  </button>
                                )}
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => setDetailModalResource(r)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                            >
                              ประวัติ
                            </button>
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

      {/* LIST / TABLE VIEW MODE — WATER SOURCES */}
      {viewMode === "list" && section === "water_source" && (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">ชื่อแหล่งน้ำ</th>
                  <th className="px-4 py-3">สังกัด / ตำแหน่ง</th>
                  <th className="px-4 py-3">ปริมาณน้ำคงเหลือ</th>
                  <th className="whitespace-nowrap px-4 py-3">อัปเดตล่าสุด</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {allWaterSources.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-sm text-slate-400"
                    >
                      ไม่พบแหล่งน้ำในเขตพื้นที่นี้
                    </td>
                  </tr>
                ) : (
                  allWaterSources.map((r) => {
                    const pct = r.water_percent ?? null;
                    const barColor =
                      pct !== null && pct < 20
                        ? "bg-red-600"
                        : pct !== null && pct < 50
                          ? "bg-amber-500"
                          : "bg-sky-600";
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setDetailModalResource(r)}
                        className="cursor-pointer transition hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-2.5">
                            {r.photo_data ? (
                              <img
                                src={r.photo_data}
                                alt={r.name}
                                className="h-10 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                                <IconDroplet size={18} />
                              </div>
                            )}
                            <div>
                              <div className="font-semibold text-slate-900">
                                {r.name}
                              </div>
                              {r.spec && (
                                <div className="text-[11px] text-slate-500">
                                  {r.spec}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-slate-800">
                            {r.owner_name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {r.current_location_label}
                          </div>
                        </td>

                        <td className="min-w-[200px] px-4 py-3 align-top">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-bold tabular-nums text-slate-900">
                              {r.water_current_m3 !== null &&
                              r.water_current_m3 !== undefined
                                ? `${Number(r.water_current_m3).toLocaleString()} ลบ.ม.`
                                : "ยังไม่ระบุ"}
                            </span>
                            {pct !== null && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  pct < 20
                                    ? "bg-red-50 text-red-700"
                                    : pct < 50
                                      ? "bg-amber-50 text-amber-800"
                                      : "bg-sky-50 text-sky-800"
                                }`}
                              >
                                {pct}%
                              </span>
                            )}
                          </div>
                          {pct !== null && (
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          )}
                          {r.water_capacity_m3 ? (
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              ความจุ {Number(r.water_capacity_m3).toLocaleString()} ลบ.ม.
                            </div>
                          ) : null}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 align-top text-[11px] text-slate-500">
                          {new Date(r.updated_at).toLocaleDateString("th-TH", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() => setDetailModalResource(r)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#173a5c]"
                          >
                            <IconDroplet size={12} />
                            <span>
                              {r.can_manage
                                ? "อัปเดตน้ำ / ดูรูป"
                                : "ดูรายละเอียด"}
                            </span>
                          </button>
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

      {/* Resource / Water Source Detail & History Modal */}
      {detailModalResource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs"
          onClick={() => setDetailModalResource(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {CATEGORY_LABELS[detailModalResource.category]}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${RESOURCE_STATUS_META[detailModalResource.status].bg} ${RESOURCE_STATUS_META[detailModalResource.status].text}`}
                  >
                    {RESOURCE_STATUS_META[detailModalResource.status].label}
                  </span>
                  {detailModalResource.is_overdue && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      <IconClock size={10} />
                      เกินกำหนดคืน
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  {detailModalResource.name}
                </h3>
                {detailModalResource.spec && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {detailModalResource.spec}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailModalResource(null)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {detailModalResource.category === "water_source" ? (
                <WaterLevelBox
                  resource={detailModalResource}
                  onUpdated={load}
                />
              ) : detailModalResource.photo_data ? (
                <img
                  src={detailModalResource.photo_data}
                  alt={detailModalResource.name}
                  className="max-h-52 w-full rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-400">
                  <span>📷</span>
                  <span>ยังไม่มีภาพถ่ายทรัพยากร</span>
                </div>
              )}

              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">สังกัดเจ้าของ</span>
                  <span className="text-right font-medium text-slate-900">
                    {detailModalResource.owner_name} (
                    {OWNER_LEVEL_LABELS[detailModalResource.owner_level]})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ตำแหน่งปัจจุบัน</span>
                  <span className="text-right font-medium text-slate-800">
                    {detailModalResource.current_location_label}
                  </span>
                </div>
                {detailModalResource.notes && (
                  <div className="border-t border-slate-200/70 pt-1.5 text-slate-600">
                    หมายเหตุ: {detailModalResource.notes}
                  </div>
                )}
              </div>

              {(detailModalResource.borrowed_issue_id ||
                detailModalResource.is_borrowed) && (
                <div
                  className={`space-y-1 rounded-xl border p-3 text-xs ${
                    detailModalResource.is_borrowed
                      ? "border-amber-200/90 bg-amber-50/70 text-amber-950"
                      : "border-sky-200/90 bg-sky-50/70 text-sky-950"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <IconMapPin
                      size={13}
                      className={
                        detailModalResource.is_borrowed
                          ? "text-amber-700"
                          : "text-sky-700"
                      }
                    />
                    <span>
                      {detailModalResource.is_borrowed
                        ? "ถูกยืมไปช่วยจุดแจ้งเหตุ"
                        : "กำลังปฏิบัติงานที่จุดแจ้งเหตุ"}
                    </span>
                  </div>
                  {detailModalResource.borrowed_issue_title && (
                    <div className="font-semibold text-slate-900">
                      {detailModalResource.borrowed_issue_title}
                    </div>
                  )}
                  {detailModalResource.is_borrowed &&
                    detailModalResource.borrowed_by_org && (
                      <div className="text-[11px] text-amber-900">
                        หน่วยงานผู้ยืม:{" "}
                        <span className="font-medium">
                          {detailModalResource.borrowed_by_org}
                        </span>
                      </div>
                    )}
                  {detailModalResource.expected_return_at && (
                    <div className="text-[11px] text-slate-600">
                      กำหนดคืน:{" "}
                      <span className="font-medium text-slate-800">
                        {new Date(
                          detailModalResource.expected_return_at,
                        ).toLocaleDateString("th-TH", {
                          day: "numeric",
                          month: "short",
                          year: "2-digit",
                        })}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {(detailModalResource.owner_contact_phone ||
                detailModalResource.owner_contact_line_id) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="text-[10px] text-slate-500">
                      ผู้ดูแลต้นสังกัด
                    </div>
                    <div className="font-semibold text-slate-900">
                      {detailModalResource.owner_contact_name ||
                        detailModalResource.owner_name}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {detailModalResource.owner_contact_phone && (
                      <a
                        href={`tel:${detailModalResource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#173a5c]"
                      >
                        <IconPhone size={12} />
                        <span>{detailModalResource.owner_contact_phone}</span>
                      </a>
                    )}
                    {detailModalResource.owner_contact_line_id && (
                      <a
                        href={`https://line.me/ti/p/~${encodeURIComponent(detailModalResource.owner_contact_line_id.replace(/^@/, ""))}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2.5 py-1.5 text-xs font-semibold text-[#048C3C] ring-1 ring-[#06C755]/30 hover:bg-[#06C755] hover:text-white transition"
                      >
                        LINE: {detailModalResource.owner_contact_line_id}
                      </a>
                    )}
                  </div>
                </div>
              )}

              {detailModalResource.can_manage &&
                detailModalResource.category !== "water_source" && (
                  <div className="flex flex-wrap gap-2">
                    {detailModalResource.is_borrowed ? (
                      <button
                        type="button"
                        disabled={busyId === detailModalResource.id}
                        onClick={() => handleReturn(detailModalResource)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <IconCheck size={14} />
                        <span>
                          ส่งคืนต้นสังกัด ({detailModalResource.owner_name})
                        </span>
                      </button>
                    ) : detailModalResource.status === "in_use" &&
                      detailModalResource.borrowed_issue_id ? (
                      <button
                        type="button"
                        disabled={busyId === detailModalResource.id}
                        onClick={() => handleReturn(detailModalResource)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <IconCheck size={14} />
                        <span>เสร็จภารกิจ / กลับพร้อมใช้</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const target = detailModalResource;
                          setDetailModalResource(null);
                          setBorrowItem(target);
                        }}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <IconSwap size={14} />
                        <span>ส่งช่วยพื้นที่ / ให้ยืม</span>
                      </button>
                    )}
                  </div>
                )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  ประวัติการอัปเดตและเคลื่อนย้ายล่าสุด
                </div>
                {(historyMap[detailModalResource.id] || []).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                    ยังไม่มีประวัติการอัปเดต
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(historyMap[detailModalResource.id] || [])
                      .slice(0, 10)
                      .map((h) => (
                        <div
                          key={h.id}
                          className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                        >
                          <div className="font-medium text-slate-800">
                            {h.note}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {h.actor_name || "เจ้าหน้าที่"} ·{" "}
                            {new Date(h.created_at).toLocaleString("th-TH")}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Resource Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  เพิ่มทรัพยากรใหม่ในสังกัด
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  สังกัดเจ้าของ: {user?.organization}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            {addError && (
              <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">
                {addError}
              </div>
            )}
            <form onSubmit={handleCreateResource} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  ประเภททรัพยากร
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => {
                    const c = e.target.value as ResourceCategory;
                    setNewCategory(c);
                    setNewKind(CATEGORY_LABELS[c]);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                >
                  <option value="water_source">
                    แหล่งน้ำ / บ่อบาดาล / ประปา
                  </option>
                  <option value="pump">เครื่องสูบน้ำ</option>
                  <option value="vehicle">รถบรรทุกน้ำ / ยานพาหนะ</option>
                  <option value="machine">เครื่องจักรกล (รถขุด/แบคโฮ)</option>
                  <option value="other">อุปกรณ์อื่นๆ</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  ชื่อทรัพยากร
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="เช่น รถบรรทุกน้ำ 6,000 ลิตร (อบต.ดงเค็ง)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              {newCategory === "water_source" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      ความจุทั้งหมด (ลบ.ม.)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newCapacityM3}
                      onChange={(e) => setNewCapacityM3(e.target.value)}
                      placeholder="เช่น 45000"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      น้ำคงเหลือโดยประมาณ (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={newPercent}
                      onChange={(e) => setNewPercent(e.target.value)}
                      placeholder="0–100"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  รายละเอียด / ความจุ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={newSpec}
                  onChange={(e) => setNewSpec(e.target.value)}
                  placeholder="เช่น ความจุ 6,000 ลิตร พร้อมสายส่ง 100 เมตร"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    ผู้ดูแล / ผู้ติดต่อ (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder={user?.fullName || "เช่น นายสมชาย (คนขับรถ)"}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    เบอร์โทรผู้ดูแล (ไม่บังคับ)
                  </label>
                  <input
                    type="tel"
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    placeholder={user?.phone || "เช่น 08x-xxx-xxxx"}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  LINE ID ผู้ดูแล (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={newContactLineId}
                  onChange={(e) => setNewContactLineId(e.target.value)}
                  placeholder={user?.lineId || "เช่น somchai.kk"}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 truncate">
                    {newGpsText || "ตำแหน่งที่ตั้งบนแผนที่ (แตะหรือลากหมุดเพื่อปรับ)"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!navigator.geolocation) {
                        setNewGpsText("อุปกรณ์ไม่รองรับ GPS");
                        return;
                      }
                      setNewGpsText("กำลังดึงพิกัด GPS...");
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          setNewLat(Number(pos.coords.latitude.toFixed(6)));
                          setNewLng(Number(pos.coords.longitude.toFixed(6)));
                          setNewGpsText("บันทึกพิกัด GPS แล้ว ✓");
                        },
                        () => setNewGpsText("ไม่สามารถดึง GPS ได้ (แตะบนแผนที่ได้)"),
                        { timeout: 8000 },
                      );
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700"
                  >
                    <IconMapPin size={12} />
                    <span>ใช้ GPS</span>
                  </button>
                </div>
                <LocationPickerMap
                  latitude={newLat}
                  longitude={newLng}
                  onChange={(nextLat, nextLng) => {
                    setNewLat(nextLat);
                    setNewLng(nextLng);
                    setNewGpsText("ปรับพิกัดบนแผนที่เรียบร้อย ✓");
                  }}
                  heightClass="h-40"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F2942] px-5 py-2 text-xs font-medium text-white"
                >
                  บันทึกทรัพยากร
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {borrowItem && (
        <BorrowResourceModal
          resource={borrowItem}
          issues={issues}
          onClose={() => setBorrowItem(null)}
          onSuccess={load}
        />
      )}

      {showImportModal && (
        <ImportResourcesModal
          onClose={() => setShowImportModal(false)}
          onImported={() => {
            load();
          }}
        />
      )}
    </div>
  );
}
