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

export function OverviewPage() {
  const { user, canWrite } = useAuth();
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, issRes, resRes] = await Promise.all([
        api.getSummary(scope),
        api.getIssues({ scope }),
        api.getResources({ scope }),
      ]);
      setSummary(sumRes);
      setIssues(issRes.issues);
      setResources(resRes.resources);
      if (selectedIssue) {
        const refreshed = issRes.issues.find((i) => i.id === selectedIssue.id);
        setSelectedIssue(refreshed || null);
      }
      if (selectedResource) {
        const refreshed = resRes.resources.find(
          (r) => r.id === selectedResource.id,
        );
        setSelectedResource(refreshed || null);
      }
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeIssues = issues.filter((i) => i.status !== "resolved");
  const availableResources = resources.filter(
    (r) => r.status === "available" && r.can_manage,
  );

  const handleResolveIssue = async (issue: DroughtIssue) => {
    await api.updateIssue(issue.id, {
      status: "resolved",
      note: "ดำเนินการช่วยเหลือและแก้ไขปัญหาเรียบร้อยแล้ว",
    });
    loadAll();
  };

  const handleReturnResource = async (res: ResourceRecord) => {
    await api.returnResource(res.id);
    loadAll();
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            ภาพรวมสถานการณ์ภัยแล้งและทรัพยากร
          </h1>
          <p className="text-sm text-slate-600">
            ดูจุดขาดแคลนน้ำและตำแหน่งทรัพยากรพร้อมใช้งานในจังหวัดขอนแก่นได้ในหน้าเดียว
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isLocal && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setScope("my_area")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                  scope === "my_area"
                    ? "bg-blue-700 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                เขตพื้นที่ของฉัน
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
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
              className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-700"
            >
              + แจ้งปัญหาภัยแล้งใหม่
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
              กลุ่มเปราะบาง {summary?.issues.fragile_population ?? 0} คน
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
          <div className="flex flex-wrap items-center justify-between gap-2">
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
            onSelectIssue={(iss) => {
              setSelectedResource(null);
              setSelectedIssue(iss);
            }}
            onSelectResource={(res) => {
              setSelectedIssue(null);
              setSelectedResource(res);
            }}
            heightClass="h-[520px]"
          />
        </div>

        {/* Right Panel: Selected Card or Urgent Issues List */}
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

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-red-50 p-2.5">
                  <div className="text-xl font-bold text-red-700">
                    {selectedIssue.water_days_remaining} วัน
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

              {selectedIssue.description && (
                <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3">
                  {selectedIssue.description}
                </p>
              )}

              {selectedIssue.assigned_resources.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-700">
                    ทรัพยากรที่ส่งเข้าช่วยแล้ว:
                  </div>
                  {selectedIssue.assigned_resources.map((ar) => (
                    <div
                      key={ar.id}
                      className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900"
                    >
                      🚒 {ar.name} <span className="text-amber-700">({ar.owner_name})</span>
                    </div>
                  ))}
                </div>
              )}

              {canWrite && selectedIssue.status !== "resolved" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {availableResources[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        setBorrowTarget({
                          resource: availableResources[0],
                          issueId: selectedIssue.id,
                        })
                      }
                      className="flex-1 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      🚒 ส่งทรัพยากรช่วย
                    </button>
                  )}
                  {selectedIssue.can_manage && (
                    <button
                      type="button"
                      onClick={() => handleResolveIssue(selectedIssue)}
                      className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      ✓ แก้ไขแล้ว
                    </button>
                  )}
                </div>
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
              กดเลือกรายการเพื่อซูมดูบนแผนที่และสั่งการช่วยเหลือ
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
