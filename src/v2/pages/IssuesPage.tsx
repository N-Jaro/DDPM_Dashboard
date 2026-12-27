import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import {
  ISSUE_STATUS_META,
  type DroughtIssue,
  type ResourceRecord,
} from "../types";
import { haversineKm } from "../utils/geo";

export function IssuesPage() {
  const { user, canWrite } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [statusFilter, setStatusFilter] = useState<"active" | "all" | "resolved">(
    "active",
  );
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [assignForIssue, setAssignForIssue] = useState<DroughtIssue | null>(
    null,
  );
  const [selectedResourceId, setSelectedResourceId] = useState("");
  const [borrowModal, setBorrowModal] = useState<{
    resource: ResourceRecord;
    issueId: number;
  } | null>(null);

  const load = useCallback(async () => {
    const [issRes, resRes] = await Promise.all([
      api.getIssues({ status: statusFilter, scope }),
      api.getResources({ status: "available" }),
    ]);
    setIssues(issRes.issues);
    setResources(resRes.resources.filter((r) => r.can_manage));
  }, [statusFilter, scope]);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (
    issue: DroughtIssue,
    nextStatus: DroughtIssue["status"],
  ) => {
    await api.updateIssue(issue.id, {
      status: nextStatus,
      note:
        nextStatus === "resolved"
          ? "ดำเนินการแก้ไขปัญหาภัยแล้งเสร็จสิ้น"
          : "รับเรื่องและกำลังดำเนินการช่วยเหลือ",
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            รายการแจ้งปัญหาภัยแล้ง
          </h1>
          <p className="text-sm text-slate-600">
            แจ้งจุดขาดแคลนน้ำ ติดตามจำนวนวันน้ำคงเหลือ ครัวเรือน ประชากร และกลุ่มเปราะบาง
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-red-700"
          >
            + แจ้งปัญหาภัยแล้งใหม่
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex gap-1.5">
          {[
            { id: "active", label: "ยังไม่คลี่คลาย" },
            { id: "all", label: "ทั้งหมด" },
            { id: "resolved", label: "แก้ไขแล้ว" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setStatusFilter(t.id as "active" | "all" | "resolved")
              }
              className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                statusFilter === t.id
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {isLocal && (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setScope("my_area")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                scope === "my_area"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              เฉพาะเขตของฉัน
            </button>
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                scope === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              ทั้งจังหวัด
            </button>
          </div>
        )}
      </div>

      {/* Issue Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {issues.map((iss) => (
          <div
            key={iss.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${ISSUE_STATUS_META[iss.status].bg} ${ISSUE_STATUS_META[iss.status].text}`}
                  >
                    {ISSUE_STATUS_META[iss.status].label}
                  </span>
                  <h3 className="mt-1.5 text-lg font-bold text-slate-900">
                    {iss.title}
                  </h3>
                  <div className="text-sm text-slate-600">
                    {iss.subdistrict_name} อ.{iss.district_name}
                    {iss.village_name ? ` · ${iss.village_name}` : ""}
                  </div>
                </div>
                <div
                  className={`shrink-0 rounded-2xl px-3.5 py-2 text-center text-white ${
                    iss.status === "resolved"
                      ? "bg-emerald-600"
                      : iss.water_days_remaining < 7
                        ? "bg-red-600"
                        : "bg-orange-600"
                  }`}
                >
                  <div className="text-xl font-bold leading-none">
                    {iss.water_days_remaining}
                  </div>
                  <div className="text-[11px]">วันน้ำเหลือ</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-base font-bold text-slate-900">
                    {iss.affected_households.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-500">ครัวเรือน</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-base font-bold text-slate-900">
                    {iss.affected_people.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-500">ประชากร (คน)</div>
                </div>
                <div className="rounded-xl bg-red-50 p-2.5">
                  <div className="text-base font-bold text-red-700">
                    {iss.fragile_population.toLocaleString()}
                  </div>
                  <div className="text-xs text-red-700">กลุ่มเปราะบาง</div>
                </div>
              </div>

              {iss.photo_data && (
                <img
                  src={iss.photo_data}
                  alt="ภาพถ่ายหน้างาน"
                  className="h-40 w-full rounded-xl object-cover border border-slate-200"
                />
              )}

              {iss.description && (
                <p className="text-sm text-slate-700">{iss.description}</p>
              )}

              <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50/70 border border-blue-100 px-3 py-2 text-xs">
                <span className="text-slate-700">
                  ผู้รายงาน: <strong>{iss.reporter_name}</strong>
                </span>
                {iss.reporter_phone && (
                  <a
                    href={`tel:${iss.reporter_phone.replace(/[^0-9+]/g, "")}`}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white"
                  >
                    📞 {iss.reporter_phone}
                  </a>
                )}
              </div>

              {iss.assigned_resources.length > 0 && (
                <div className="rounded-xl bg-amber-50 p-3 space-y-1">
                  <div className="text-xs font-bold text-amber-900">
                    ทรัพยากรที่เข้าช่วยเหลือแล้ว ({iss.assigned_resources.length}):
                  </div>
                  {iss.assigned_resources.map((ar) => (
                    <div key={ar.id} className="text-xs text-amber-900">
                      • {ar.name} (สังกัด: {ar.owner_name})
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canWrite && iss.status !== "resolved" && (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {resources.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignForIssue(iss);
                      setSelectedResourceId(resources[0].id);
                    }}
                    className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
                  >
                    🚒 ส่งทรัพยากรช่วย
                  </button>
                )}
                {iss.can_manage && iss.status === "open" && (
                  <button
                    type="button"
                    onClick={() => updateStatus(iss, "in_progress")}
                    className="rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    เริ่มดำเนินการ
                  </button>
                )}
                {iss.can_manage && (
                  <button
                    type="button"
                    onClick={() => updateStatus(iss, "resolved")}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    ✓ แก้ไขเรียบร้อยแล้ว
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Quick picker to choose which available resource to send to an issue */}
      {assignForIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              เลือกทรัพยากรที่จะส่งไปช่วย
            </h3>
            <p className="text-xs text-slate-600">
              เป้าหมาย: {assignForIssue.subdistrict_name} อ.
              {assignForIssue.district_name} — {assignForIssue.title}
            </p>
            <select
              value={selectedResourceId}
              onChange={(e) => setSelectedResourceId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm"
            >
              {[...resources]
                .map((r) => ({
                  r,
                  km: haversineKm(
                    assignForIssue.latitude,
                    assignForIssue.longitude,
                    r.latitude,
                    r.longitude,
                  ),
                }))
                .sort((a, b) => a.km - b.km)
                .map(({ r, km }) => (
                  <option key={r.id} value={r.id}>
                    [~{km} กม.] {r.name} (สังกัด: {r.owner_name})
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignForIssue(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = resources.find(
                    (r) => r.id === selectedResourceId,
                  );
                  if (res) {
                    setBorrowModal({ resource: res, issueId: assignForIssue.id });
                  }
                  setAssignForIssue(null);
                }}
                className="rounded-xl bg-amber-600 px-5 py-2 text-sm font-bold text-white"
              >
                ถัดไป →
              </button>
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

      {borrowModal && (
        <BorrowResourceModal
          resource={borrowModal.resource}
          issues={issues}
          preselectedIssueId={borrowModal.issueId}
          onClose={() => setBorrowModal(null)}
          onSuccess={load}
        />
      )}
    </div>
  );
}
