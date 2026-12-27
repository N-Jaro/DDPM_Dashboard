import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import { DroughtMap } from "../components/DroughtMap";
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
  const [showResources, setShowResources] = useState(true);
  const [selectedIssue, setSelectedIssue] = useState<DroughtIssue | null>(null);
  const [selectedResource, setSelectedResource] =
    useState<ResourceRecord | null>(null);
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
        api.getResources({ scope: "all" }), // Load all resources so nearest-distance matcher finds nearby amphoes too!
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
      flash("คัดลอกสรุปรายงานแล้ว! นำไปวางส่งในกลุ่ม LINE ได้เลย ✓");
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
    flash(`อัปเดตวันน้ำคงเหลือเป็น ${nextDays} วันแล้ว ✓`);
    loadAll();
  };

  const handleResolveIssue = async (issue: DroughtIssue) => {
    await api.updateIssue(issue.id, {
      status: "resolved",
      note: "ดำเนินการช่วยเหลือและแก้ไขปัญหาเรียบร้อยแล้ว",
    });
    flash("ปิดเคสแก้ไขเรียบร้อยแล้ว ✓");
    loadAll();
  };

  const handleReturnResource = async (res: ResourceRecord) => {
    await api.returnResource(res.id);
    flash(`ส่งคืน "${res.name}" กลับต้นสังกัดเรียบร้อย ✓`);
    loadAll();
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed top-20 right-5 z-50 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-xl print:hidden">
          {toast}
        </div>
      )}

      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            ภาพรวมสถานการณ์ภัยแล้งและทรัพยากร
          </h1>
          <p className="text-sm text-slate-600">
            กดที่จุดแจ้งเหตุบนแผนที่เพื่อดูทรัพยากรพร้อมใช้ที่อยู่ใกล้ที่สุด (ระยะทาง กม.) และโทรประสานเจ้าหน้าที่ได้ทันที
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleCopyLineSummary}
            className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
          >
            📋 คัดลอกสรุปส่ง LINE
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            🖨️ พิมพ์สรุป A4
          </button>

          {isLocal && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setScope("my_area")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  scope === "my_area"
                    ? "bg-blue-700 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                เขตของฉัน
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  scope === "all"
                    ? "bg-blue-700 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                ทั้งจังหวัด
              </button>
            </div>
          )}

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowCreateIssue(true)}
              className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-700"
            >
              + แจ้งปัญหาภัยแล้ง
            </button>
          )}
        </div>
      </div>

      {/* 4 Clear KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">
            จุดแจ้งเหตุที่ต้องดูแล
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-red-600">
              {summary?.issues.active_issues ?? 0}
            </span>
            <span className="text-xs font-semibold text-red-700">
              (วิกฤต &lt;7 วัน: {summary?.issues.critical_issues ?? 0})
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-orange-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">
            ประชาชนที่ได้รับผลกระทบ
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {(summary?.issues.affected_people ?? 0).toLocaleString()} คน
          </div>
          <div className="text-xs text-slate-600">
            {(summary?.issues.affected_households ?? 0).toLocaleString()} ครัวเรือน ·{" "}
            <span className="font-semibold text-red-700">
              เปราะบาง {summary?.issues.fragile_population ?? 0} คน
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">
            ทรัพยากรพร้อมใช้งานทันที
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-emerald-600">
              {summary?.resources.available_resources ?? 0}
            </span>
            <span className="text-xs text-slate-500">
              จากทั้งหมด {summary?.resources.total_resources ?? 0} รายการ
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">
            ถูกยืมไปช่วยพื้นที่อื่น
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-amber-600">
              {summary?.resources.borrowed_resources ?? 0}
            </span>
            <span className="text-xs text-slate-500">รายการ (ยังคงสังกัดเดิม)</span>
          </div>
        </div>
      </div>

      {/* Main Split: Map + Actionable Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIssues((v) => !v)}
                className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold ${
                  showIssues
                    ? "border-red-300 bg-red-50 text-red-800"
                    : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                {showIssues ? "✓ " : ""}จุดแจ้งเหตุภัยแล้ง ({issues.length})
              </button>
              <button
                type="button"
                onClick={() => setShowResources((v) => !v)}
                className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold ${
                  showResources
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                {showResources ? "✓ " : ""}ตำแหน่งทรัพยากร ({resources.length})
              </button>
            </div>
            {loading && (
              <span className="text-xs text-slate-500">กำลังอัปเดตข้อมูล...</span>
            )}
          </div>

          <DroughtMap
            issues={issues}
            resources={resources}
            showIssues={showIssues}
            showResources={showResources}
            selectedIssueId={selectedIssue?.id ?? null}
            selectedResourceId={selectedResource?.id ?? null}
            onSelectIssue={(iss) => {
              setSelectedResource(null);
              setSelectedIssue(iss);
            }}
            onSelectResource={(res) => {
              setSelectedIssue(null);
              setSelectedResource(res);
            }}
            heightClass="h-[540px]"
          />
        </div>

        {/* Right Panel */}
        <div className="lg:col-span-4 space-y-4">
          {selectedIssue && (
            <div className="rounded-2xl border-2 border-red-200 bg-white p-4 shadow-md space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${ISSUE_STATUS_META[selectedIssue.status].bg} ${ISSUE_STATUS_META[selectedIssue.status].text}`}
                  >
                    {ISSUE_STATUS_META[selectedIssue.status].label}
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">
                    {selectedIssue.title}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {selectedIssue.subdistrict_name} อ.{selectedIssue.district_name}
                    {selectedIssue.village_name
                      ? ` · ${selectedIssue.village_name}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedIssue(null)}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-700"
                >
                  ปิด
                </button>
              </div>

              {selectedIssue.photo_data && (
                <img
                  src={selectedIssue.photo_data}
                  alt="ภาพถ่ายพื้นที่ภัยแล้ง"
                  className="h-36 w-full rounded-xl object-cover border border-slate-200"
                />
              )}

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-red-50 p-2.5">
                  <div className="flex items-center justify-center gap-2">
                    {selectedIssue.can_manage &&
                      selectedIssue.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => handleAdjustWaterDays(selectedIssue, -1)}
                          className="h-6 w-6 rounded-full bg-white text-sm font-bold text-red-700 shadow-sm hover:bg-red-100"
                        >
                          −
                        </button>
                      )}
                    <span className="text-xl font-bold text-red-700">
                      {selectedIssue.water_days_remaining} วัน
                    </span>
                    {selectedIssue.can_manage &&
                      selectedIssue.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => handleAdjustWaterDays(selectedIssue, 1)}
                          className="h-6 w-6 rounded-full bg-white text-sm font-bold text-red-700 shadow-sm hover:bg-red-100"
                        >
                          +
                        </button>
                      )}
                  </div>
                  <div className="text-[11px] text-red-800">น้ำคงเหลือ</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-xl font-bold text-slate-900">
                    {selectedIssue.affected_households} ครัวเรือน
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {selectedIssue.affected_people} คน · เปราะบาง{" "}
                    {selectedIssue.fragile_population}
                  </div>
                </div>
              </div>

              {/* Direct Contact to Reporter */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="text-[11px] text-blue-700 font-semibold">
                    เจ้าหน้าที่ผู้รายงานพื้นที่
                  </div>
                  <div className="font-bold text-slate-900 truncate">
                    {selectedIssue.reporter_name}
                  </div>
                </div>
                {selectedIssue.reporter_phone && (
                  <a
                    href={`tel:${selectedIssue.reporter_phone.replace(/[^0-9+]/g, "")}`}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    📞 {selectedIssue.reporter_phone}
                  </a>
                )}
              </div>

              {/* Nearest Available Resources by Distance */}
              {selectedIssue.status !== "resolved" &&
                nearestForSelected.length > 0 && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                    <div className="text-xs font-bold text-emerald-900">
                      📍 ทรัพยากรพร้อมใช้ที่ใกล้ที่สุด (เรียงตามระยะทาง):
                    </div>
                    {nearestForSelected.map(({ resource, distanceKm }) => (
                      <div
                        key={resource.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 border border-emerald-100"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {resource.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            ห่าง <strong className="text-emerald-700">~{distanceKm} กม.</strong> · เจ้าของ: {resource.owner_name}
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
                            className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
                          >
                            ส่งช่วย
                          </button>
                        ) : (
                          resource.owner_contact_phone && (
                            <a
                              href={`tel:${resource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                              className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white"
                            >
                              📞 โทรขอ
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
                    className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    ✓ ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว
                  </button>
                )}
            </div>
          )}

          {selectedResource && (
            <div className="rounded-2xl border-2 border-blue-200 bg-white p-4 shadow-md space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${RESOURCE_STATUS_META[selectedResource.status].bg} ${RESOURCE_STATUS_META[selectedResource.status].text}`}
                  >
                    {RESOURCE_STATUS_META[selectedResource.status].label}
                  </span>
                  {selectedResource.is_overdue && (
                    <span className="ml-1.5 inline-block rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      ⏰ ครบกำหนดคืน
                    </span>
                  )}
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">
                    {selectedResource.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedResource(null)}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-700"
                >
                  ปิด
                </button>
              </div>

              <div className="space-y-1.5 text-xs text-slate-700 bg-slate-50 rounded-xl p-3">
                <div>
                  <strong>สังกัดเจ้าของ:</strong> {selectedResource.owner_name}
                </div>
                <div>
                  <strong>ตำแหน่งปัจจุบัน:</strong>{" "}
                  {selectedResource.current_location_label}
                </div>
                {selectedResource.is_borrowed && (
                  <div className="text-amber-800 font-semibold">
                    🔄 ถูกยืมโดย: {selectedResource.borrowed_by_org}
                  </div>
                )}
              </div>

              {selectedResource.owner_contact_phone && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] text-blue-700 font-semibold">
                      ผู้ดูแลทรัพยากร (ต้นสังกัด)
                    </div>
                    <div className="font-bold text-slate-900 truncate">
                      {selectedResource.owner_contact_name}
                    </div>
                  </div>
                  <a
                    href={`tel:${selectedResource.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    📞 {selectedResource.owner_contact_phone}
                  </a>
                </div>
              )}

              {selectedResource.can_manage && (
                <div className="flex gap-2">
                  {selectedResource.is_borrowed ? (
                    <button
                      type="button"
                      onClick={() => handleReturnResource(selectedResource)}
                      className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      ✓ ส่งคืนต้นสังกัด ({selectedResource.owner_name})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setBorrowTarget({ resource: selectedResource })
                      }
                      className="w-full rounded-xl bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      ส่งไปช่วยพื้นที่อื่น / ให้ยืม
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Urgent Issues Queue */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              จุดภัยแล้งเร่งด่วน ({activeIssues.length})
            </h2>
            <p className="text-xs text-slate-500">
              กดเลือกเพื่อดูทรัพยากรใกล้สุด (กม.) และโทรหาเจ้าหน้าที่พื้นที่
            </p>

            <div className="mt-3 space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {activeIssues.length === 0 ? (
                <div className="rounded-xl bg-emerald-50 p-4 text-center text-sm font-medium text-emerald-800">
                  ไม่มีจุดภัยแล้งค้างดำเนินการในขอบเขตนี้ ✓
                </div>
              ) : (
                activeIssues.map((iss) => (
                  <button
                    key={iss.id}
                    type="button"
                    onClick={() => {
                      setSelectedResource(null);
                      setSelectedIssue(iss);
                    }}
                    className={`w-full text-left rounded-xl border p-3 transition ${
                      selectedIssue?.id === iss.id
                        ? "border-red-400 bg-red-50/50"
                        : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 line-clamp-1">
                        {iss.subdistrict_name} อ.{iss.district_name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold text-white ${
                          iss.water_days_remaining < 7
                            ? "bg-red-600"
                            : "bg-orange-600"
                        }`}
                      >
                        เหลือ {iss.water_days_remaining} วัน
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      {iss.affected_households} ครัวเรือน · {iss.affected_people} คน ·{" "}
                      <span className="font-semibold text-red-700">
                        เปราะบาง {iss.fragile_population} คน
                      </span>
                    </div>
                  </button>
                ))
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
