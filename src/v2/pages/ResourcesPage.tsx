import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { DroughtMap, type ResourceHub } from "../components/DroughtMap";
import { WaterLevelBox } from "../components/WaterLevelBox";
import {
  IconCheck,
  IconClock,
  IconList,
  IconMap,
  IconPhone,
  IconPlus,
  IconSearch,
  IconSwap,
} from "../components/Icons";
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

export function ResourcesPage() {
  const { user, canWrite } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [category, setCategory] = useState<string>("all");
  const [borrowedOnly, setBorrowedOnly] = useState(false);
  const [relationFilter, setRelationFilter] = useState<
    "all" | "own" | "borrowed_in" | "lent_out"
  >("all");
  const [search, setSearch] = useState("");
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [selectedResource, setSelectedResource] =
    useState<ResourceRecord | null>(null);
  const [selectedHub, setSelectedHub] = useState<ResourceHub | null>(null);
  const [showIssuesOnMap, setShowIssuesOnMap] = useState(false);
  const [showResourcesOnMap, setShowResourcesOnMap] = useState(true);
  const [borrowItem, setBorrowItem] = useState<ResourceRecord | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<
    Record<string, ResourceHistoryItem[]>
  >({});
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<ResourceCategory>("pump");
  const [newKind, setNewKind] = useState("เครื่องสูบน้ำ");
  const [newSpec, setNewSpec] = useState("");
  const [newCapacityM3, setNewCapacityM3] = useState("");
  const [newPercent, setNewPercent] = useState("60");
  const [addError, setAddError] = useState("");

  const load = useCallback(async () => {
    const [resRes, issRes] = await Promise.all([
      api.getResources({
        category,
        borrowedOnly,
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
  }, [category, borrowedOnly, scope, search]);

  useEffect(() => {
    load();
  }, [load]);

  // Auto-load recent updates timeline whenever a resource / water source is selected
  useEffect(() => {
    if (!selectedResource) return;
    api
      .getResourceHistory(selectedResource.id)
      .then((res) =>
        setHistoryMap((prev) => ({
          ...prev,
          [selectedResource.id]: res.history,
        })),
      )
      .catch(() => {});
  }, [selectedResource?.id]);

  const toggleHistory = async (id: string) => {
    if (openHistoryId === id) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(id);
    if (!historyMap[id]) {
      const res = await api.getResourceHistory(id);
      setHistoryMap((prev) => ({ ...prev, [id]: res.history }));
    }
  };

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
        owner_district_code: user?.districtCode,
        owner_subdistrict_code: user?.subdistrictCode,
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
      setNewCapacityM3("");
      setNewPercent("60");
      setShowAdd(false);
      load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "เพิ่มทรัพยากรไม่สำเร็จ");
    }
  };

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

  const relationCounts = useMemo(() => {
    let own = 0;
    let borrowedIn = 0;
    let lentOut = 0;
    for (const r of resources) {
      const rel = getRelation(r);
      if (rel === "own_home") own++;
      else if (rel === "lent_out") {
        own++;
        lentOut++;
      } else if (rel === "borrowed_in") borrowedIn++;
    }
    return { all: resources.length, own, borrowedIn, lentOut };
  }, [resources, getRelation]);

  const visibleResources = useMemo(() => {
    if (!isLocal || scope !== "my_area" || relationFilter === "all") {
      return resources;
    }
    return resources.filter((r) => {
      const rel = getRelation(r);
      if (relationFilter === "own") return rel === "own_home" || rel === "lent_out";
      if (relationFilter === "borrowed_in") return rel === "borrowed_in";
      if (relationFilter === "lent_out") return rel === "lent_out";
      return true;
    });
  }, [resources, isLocal, scope, relationFilter, getRelation]);

  const overdueCount = visibleResources.filter((r) => r.is_overdue).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            ทรัพยากรและการยืมใช้งานข้ามพื้นที่
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            แสดงสังกัดเจ้าของ ตำแหน่งปัจจุบันบนแผนที่ และจัดการการยืม–คืนข้ามตำบลและอำเภอ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${viewMode === "map"
                ? "bg-[#0F2942] text-white"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              <IconMap size={14} />
              <span>แผนที่ + รายการ</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${viewMode === "list"
                ? "bg-[#0F2942] text-white"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              <IconList size={14} />
              <span>แบบรายการ</span>
            </button>
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#173a5c]"
            >
              <IconPlus size={15} />
              <span>เพิ่มทรัพยากร</span>
            </button>
          )}
        </div>
      </div>

      {overdueCount > 0 && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          <IconClock size={16} />
          <span>
            มีทรัพยากรที่ถูกยืมเกินกำหนดส่งคืน {overdueCount} รายการ — สามารถโทรติดตามต้นสังกัดหรือกดรับคืนได้ทันที
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "ทั้งหมด" },
            { id: "water_source", label: "แหล่งน้ำ" },
            { id: "pump", label: "เครื่องสูบน้ำ" },
            { id: "vehicle", label: "รถน้ำ / ยานพาหนะ" },
            { id: "machine", label: "เครื่องจักรกล" },
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${category === c.id
                ? "bg-[#0F2942] text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
            >
              {c.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setBorrowedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${borrowedOnly
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
          >
            <IconSwap size={13} />
            <span>เฉพาะที่ถูกยืม</span>
          </button>

          {isLocal && (
            <div className="ml-auto flex gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setScope("my_area");
                  setRelationFilter("all");
                }}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${scope === "my_area"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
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

        {isLocal && scope === "my_area" && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
            {(
              [
                {
                  id: "all",
                  label: "ทั้งหมดในเขต",
                  count: relationCounts.all,
                  tone: "bg-slate-100 text-slate-700",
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
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRelationFilter(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  relationFilter === t.id
                    ? "bg-[#0F2942] text-white"
                    : `${t.tone} hover:opacity-90`
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] font-bold ${
                    relationFilter === t.id
                      ? "bg-white/20 text-white"
                      : "bg-white/90 text-slate-700"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="relative">
          <IconSearch
            size={16}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อเครื่องจักร, รถน้ำ, แหล่งน้ำ, หรือหน่วยงานเจ้าของ..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-4 pl-10 text-sm focus:border-slate-400 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Resource Map Mode */}
      {viewMode === "map" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:h-[540px]">
          <div className="lg:col-span-8 lg:h-full">
            <DroughtMap
              issues={issues}
              resources={visibleResources}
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
          <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden flex min-h-0 flex-col max-h-[540px] lg:h-full">
            {selectedResource ? (
              <>
                <div className="shrink-0 border-b border-slate-100 bg-slate-50/70 px-4 py-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedResource(null)}
                    className="text-xs font-medium text-[#0F2942] hover:underline"
                  >
                    ← กลับรายการทั้งหมด
                  </button>
                  <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                    {CATEGORY_LABELS[selectedResource.category]}
                  </span>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3.5">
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

                  {selectedResource.category === "water_source" && (
                    <WaterLevelBox
                      resource={selectedResource}
                      onUpdated={load}
                      compact
                    />
                  )}

                  <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">สังกัดเจ้าของ</span>
                      <span className="font-medium text-slate-900 text-right">
                        {selectedResource.owner_name}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">ตำแหน่ง</span>
                      <span className="font-medium text-slate-800 text-right">
                        {selectedResource.current_location_label}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">อัปเดตล่าสุด</span>
                      <span className="text-slate-600 text-right">
                        {new Date(selectedResource.updated_at).toLocaleString(
                          "th-TH",
                        )}
                      </span>
                    </div>
                  </div>

                  {selectedResource.owner_contact_phone && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">
                          ผู้ดูแลต้นสังกัด
                        </div>
                        <div className="font-medium text-slate-900 truncate">
                          {selectedResource.owner_contact_name}
                        </div>
                      </div>
                      <a
                        href={`tel:${selectedResource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-xs font-medium text-white"
                      >
                        <IconPhone size={12} />
                        <span>{selectedResource.owner_contact_phone}</span>
                      </a>
                    </div>
                  )}

                  {/* Recent Updates Timeline */}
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
                <div className="shrink-0 border-b border-slate-100 px-4 py-3.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {selectedHub
                        ? `${selectedHub.label} (${selectedHub.resources.length})`
                        : `ทรัพยากรบนแผนที่ (${visibleResources.length})`}
                    </div>
                    <div className="text-xs text-slate-500">
                      {selectedHub
                        ? `พร้อมใช้ ${selectedHub.availableCount} รายการ`
                        : "คลิกศูนย์ทรัพยากรหรือแหล่งน้ำบนแผนที่เพื่อดูรายละเอียด"}
                    </div>
                  </div>
                  {selectedHub && (
                    <button
                      type="button"
                      onClick={() => setSelectedHub(null)}
                      className="text-xs font-medium text-[#0F2942] hover:underline shrink-0"
                    >
                      ดูทั้งหมด
                    </button>
                  )}
                </div>
                <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
                  {(selectedHub ? selectedHub.resources : visibleResources).map((r) => {
                    const meta = RESOURCE_STATUS_META[r.status];
                    const rel = getRelation(r);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedResource(r)}
                        className="w-full px-4 py-3 text-left transition hover:bg-slate-50/70"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-slate-900 line-clamp-1">
                            {r.name}
                          </span>
                          {r.category === "water_source" &&
                          r.water_percent !== null &&
                          r.water_percent !== undefined ? (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                r.water_percent < 20
                                  ? "bg-red-50 text-red-700"
                                  : r.water_percent < 50
                                    ? "bg-amber-50 text-amber-800"
                                    : "bg-sky-50 text-sky-800"
                              }`}
                            >
                              น้ำ {r.water_percent}%
                            </span>
                          ) : (
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.bg} ${meta.text}`}
                            >
                              {meta.label}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate">
                            เจ้าของ:{" "}
                            <span className="text-slate-700">{r.owner_name}</span>
                          </span>
                          {rel === "borrowed_in" && (
                            <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-800 ring-1 ring-indigo-200">
                              ยืมเข้ามาช่วย
                            </span>
                          )}
                          {rel === "lent_out" && (
                            <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-200">
                              ให้ยืมออก
                            </span>
                          )}
                          {rel === "own_home" && (
                            <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.2 text-[10px] font-semibold text-sky-800 ring-1 ring-sky-200">
                              ของสังกัดฉัน
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Resource Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {visibleResources.map((r) => {
          const meta = RESOURCE_STATUS_META[r.status];
          const rel = getRelation(r);
          const history = historyMap[r.id] || [];
          return (
            <div
              key={r.id}
              className={`flex flex-col justify-between gap-3.5 rounded-2xl border bg-white p-5 shadow-xs ${selectedResource?.id === r.id
                ? "border-[#0F2942] ring-1 ring-[#0F2942]/20"
                : "border-slate-200/80"
                }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {CATEGORY_LABELS[r.category]}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {OWNER_LEVEL_LABELS[r.owner_level]}
                      </span>
                      {rel === "own_home" && (
                        <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900 ring-1 ring-sky-200">
                          ของสังกัดฉัน
                        </span>
                      )}
                      {rel === "borrowed_in" && (
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-900 ring-1 ring-indigo-200">
                          ยืมเข้ามาช่วยในเขต
                        </span>
                      )}
                      {rel === "lent_out" && (
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300">
                          ให้พื้นที่อื่นยืมออก
                        </span>
                      )}
                      {r.is_overdue && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white">
                          <IconClock size={11} />
                          ครบกำหนดส่งคืน
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                      {r.name}
                    </h3>
                    {r.spec && (
                      <p className="text-xs text-slate-500">{r.spec}</p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.bg} ${meta.text}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {/* Water Source Volume Gauge OR Standard Ownership/Location */}
                {r.category === "water_source" && (
                  <WaterLevelBox resource={r} onUpdated={load} />
                )}

                {/* Ownership vs Current Location */}
                <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">สังกัดเจ้าของ</span>
                    <span className="font-medium text-slate-900 text-right">
                      {r.owner_name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">ตำแหน่งปัจจุบัน</span>
                    <span className="font-medium text-slate-800 text-right">
                      {r.current_location_label}
                    </span>
                  </div>
                  {r.is_borrowed && (
                    <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900 font-medium">
                      ถูกยืมใช้งานโดย: {r.borrowed_by_org}
                      {r.borrowed_issue_title
                        ? ` (${r.borrowed_issue_title})`
                        : ""}
                    </div>
                  )}
                  {!r.is_borrowed &&
                    r.status === "in_use" &&
                    r.borrowed_issue_title && (
                      <div className="mt-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-sky-900 font-medium">
                        กำลังปฏิบัติงานในพื้นที่: {r.borrowed_issue_title}
                      </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  {r.owner_contact_phone ? (
                    <a
                      href={`tel:${r.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <IconPhone size={13} className="text-slate-500" />
                      <span>โทรต้นสังกัด: {r.owner_contact_phone}</span>
                    </a>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => toggleHistory(r.id)}
                    className="text-xs font-medium text-[#0F2942] hover:underline"
                  >
                    {openHistoryId === r.id ? "ซ่อนประวัติ" : "ดูประวัติการยืมใช้"}
                  </button>
                </div>

                {openHistoryId === r.id && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs space-y-1.5">
                    {history.length === 0 ? (
                      <div className="text-slate-400">
                        ยังไม่มีประวัติการเคลื่อนย้าย
                      </div>
                    ) : (
                      history.slice(0, 5).map((h) => (
                        <div
                          key={h.id}
                          className="border-l-2 border-[#0F2942] pl-2.5 text-slate-700"
                        >
                          <div className="font-medium">{h.note}</div>
                          <div className="text-[11px] text-slate-400">
                            {h.actor_name || "เจ้าหน้าที่"} ·{" "}
                            {new Date(h.created_at).toLocaleString("th-TH")}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {r.can_manage && r.category !== "water_source" && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  {!r.is_borrowed && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { st: "available", label: "พร้อมใช้" },
                          { st: "in_use", label: "ใช้งานในพื้นที่" },
                          { st: "maintenance", label: "ซ่อมบำรุง" },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.st}
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => handleQuickStatus(r, btn.st)}
                          className={`rounded-lg py-2 text-xs font-medium transition ${r.status === btn.st
                            ? "bg-[#0F2942] text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {r.is_borrowed ? (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => handleReturn(r)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <IconCheck size={14} />
                      <span>ส่งคืนต้นสังกัด ({r.owner_name})</span>
                    </button>
                  ) : r.status === "in_use" && r.borrowed_issue_id ? (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => handleReturn(r)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <IconCheck size={14} />
                      <span>เสร็จภารกิจ / กลับพร้อมใช้</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setBorrowItem(r)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <IconSwap size={14} />
                      <span>ส่งช่วยพื้นที่ / ให้ยืมใช้งาน</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Resource Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                เพิ่มทรัพยากรใหม่ในสังกัด
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                สังกัดเจ้าของ: {user?.organization}
              </p>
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
                  <option value="water_source">แหล่งน้ำ / บ่อบาดาล / ประปา</option>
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
    </div>
  );
}
