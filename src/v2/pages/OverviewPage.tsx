import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import { DroughtMap, type ResourceHub } from "../components/DroughtMap";
import {
  IconAlert,
  IconCheck,
  IconClipboard,
  IconClock,
  IconMapPin,
  IconPhone,
  IconPlus,
  IconPrinter,
  IconSwap,
  IconTruck,
  IconUsers,
  IconX,
} from "../components/Icons";
import {
  ISSUE_STATUS_META,
  RESOURCE_STATUS_META,
  type DashboardSummary,
  type DroughtIssue,
  type ResourceRecord,
} from "../types";
import {
  findNearestAvailableResources,
  formatLineDailySummary,
} from "../utils/geo";

export function OverviewPage() {
  const { user, canWrite, boundaryText } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [showIssues, setShowIssues] = useState(true);
  const [showResolved, setShowResolved] = useState(false);
  const [showResources, setShowResources] = useState(true);
  const [selectedIssue, setSelectedIssue] = useState<DroughtIssue | null>(null);
  const [selectedResource, setSelectedResource] =
    useState<ResourceRecord | null>(null);
  const [selectedHub, setSelectedHub] = useState<ResourceHub | null>(null);
  const [showCreateIssue, setShowCreateIssue] = useState(false);
  const [borrowTarget, setBorrowTarget] = useState<{
    resource: ResourceRecord;
    issueId?: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, issRes, resRes] = await Promise.all([
        api.getSummary(scope),
        api.getIssues({ scope }),
        api.getResources({ scope: "all" }),
      ]);
      setSummary(sumRes);
      setIssues(issRes.issues);
      setResources(resRes.resources);
      setSelectedIssue((prev) =>
        prev ? issRes.issues.find((i) => i.id === prev.id) || null : null,
      );
      setSelectedResource((prev) =>
        prev ? resRes.resources.find((r) => r.id === prev.id) || null : null,
      );
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeIssues = issues.filter((i) => i.status !== "resolved");
  const resolvedCount = issues.length - activeIssues.length;
  const mapIssues = showResolved ? issues : activeIssues;
  const nearestForSelected = selectedIssue
    ? findNearestAvailableResources(selectedIssue, resources, 3)
    : [];

  const handleCopyLineSummary = async () => {
    const text = formatLineDailySummary(
      summary,
      issues,
      resources,
      scope === "my_area" ? boundaryText : "ทั้งจังหวัดขอนแก่น (26 อำเภอ)",
    );
    try {
      await navigator.clipboard.writeText(text);
      flash("คัดลอกสรุปรายงานแล้ว นำไปวางส่งในกลุ่ม LINE ได้ทันที");
    } catch {
      window.prompt("คัดลอกข้อความด้านล่างเพื่อส่งใน LINE:", text);
    }
  };

  const handleAdjustWaterDays = async (issue: DroughtIssue, delta: number) => {
    const nextDays = Math.max(0, issue.water_days_remaining + delta);
    await api.updateIssue(issue.id, {
      water_days_remaining: nextDays,
      note: `อัปเดตวันน้ำคงเหลือเป็น ${nextDays} วัน`,
    });
    flash(`อัปเดตวันน้ำคงเหลือเป็น ${nextDays} วันแล้ว`);
    loadAll();
  };

  const handleResolveIssue = async (issue: DroughtIssue) => {
    await api.updateIssue(issue.id, {
      status: "resolved",
      note: "ดำเนินการช่วยเหลือและแก้ไขปัญหาเรียบร้อยแล้ว",
    });
    flash("ปิดรายการแก้ไขเรียบร้อยแล้ว");
    loadAll();
  };

  const handleReturnResource = async (res: ResourceRecord) => {
    await api.returnResource(res.id);
    flash(`ส่งคืน "${res.name}" กลับต้นสังกัดเรียบร้อย`);
    loadAll();
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-3 text-sm font-medium text-white shadow-xl print:hidden">
          <IconCheck size={16} className="text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Clean Single-Row Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            ภาพรวมสถานการณ์ภัยแล้งและทรัพยากร
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            เลือกจุดแจ้งเหตุบนแผนที่เพื่อดูทรัพยากรใกล้ที่สุดและประสานเจ้าหน้าที่พื้นที่
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {isLocal && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setScope("my_area")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  scope === "my_area"
                    ? "bg-[#0F2942] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                เขตของฉัน
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  scope === "all"
                    ? "bg-[#0F2942] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                ทั้งจังหวัด
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyLineSummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <IconClipboard size={15} className="text-slate-500" />
            <span>คัดลอกสรุปส่ง LINE</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <IconPrinter size={15} className="text-slate-500" />
            <span>พิมพ์ A4</span>
          </button>

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowCreateIssue(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#173a5c]"
            >
              <IconPlus size={15} />
              <span>แจ้งปัญหาภัยแล้ง</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Unified Neutral Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              จุดแจ้งเหตุที่ต้องดูแล
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <IconAlert size={18} />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tabular-nums text-slate-900">
              {summary?.issues.active_issues ?? 0}
            </span>
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
              วิกฤต &lt;7 วัน: {summary?.issues.critical_issues ?? 0}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              ประชาชนที่ได้รับผลกระทบ
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <IconUsers size={18} />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-3xl font-semibold tabular-nums text-slate-900">
              {(summary?.issues.affected_people ?? 0).toLocaleString()}
            </span>
            <span className="text-sm text-slate-500">คน</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {(summary?.issues.affected_households ?? 0).toLocaleString()} ครัวเรือน ·{" "}
            <span className="font-medium text-red-600">
              เปราะบาง {summary?.issues.fragile_population ?? 0} คน
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              ทรัพยากรพร้อมใช้งานทันที
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <IconTruck size={18} />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums text-slate-900">
              {summary?.resources.available_resources ?? 0}
            </span>
            <span className="text-xs text-slate-500">
              จากทั้งหมด {summary?.resources.total_resources ?? 0} รายการ
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              ถูกยืมไปช่วยพื้นที่อื่น
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <IconSwap size={18} />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums text-slate-900">
              {summary?.resources.borrowed_resources ?? 0}
            </span>
            <span className="text-xs text-slate-500">รายการ (คงสังกัดเดิม)</span>
          </div>
        </div>
      </div>

      {/* Main Split: Map + Right Actionable Queue */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-3">
          {/* Map Layer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIssues((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  showIssues
                    ? "border-slate-300 bg-white text-slate-900 shadow-xs"
                    : "border-transparent bg-slate-200/60 text-slate-500"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-red-600" />
                <span>จุดแจ้งเหตุ ({activeIssues.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setShowResources((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  showResources
                    ? "border-slate-300 bg-white text-slate-900 shadow-xs"
                    : "border-transparent bg-slate-200/60 text-slate-500"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                <span>ทรัพยากร ({resources.length})</span>
              </button>
              {resolvedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowResolved((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    showResolved
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 shadow-xs"
                      : "border-transparent bg-slate-200/60 text-slate-500 hover:bg-slate-200"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>แสดงจุดที่แก้ไขแล้ว ({resolvedCount})</span>
                </button>
              )}
            </div>
            {loading && (
              <span className="text-xs text-slate-400">กำลังอัปเดตข้อมูล...</span>
            )}
          </div>

          <DroughtMap
            issues={mapIssues}
            resources={resources}
            showIssues={showIssues}
            showResources={showResources}
            selectedIssueId={selectedIssue?.id ?? null}
            selectedResourceId={selectedResource?.id ?? null}
            selectedHubKey={selectedHub?.key ?? null}
            onSelectIssue={(iss) => {
              setSelectedResource(null);
              setSelectedHub(null);
              setSelectedIssue(iss);
            }}
            onSelectResource={(res) => {
              setSelectedIssue(null);
              setSelectedHub(null);
              setSelectedResource(res);
            }}
            onSelectHub={(hub) => {
              setSelectedIssue(null);
              setSelectedResource(null);
              setSelectedHub(hub);
            }}
            heightClass="h-[560px]"
          />
        </div>

        {/* Right Side Panel */}
        <div className="lg:col-span-4 space-y-4">
          {selectedIssue && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ISSUE_STATUS_META[selectedIssue.status].bg} ${ISSUE_STATUS_META[selectedIssue.status].text}`}
                  >
                    {ISSUE_STATUS_META[selectedIssue.status].label}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-slate-900 leading-snug">
                    {selectedIssue.title}
                  </h3>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <IconMapPin size={13} />
                    <span>
                      {selectedIssue.subdistrict_name} อ.
                      {selectedIssue.district_name}
                      {selectedIssue.village_name
                        ? ` · ${selectedIssue.village_name}`
                        : ""}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedIssue(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <IconX size={16} />
                </button>
              </div>

              {selectedIssue.photo_data && (
                <img
                  src={selectedIssue.photo_data}
                  alt="ภาพถ่ายพื้นที่ภัยแล้ง"
                  className="h-36 w-full rounded-xl object-cover border border-slate-200"
                />
              )}

              {/* Water & Impact Metrics */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-red-50/70 p-3 text-center">
                  <div className="flex items-center justify-center gap-2">
                    {selectedIssue.can_manage &&
                      selectedIssue.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => handleAdjustWaterDays(selectedIssue, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-sm font-semibold text-red-700 shadow-xs hover:bg-red-100"
                        >
                          −
                        </button>
                      )}
                    <span className="text-xl font-semibold tabular-nums text-red-700">
                      {selectedIssue.water_days_remaining} วัน
                    </span>
                    {selectedIssue.can_manage &&
                      selectedIssue.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => handleAdjustWaterDays(selectedIssue, 1)}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-sm font-semibold text-red-700 shadow-xs hover:bg-red-100"
                        >
                          +
                        </button>
                      )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-red-700/80">
                    น้ำคงเหลือ
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 text-center">
                  <div className="text-xl font-semibold tabular-nums text-slate-900">
                    {selectedIssue.affected_households}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    ครัวเรือน ({selectedIssue.affected_people} คน · เปราะบาง{" "}
                    {selectedIssue.fragile_population})
                  </div>
                </div>
              </div>

              {/* Reporter Contact Strip */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">ผู้รายงานพื้นที่</div>
                  <div className="font-medium text-slate-900 truncate">
                    {selectedIssue.reporter_name}
                  </div>
                </div>
                {selectedIssue.reporter_phone && (
                  <a
                    href={`tel:${selectedIssue.reporter_phone.replace(/[^0-9+]/g, "")}`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173a5c]"
                  >
                    <IconPhone size={13} />
                    <span>{selectedIssue.reporter_phone}</span>
                  </a>
                )}
              </div>

              {/* Nearest Available Resources by Distance */}
              {selectedIssue.status !== "resolved" &&
                nearestForSelected.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3">
                    <div className="text-xs font-semibold text-emerald-900">
                      ทรัพยากรพร้อมใช้ที่ใกล้ที่สุด (เรียงตามระยะทาง)
                    </div>
                    {nearestForSelected.map(({ resource, distanceKm }) => (
                      <div
                        key={resource.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-white p-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 truncate">
                            {resource.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            ห่าง{" "}
                            <span className="font-semibold text-emerald-700">
                              ~{distanceKm} กม.
                            </span>{" "}
                            · {resource.owner_name}
                          </div>
                        </div>
                        {canWrite && resource.can_manage ? (
                          <button
                            type="button"
                            onClick={() =>
                              setBorrowTarget({
                                resource,
                                issueId: selectedIssue.id,
                              })
                            }
                            className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-amber-700"
                          >
                            ส่งช่วย
                          </button>
                        ) : (
                          resource.owner_contact_phone && (
                            <a
                              href={`tel:${resource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-[11px] font-medium text-white"
                            >
                              <IconPhone size={12} />
                              <span>โทรขอ</span>
                            </a>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                )}

              {selectedIssue.can_manage &&
                selectedIssue.status !== "resolved" && (
                  <button
                    type="button"
                    onClick={() => handleResolveIssue(selectedIssue)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white transition hover:bg-emerald-700"
                  >
                    <IconCheck size={15} />
                    <span>ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว</span>
                  </button>
                )}
            </div>
          )}

          {selectedHub && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                    ศูนย์ทรัพยากรประจำพื้นที่
                  </span>
                  <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                    {selectedHub.label}
                  </h3>
                  <p className="text-xs text-slate-500">
                    พร้อมใช้ {selectedHub.availableCount} · ใช้งานอยู่{" "}
                    {selectedHub.inUseCount} · ยืมเข้ามา{" "}
                    {selectedHub.borrowedInCount} (ทั้งหมด{" "}
                    {selectedHub.resources.length} รายการ)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHub(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <IconX size={16} />
                </button>
              </div>

              <div className="divide-y divide-slate-100 max-h-[260px] overflow-y-auto rounded-xl border border-slate-100">
                {selectedHub.resources.map((r) => {
                  const meta = RESOURCE_STATUS_META[r.status];
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 p-2.5 text-xs hover:bg-slate-50"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedHub(null);
                          setSelectedResource(r);
                        }}
                        className="min-w-0 text-left"
                      >
                        <div className="font-medium text-slate-900 truncate">
                          {r.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          เจ้าของ: {r.owner_name}
                        </div>
                      </button>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.bg} ${meta.text}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {selectedResource && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${RESOURCE_STATUS_META[selectedResource.status].bg} ${RESOURCE_STATUS_META[selectedResource.status].text}`}
                    >
                      {RESOURCE_STATUS_META[selectedResource.status].label}
                    </span>
                    {selectedResource.is_overdue && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white">
                        <IconClock size={11} />
                        ครบกำหนดคืน
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-slate-900">
                    {selectedResource.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedResource(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <IconX size={16} />
                </button>
              </div>

              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">สังกัดเจ้าของ</span>
                  <span className="font-medium text-slate-900 text-right">
                    {selectedResource.owner_name}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ตำแหน่งปัจจุบัน</span>
                  <span className="font-medium text-slate-900 text-right">
                    {selectedResource.current_location_label}
                  </span>
                </div>
                {selectedResource.is_borrowed && (
                  <div className="pt-1 text-amber-800 font-medium">
                    ถูกยืมใช้งานโดย: {selectedResource.borrowed_by_org}
                  </div>
                )}
              </div>

              {selectedResource.owner_contact_phone && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500">ผู้ดูแลต้นสังกัด</div>
                    <div className="font-medium text-slate-900 truncate">
                      {selectedResource.owner_contact_name}
                    </div>
                  </div>
                  <a
                    href={`tel:${selectedResource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    <IconPhone size={13} />
                    <span>{selectedResource.owner_contact_phone}</span>
                  </a>
                </div>
              )}

              {selectedResource.can_manage &&
                (selectedResource.is_borrowed ? (
                  <button
                    type="button"
                    onClick={() => handleReturnResource(selectedResource)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <IconCheck size={15} />
                    <span>ส่งคืนต้นสังกัด ({selectedResource.owner_name})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBorrowTarget({ resource: selectedResource })}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-medium text-white hover:bg-amber-700"
                  >
                    <IconSwap size={15} />
                    <span>ส่งไปช่วยพื้นที่อื่น / ให้ยืม</span>
                  </button>
                ))}
            </div>
          )}

          {/* Urgent Issues Queue Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  จุดภัยแล้งเร่งด่วน
                </h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {activeIssues.length} จุด
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                คลิกเพื่อซูมดูบนแผนที่และเทียบระยะทางทรัพยากร
              </p>
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {activeIssues.length === 0 ? (
                <div className="p-6 text-center text-sm text-emerald-700">
                  ไม่มีจุดภัยแล้งค้างดำเนินการในเขตนี้
                </div>
              ) : (
                activeIssues.map((iss) => {
                  const isSel = selectedIssue?.id === iss.id;
                  return (
                    <button
                      key={iss.id}
                      type="button"
                      onClick={() => {
                        setSelectedResource(null);
                        setSelectedIssue(iss);
                      }}
                      className={`w-full px-5 py-3.5 text-left transition ${
                        isSel
                          ? "bg-slate-50 ring-1 ring-inset ring-slate-300"
                          : "hover:bg-slate-50/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {iss.village_name
                              ? `${iss.village_name} · ${iss.subdistrict_name}`
                              : `${iss.subdistrict_name} อ.${iss.district_name}`}
                          </div>
                          {iss.village_name && (
                            <div className="text-[11px] text-slate-400 truncate">
                              อ.{iss.district_name}
                            </div>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            iss.water_days_remaining < 7
                              ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                              : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                          }`}
                        >
                          เหลือ {iss.water_days_remaining} วัน
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {iss.affected_households} ครัวเรือน ·{" "}
                          {iss.affected_people} คน ·{" "}
                          <span className="text-red-600 font-medium">
                            เปราะบาง {iss.fragile_population}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-medium ${
                            iss.status === "in_progress"
                              ? "text-amber-700"
                              : "text-red-600"
                          }`}
                        >
                          {iss.status === "in_progress"
                            ? "กำลังช่วย"
                            : "รอช่วยเหลือ"}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {showCreateIssue && (
        <CreateIssueWizard
          onClose={() => setShowCreateIssue(false)}
          onCreated={loadAll}
        />
      )}

      {borrowTarget && (
        <BorrowResourceModal
          resource={borrowTarget.resource}
          issues={issues}
          preselectedIssueId={borrowTarget.issueId}
          onClose={() => setBorrowTarget(null)}
          onSuccess={loadAll}
        />
      )}
    </div>
  );
}
