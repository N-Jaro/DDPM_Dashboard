import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import { DroughtMap, type ResourceHub } from "../components/DroughtMap";
import { ResolveIssueModal } from "../components/ResolveIssueModal";
import { VerifyIssueModal } from "../components/VerifyIssueModal";
import { WaterLevelBox } from "../components/WaterLevelBox";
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
  getIssueAssignedResourceBadge,
  ISSUE_STATUS_META,
  RESOURCE_STATUS_META,
  VERIFICATION_STATUS_META,
  type DashboardSummary,
  type DroughtIssue,
  type ResourceRecord,
} from "../types";
import {
  findNearestAvailableResources,
  formatLineDailySummary,
  formatRunOutDate,
  isStaleIssue,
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
  const [resolveTarget, setResolveTarget] = useState<DroughtIssue | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<DroughtIssue | null>(null);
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

  const activeIssues = issues.filter(
    (i) => i.status !== "resolved" && i.verification_status !== "rejected",
  );
  const unassignedActiveIssues = activeIssues.filter(
    (i) => i.assigned_resources.length === 0,
  );
  const assistingActiveIssues = activeIssues.filter(
    (i) => i.assigned_resources.length > 0,
  );
  const prioritizedActiveIssues = [
    ...unassignedActiveIssues,
    ...assistingActiveIssues,
  ];
  const pendingVerifyIssues = activeIssues.filter(
    (i) => (i.verification_status ?? "pending") === "pending",
  );
  const neglectedIssues = activeIssues.filter(
    (i) =>
      (i.water_days_remaining < 7 && i.assigned_resources.length === 0) ||
      isStaleIssue(i.updated_at, 3),
  );
  const overdueResources = resources.filter((r) => r.is_overdue);
  const dailyTaskCount =
    pendingVerifyIssues.length +
    neglectedIssues.length +
    overdueResources.length;

  const topUrgentIssues = prioritizedActiveIssues.slice(0, 10);
  const topUnassigned = topUrgentIssues.filter(
    (i) => i.assigned_resources.length === 0,
  );
  const topAssisting = topUrgentIssues.filter(
    (i) => i.assigned_resources.length > 0,
  );
  const resolvedCount = issues.length - activeIssues.length;
  const mapIssues = showResolved ? issues : activeIssues;
  const nearestForSelected = selectedIssue
    ? findNearestAvailableResources(selectedIssue, resources, 3)
    : [];

  const clearSelection = () => {
    setSelectedIssue(null);
    setSelectedResource(null);
    setSelectedHub(null);
  };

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

  const handleResolveIssue = (issue: DroughtIssue) => {
    setResolveTarget(issue);
  };

  const handleReturnResource = async (res: ResourceRecord) => {
    await api.returnResource(res.id);
    flash(
      res.is_borrowed
        ? `ส่งคืน "${res.name}" กลับต้นสังกัดเรียบร้อย`
        : `"${res.name}" เสร็จภารกิจ กลับสู่สถานะพร้อมใช้แล้ว`,
    );
    loadAll();
  };

  const hasDetailOpen = Boolean(selectedIssue || selectedResource || selectedHub);

  return (
    <div className="space-y-3.5">
      {toast && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-3 text-sm font-medium text-white shadow-xl print:hidden">
          <IconCheck size={16} className="text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Modern Command Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ภาพรวมสถานการณ์ภัยแล้ง
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>{loading ? "กำลังอัปเดต..." : "ข้อมูลล่าสุด"}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {isLocal && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-xs">
              <button
                type="button"
                onClick={() => setScope("my_area")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${scope === "my_area"
                  ? "bg-[#0F2942] text-white"
                  : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                เขตของฉัน
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${scope === "all"
                  ? "bg-[#0F2942] text-white"
                  : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                ทั้งจังหวัด
              </button>
            </div>
          )}

          <a
            href="/manual/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 shadow-xs transition hover:bg-amber-100"
          >
            <IconClipboard size={14} className="text-amber-700" />
            <span>คู่มือใช้งาน</span>
          </a>

          <button
            type="button"
            onClick={handleCopyLineSummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <IconClipboard size={14} className="text-slate-500" />
            <span>ส่ง LINE</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <IconPrinter size={14} className="text-slate-500" />
            <span>พิมพ์ A4</span>
          </button>

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowCreateIssue(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F2942] to-[#1a4369] px-4 py-2 text-xs font-semibold text-white shadow-md shadow-[#0F2942]/20 transition hover:brightness-110 active:scale-[0.98]"
            >
              <IconPlus size={14} />
              <span>แจ้งปัญหาภัยแล้ง</span>
            </button>
          )}
        </div>
      </div>

      {/* Modern Elevated 4-Card Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="ddpm-kpi px-4 py-3.5">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-red-500 to-rose-400" />
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 to-rose-600 text-white shadow-md shadow-red-500/20">
              <IconAlert size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">
                จุดภัยแล้ง (ยืนยันแล้ว)
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                <span className="text-2xl font-bold leading-none tabular-nums text-slate-900">
                  {summary?.issues.verified_active_issues ?? 0}
                </span>
                {(summary?.issues.pending_verify_issues ?? 0) > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    รอตรวจ {summary?.issues.pending_verify_issues}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="ddpm-kpi px-4 py-3.5">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-500 to-orange-400" />
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/20">
              <IconUsers size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">
                ผู้ได้รับผลกระทบ
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 truncate">
                <span className="text-2xl font-bold leading-none tabular-nums text-slate-900">
                  {(summary?.issues.verified_affected_people ?? 0).toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-500 truncate">
                  คน ·{" "}
                  <span className="font-semibold text-red-600">
                    เปราะบาง {summary?.issues.verified_fragile_population ?? 0}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="ddpm-kpi px-4 py-3.5">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/20">
              <IconTruck size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">
                เครื่องจักร/รถน้ำพร้อมใช้
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold leading-none tabular-nums text-slate-900">
                  {summary?.resources.available_resources ?? 0}
                </span>
                <span className="text-[11px] text-slate-500">
                  / {summary?.resources.total_resources ?? 0} รายการ
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="ddpm-kpi px-4 py-3.5">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 to-indigo-500" />
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/20">
              <IconSwap size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">
                ถูกยืมช่วยพื้นที่อื่น
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold leading-none tabular-nums text-slate-900">
                  {summary?.resources.borrowed_resources ?? 0}
                </span>
                <span className="text-[11px] text-slate-500">รายการ</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Daily Work List Strip ("วันนี้ต้องทำ" + Forgotten Villages) */}
      {dailyTaskCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 via-amber-50/80 to-orange-50/60 px-4 py-2.5 text-xs shadow-xs print:hidden">
          <span className="inline-flex items-center gap-1.5 font-bold text-amber-950">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            <span>วันนี้ต้องทำ ({dailyTaskCount} เรื่อง):</span>
          </span>
          {pendingVerifyIssues.length > 0 && (
            <Link
              to="/issues?tab=pending_verify"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-medium text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100"
            >
              <span>โทรยืนยันเหตุรอตรวจ</span>
              <span className="rounded-full bg-amber-600 px-1.5 text-[10px] font-bold text-white">
                {pendingVerifyIssues.length}
              </span>
            </Link>
          )}
          {neglectedIssues.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedResource(null);
                setSelectedHub(null);
                setSelectedIssue(neglectedIssues[0]);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-medium text-red-800 ring-1 ring-red-200 transition hover:bg-red-50"
            >
              <span>หมู่บ้านวิกฤตรอทรัพยากร / ขาดอัปเดต</span>
              <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                {neglectedIssues.length}
              </span>
            </button>
          )}
          {overdueResources.length > 0 && (
            <Link
              to="/resources"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-medium text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-100"
            >
              <span>ติดตามทรัพยากรครบกำหนดคืน</span>
              <span className="rounded-full bg-slate-800 px-1.5 text-[10px] font-bold text-white">
                {overdueResources.length}
              </span>
            </Link>
          )}
        </div>
      )}

      {/* Main Command Workspace: Pixel-Equal Height Map + Docked Right Inspector (zero page scroll) */}
      <div
        className={`grid grid-cols-1 gap-4 lg:grid-cols-12 lg:min-h-[500px] ${dailyTaskCount > 0
            ? "lg:h-[calc(100vh-242px)]"
            : "lg:h-[calc(100vh-190px)]"
          }`}
      >
        {/* Left: Expansive Map (fills exact grid height) */}
        <div className="h-[440px] lg:col-span-8 lg:h-full">
          <DroughtMap
            issues={mapIssues}
            resources={resources}
            showIssues={showIssues}
            showResources={showResources}
            showResolved={showResolved}
            activeIssueCount={activeIssues.length}
            resolvedCount={resolvedCount}
            onToggleIssues={() => setShowIssues((v) => !v)}
            onToggleResources={() => setShowResources((v) => !v)}
            onToggleResolved={() => setShowResolved((v) => !v)}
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
            fillHeight
          />
        </div>

        {/* Right: Docked Inspector Panel (exact same height as Map, with internal scrollbar) */}
        <div className="lg:col-span-4 flex min-h-0 flex-col rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden max-h-[560px] lg:max-h-none lg:h-full">
          {hasDetailOpen ? (
            <>
              {/* Prominent Back & Close Bar */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#173a5c]"
                >
                  <span>←</span>
                  <span>กลับรายการ ({activeIssues.length})</span>
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  aria-label="ปิดรายละเอียด"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
                >
                  <IconX size={14} />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
                {selectedIssue && (() => {
                  const isPendingVerify =
                    (selectedIssue.verification_status ?? "pending") ===
                      "pending" && selectedIssue.status !== "resolved";
                  const vMeta =
                    VERIFICATION_STATUS_META[
                      selectedIssue.verification_status ?? "pending"
                    ];
                  return (
                  <>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedIssue.source_channel === "line" && (
                          <span className="rounded bg-[#06C755] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            LINE
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${vMeta.bg} ${vMeta.text}`}
                        >
                          {vMeta.label}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ISSUE_STATUS_META[selectedIssue.status].bg} ${ISSUE_STATUS_META[selectedIssue.status].text}`}
                        >
                          {ISSUE_STATUS_META[selectedIssue.status].label}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-slate-900 leading-snug">
                        {selectedIssue.title}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <IconMapPin size={13} />
                        <span>
                          {selectedIssue.village_name
                            ? `${selectedIssue.village_name} · `
                            : ""}
                          {selectedIssue.subdistrict_name} อ.
                          {selectedIssue.district_name}
                        </span>
                      </p>
                    </div>

                    {isPendingVerify && (
                      <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                        <div className="flex items-start gap-2">
                          <IconAlert
                            size={15}
                            className="mt-0.5 shrink-0 text-amber-700"
                          />
                          <div>
                            <div className="font-bold">
                              ขั้นตอนที่ 1: ต้องโทรตรวจสอบยืนยันเหตุก่อนดำเนินการ
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900/90">
                              {selectedIssue.can_verify
                                ? "กรุณาโทรสอบถามผู้แจ้งเพื่อยืนยันข้อเท็จจริงก่อนจัดส่งทรัพยากรหรือปิดงาน"
                                : "เรื่องนี้รอเจ้าหน้าที่อำเภอหรือ ปภ.จังหวัด โทรตรวจสอบยืนยันเหตุจริงก่อนจึงจะส่งทรัพยากรและปิดงานได้"}
                            </p>
                          </div>
                        </div>
                        {selectedIssue.can_verify && (
                          <button
                            type="button"
                            onClick={() => setVerifyTarget(selectedIssue)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700"
                          >
                            <IconPhone size={13} />
                            <span>โทรตรวจ / ยืนยันเหตุจริง</span>
                          </button>
                        )}
                      </div>
                    )}

                    {selectedIssue.photo_data ? (
                      <img
                        src={selectedIssue.photo_data}
                        alt="ภาพถ่ายพื้นที่ภัยแล้ง"
                        className="h-36 w-full rounded-xl object-cover border border-slate-200"
                      />
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-400">
                        <span>📷</span>
                        <span>ยังไม่มีภาพถ่ายหน้างาน</span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-red-50/70 p-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          {selectedIssue.can_manage &&
                            selectedIssue.status !== "resolved" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAdjustWaterDays(selectedIssue, -1)
                                }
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
                                onClick={() =>
                                  handleAdjustWaterDays(selectedIssue, 1)
                                }
                                className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-sm font-semibold text-red-700 shadow-xs hover:bg-red-100"
                              >
                                +
                              </button>
                            )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-red-700/80">
                          น้ำคงเหลือ · ส่งภายใน{" "}
                          <strong>
                            {formatRunOutDate(
                              selectedIssue.updated_at,
                              selectedIssue.water_days_remaining,
                            )}
                          </strong>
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

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">
                          ผู้รายงานพื้นที่
                        </div>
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

                    {selectedIssue.assigned_resources.length > 0 ? (
                      <div className="space-y-2 rounded-xl border border-sky-200/90 bg-sky-50/50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                            <IconTruck size={14} className="text-sky-700" />
                            <span>
                              ทรัพยากรที่กำลังช่วยเหลือจุดนี้ (
                              {selectedIssue.assigned_resources.length})
                            </span>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          {selectedIssue.assigned_resources.map((ar) => {
                            const fullRes = resources.find(
                              (r) => r.id === ar.id,
                            );
                            const stMeta = getIssueAssignedResourceBadge(ar);
                            return (
                              <div
                                key={ar.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white p-2.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (fullRes) {
                                      setSelectedIssue(null);
                                      setSelectedHub(null);
                                      setSelectedResource(fullRes);
                                    }
                                  }}
                                  className="min-w-0 flex-1 text-left hover:opacity-80"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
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
                                    {fullRes?.expected_return_at
                                      ? ` · คืน ${new Date(fullRes.expected_return_at).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`
                                      : ""}
                                  </div>
                                </button>
                                {fullRes?.can_manage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleReturnResource(fullRes)
                                    }
                                    className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-600 hover:text-white transition"
                                  >
                                    {fullRes.is_borrowed
                                      ? "ส่งคืน"
                                      : "เสร็จภารกิจ"}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      selectedIssue.status !== "resolved" && (
                        <div className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-xs text-amber-900">
                          <IconTruck size={14} className="shrink-0 text-amber-700" />
                          <span>ยังไม่มีรถน้ำหรือเครื่องจักรส่งเข้าช่วยจุดนี้</span>
                        </div>
                      )
                    )}

                    {selectedIssue.status !== "resolved" &&
                      nearestForSelected.length > 0 && (
                        <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3">
                          <div className="text-xs font-semibold text-emerald-900">
                            ทรัพยากรพร้อมใช้ที่ใกล้ที่สุด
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
                                  <span className="font-semibold text-emerald-700">
                                    ~{distanceKm} กม.
                                  </span>{" "}
                                  · {resource.owner_name}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {resource.owner_contact_phone && (
                                  <a
                                    href={`tel:${resource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                                    title={`โทร ${resource.owner_contact_name || resource.owner_name} (${resource.owner_contact_phone})`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-[#0F2942] transition hover:bg-[#0F2942] hover:text-white"
                                  >
                                    <IconPhone size={12} />
                                    <span>โทร</span>
                                  </a>
                                )}
                                {!isPendingVerify &&
                                  canWrite &&
                                  (resource.can_manage ||
                                    selectedIssue.can_manage) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBorrowTarget({
                                        resource,
                                        issueId: selectedIssue.id,
                                      })
                                    }
                                    className="rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-amber-700"
                                  >
                                    {resource.can_manage ? "ส่งช่วย" : "บันทึกยืม"}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                    {!isPendingVerify &&
                      selectedIssue.can_manage &&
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
                  </>
                  );
                })()}

                {selectedHub && (() => {
                  const hubIds = new Set(selectedHub.resources.map((r) => r.id));
                  const lentOutFromHub = resources.filter((r) => {
                    if (!r.is_borrowed || hubIds.has(r.id)) return false;
                    if (selectedHub.subdistrictCode) {
                      return (
                        r.owner_subdistrict_code === selectedHub.subdistrictCode
                      );
                    }
                    return (
                      Boolean(selectedHub.districtCode) &&
                      !r.owner_subdistrict_code &&
                      r.owner_district_code === selectedHub.districtCode
                    );
                  });

                  return (
                    <>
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
                          {selectedHub.borrowedInCount}
                          {lentOutFromHub.length > 0
                            ? ` · ให้ยืมออก ${lentOutFromHub.length}`
                            : ""}
                        </p>
                      </div>

                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                        {selectedHub.resources.map((r) => {
                          const meta = RESOURCE_STATUS_META[r.status];
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                setSelectedHub(null);
                                setSelectedResource(r);
                              }}
                              className="flex w-full items-center justify-between gap-2 p-2.5 text-left text-xs hover:bg-slate-50"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 truncate">
                                  {r.name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  เจ้าของ: {r.owner_name}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.bg} ${meta.text}`}
                              >
                                {r.is_borrowed ? "ยืมเข้ามาช่วย" : meta.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {lentOutFromHub.length > 0 && (
                        <div className="space-y-2 rounded-xl border border-amber-200/90 bg-amber-50/50 p-3">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                            <IconSwap size={13} className="text-amber-700" />
                            <span>
                              ให้พื้นที่อื่นยืมออก ({lentOutFromHub.length})
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {lentOutFromHub.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setSelectedHub(null);
                                  setSelectedResource(r);
                                }}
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
                        </div>
                      )}
                    </>
                  );
                })()}

                {selectedResource && (
                  <>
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

                    {selectedResource.category === "water_source" ? (
                      <WaterLevelBox
                        resource={selectedResource}
                        onUpdated={() => {
                          flash("อัปเดตปริมาณน้ำคงเหลือแล้ว");
                          loadAll();
                        }}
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
                    </div>

                    {(selectedResource.borrowed_issue_id ||
                      selectedResource.is_borrowed) && (() => {
                      const linkedIssue = selectedResource.borrowed_issue_id
                        ? issues.find(
                            (i) => i.id === selectedResource.borrowed_issue_id,
                          )
                        : null;
                      const boxTone = selectedResource.is_borrowed
                        ? "border-amber-200/90 bg-amber-50/70 text-amber-950"
                        : "border-sky-200/90 bg-sky-50/70 text-sky-950";
                      const iconTone = selectedResource.is_borrowed
                        ? "text-amber-700"
                        : "text-sky-700";
                      return (
                        <div
                          className={`space-y-1.5 rounded-xl border p-3 text-xs ${boxTone}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <IconMapPin size={13} className={iconTone} />
                              <span>
                                {selectedResource.is_borrowed
                                  ? "ถูกยืมไปช่วยจุดแจ้งเหตุ"
                                  : "กำลังปฏิบัติงานที่จุดแจ้งเหตุ"}
                              </span>
                            </span>
                            {linkedIssue && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedResource(null);
                                  setSelectedHub(null);
                                  setSelectedIssue(linkedIssue);
                                }}
                                className="shrink-0 font-semibold underline hover:opacity-80"
                              >
                                ดูจุดเหตุ →
                              </button>
                            )}
                          </div>
                          {selectedResource.borrowed_issue_title && (
                            <div className="font-semibold text-slate-900">
                              {selectedResource.borrowed_issue_title}
                            </div>
                          )}
                          {linkedIssue && (
                            <div className="text-[11px] text-slate-600">
                              {linkedIssue.village_name
                                ? `${linkedIssue.village_name} · `
                                : ""}
                              {linkedIssue.subdistrict_name} อ.
                              {linkedIssue.district_name} · น้ำเหลือ{" "}
                              <strong className="text-red-700">
                                {linkedIssue.water_days_remaining} วัน
                              </strong>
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
                      );
                    })()}

                    {(selectedResource.owner_contact_phone ||
                      selectedResource.owner_contact_line_id) && (
                      <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500">
                            ผู้ดูแลต้นสังกัด
                          </div>
                          <div className="font-medium text-slate-900 truncate">
                            {selectedResource.owner_contact_name}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedResource.owner_contact_phone && (
                            <a
                              href={`tel:${selectedResource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white"
                            >
                              <IconPhone size={13} />
                              <span>{selectedResource.owner_contact_phone}</span>
                            </a>
                          )}
                          {selectedResource.owner_contact_line_id && (
                            <a
                              href={`https://line.me/ti/p/~${encodeURIComponent(selectedResource.owner_contact_line_id.replace(/^@/, ""))}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2.5 py-1.5 text-xs font-semibold text-[#048C3C] ring-1 ring-[#06C755]/30 hover:bg-[#06C755] hover:text-white transition"
                            >
                              LINE: {selectedResource.owner_contact_line_id}
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {selectedResource.can_manage &&
                      selectedResource.category !== "water_source" &&
                      (selectedResource.is_borrowed ? (
                        <button
                          type="button"
                          onClick={() => handleReturnResource(selectedResource)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <IconCheck size={15} />
                          <span>
                            ส่งคืนต้นสังกัด ({selectedResource.owner_name})
                          </span>
                        </button>
                      ) : selectedResource.status === "in_use" &&
                        selectedResource.borrowed_issue_id ? (
                        <button
                          type="button"
                          onClick={() => handleReturnResource(selectedResource)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <IconCheck size={15} />
                          <span>เสร็จภารกิจ / กลับพร้อมใช้</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setBorrowTarget({ resource: selectedResource })
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-medium text-white hover:bg-amber-700"
                        >
                          <IconSwap size={15} />
                          <span>ส่งช่วยพื้นที่ / ให้ยืม</span>
                        </button>
                      ))}
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Default Queue Header */}
              <div className="shrink-0 border-b border-slate-100 px-4 py-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {activeIssues.length > 10
                      ? "จุดภัยแล้งเร่งด่วนที่สุด"
                      : "จุดภัยแล้งเร่งด่วน"}
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {activeIssues.length > 10
                      ? `แสดง 10 / ${activeIssues.length} จุด`
                      : `${activeIssues.length} จุด`}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  จัดลำดับจุดรอจัดสรรทรัพยากรก่อน ตามด้วยจุดกำลังช่วยเหลือ — คลิกเพื่อสั่งการ
                </p>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-2">
                {topUrgentIssues.length === 0 ? (
                  <div className="p-8 text-center text-sm text-emerald-700">
                    ไม่มีจุดภัยแล้งค้างดำเนินการในเขตนี้
                  </div>
                ) : (
                  (() => {
                    const renderQueueCard = (iss: DroughtIssue) => {
                      const isCritical = iss.water_days_remaining < 7;
                      const isUrgent =
                        !isCritical && iss.water_days_remaining <= 15;
                      const cardTone = isCritical
                        ? "border-red-200/80 border-l-red-600 bg-red-50/70 hover:bg-red-50"
                        : isUrgent
                          ? "border-orange-200/80 border-l-orange-500 bg-orange-50/70 hover:bg-orange-50"
                          : "border-yellow-200/80 border-l-yellow-500 bg-yellow-50/60 hover:bg-yellow-50";
                      const dayBoxTone = isCritical
                        ? "bg-red-600 text-white"
                        : isUrgent
                          ? "bg-orange-600 text-white"
                          : "bg-yellow-400 text-yellow-950";
                      const stale = isStaleIssue(iss.updated_at, 3);

                      return (
                        <button
                          key={iss.id}
                          type="button"
                          onClick={() => {
                            setSelectedResource(null);
                            setSelectedHub(null);
                            setSelectedIssue(iss);
                          }}
                          className={`flex w-full items-center gap-3 rounded-xl border border-l-4 p-2.5 text-left transition ${cardTone}`}
                        >
                          {/* Prominent Water Days Left Block */}
                          <div
                            className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-lg shadow-xs ${dayBoxTone}`}
                          >
                            <span className="text-xl font-bold leading-none tabular-nums">
                              {iss.water_days_remaining}
                            </span>
                            <span className="mt-0.5 text-[10px] font-medium opacity-95">
                              วัน
                            </span>
                          </div>

                          {/* Location + Prominent Impact Numbers */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {iss.village_name
                                  ? `${iss.village_name} · ${iss.subdistrict_name}`
                                  : `${iss.subdistrict_name} อ.${iss.district_name}`}
                              </span>
                              {(iss.verification_status ?? "pending") ===
                              "pending" ? (
                                <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-300">
                                  รอตรวจ
                                </span>
                              ) : (
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                    iss.status === "in_progress"
                                      ? "bg-white/90 text-amber-800 ring-1 ring-amber-200"
                                      : "bg-white/90 text-emerald-800 ring-1 ring-emerald-200"
                                  }`}
                                >
                                  {iss.status === "in_progress"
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
                                ({iss.affected_households} คร. · ส่งภายใน{" "}
                                <strong className="text-slate-700">
                                  {formatRunOutDate(
                                    iss.updated_at,
                                    iss.water_days_remaining,
                                  )}
                                </strong>
                                )
                              </span>
                            </div>
                            {(iss.assigned_resources.length > 0 || stale) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {iss.assigned_resources.length > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-sky-100/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 ring-1 ring-sky-200">
                                    <IconTruck size={10} />
                                    ส่งช่วยแล้ว {iss.assigned_resources.length}{" "}
                                    รายการ
                                  </span>
                                )}
                                {stale && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800 ring-1 ring-red-200">
                                    <IconClock size={10} />
                                    ขาดอัปเดต 3+ วัน
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    };

                    return (
                      <>
                        {topUnassigned.length > 0 && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between px-1 pt-0.5">
                              <span className="text-[11px] font-bold text-red-700">
                                รอจัดสรรทรัพยากร ({unassignedActiveIssues.length})
                              </span>
                              <span className="text-[10px] text-slate-400">
                                เร่งด่วนอันดับ 1
                              </span>
                            </div>
                            {topUnassigned.map(renderQueueCard)}
                          </div>
                        )}
                        {topAssisting.length > 0 && (
                          <div className="space-y-2 pt-2">
                            <div className="flex items-center justify-between border-t border-slate-100 px-1 pt-2">
                              <span className="text-[11px] font-bold text-sky-800">
                                กำลังช่วยเหลือ / รอติดตาม (
                                {assistingActiveIssues.length})
                              </span>
                              <span className="text-[10px] text-slate-400">
                                อัปเดตสถานะต่อเนื่อง
                              </span>
                            </div>
                            {topAssisting.map(renderQueueCard)}
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
              </div>

              {activeIssues.length > 10 && (
                <div className="shrink-0 border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 text-center">
                  <Link
                    to="/issues"
                    className="text-xs font-medium text-[#0F2942] hover:underline"
                  >
                    ดูจุดแจ้งเหตุทั้งหมด ({activeIssues.length} จุด) →
                  </Link>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {showCreateIssue && (
        <CreateIssueWizard
          onClose={() => setShowCreateIssue(false)}
          onCreated={loadAll}
        />
      )}

      {verifyTarget && (
        <VerifyIssueModal
          issue={verifyTarget}
          onClose={() => setVerifyTarget(null)}
          onVerified={(decision) => {
            flash(
              decision === "verified"
                ? "ยืนยันเหตุภัยแล้งเรียบร้อยแล้ว สามารถส่งทรัพยากรได้ทันที"
                : "บันทึกเป็นแจ้งซ้ำ / ไม่พบเหตุแล้ว",
            );
            loadAll();
          }}
        />
      )}

      {resolveTarget && (
        <ResolveIssueModal
          issue={resolveTarget}
          onClose={() => setResolveTarget(null)}
          onResolved={(releasedCount) => {
            flash(
              releasedCount > 0
                ? `ปิดรายการแก้ไขและคืนทรัพยากร ${releasedCount} รายการกลับพร้อมใช้แล้ว`
                : "ปิดรายการแก้ไขเรียบร้อยแล้ว",
            );
            clearSelection();
            loadAll();
          }}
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
