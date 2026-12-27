import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import {
  IconCheck,
  IconMapPin,
  IconPhone,
  IconPlus,
  IconTruck,
} from "../components/Icons";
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            จุดแจ้งเหตุภัยแล้ง
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            ติดตามจำนวนวันน้ำคงเหลือ ผู้ได้รับผลกระทบ กลุ่มเปราะบาง และจัดส่งทรัพยากรช่วยเหลือ
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#173a5c]"
          >
            <IconPlus size={16} />
            <span>แจ้งปัญหาภัยแล้งใหม่</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xs">
        <div className="flex gap-1">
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
              className={`rounded-xl px-4 py-2 text-xs font-medium transition ${
                statusFilter === t.id
                  ? "bg-[#0F2942] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {isLocal && (
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setScope("my_area")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                scope === "my_area"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              เฉพาะเขตของฉัน
            </button>
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                scope === "all"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              ทั้งจังหวัด
            </button>
          </div>
        )}
      </div>

      {/* Issue Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {issues.map((iss) => (
          <div
            key={iss.id}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
          >
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ISSUE_STATUS_META[iss.status].bg} ${ISSUE_STATUS_META[iss.status].text}`}
                  >
                    {ISSUE_STATUS_META[iss.status].label}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-slate-900">
                    {iss.title}
                  </h3>
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <IconMapPin size={13} />
                    <span>
                      {iss.subdistrict_name} อ.{iss.district_name}
                      {iss.village_name ? ` · ${iss.village_name}` : ""}
                    </span>
                  </div>
                </div>
                <div
                  className={`shrink-0 rounded-xl px-3.5 py-2 text-center ${
                    iss.status === "resolved"
                      ? "bg-emerald-50 text-emerald-700"
                      : iss.water_days_remaining < 7
                        ? "bg-red-50 text-red-700"
                        : "bg-amber-50 text-amber-800"
                  }`}
                >
                  <div className="text-xl font-semibold tabular-nums leading-none">
                    {iss.water_days_remaining}
                  </div>
                  <div className="mt-1 text-[10px] font-medium">วันน้ำเหลือ</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-base font-semibold tabular-nums text-slate-900">
                    {iss.affected_households.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">ครัวเรือน</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-base font-semibold tabular-nums text-slate-900">
                    {iss.affected_people.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">ประชากร (คน)</div>
                </div>
                <div className="rounded-xl bg-red-50/70 p-2.5">
                  <div className="text-base font-semibold tabular-nums text-red-700">
                    {iss.fragile_population.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-red-700/80">กลุ่มเปราะบาง</div>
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
                <p className="text-xs leading-relaxed text-slate-600">
                  {iss.description}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs">
                <span className="text-slate-600 truncate">
                  ผู้รายงาน:{" "}
                  <strong className="font-medium text-slate-900">
                    {iss.reporter_name}
                  </strong>
                </span>
                {iss.reporter_phone && (
                  <a
                    href={`tel:${iss.reporter_phone.replace(/[^0-9+]/g, "")}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    <IconPhone size={12} />
                    <span>{iss.reporter_phone}</span>
                  </a>
                )}
              </div>

              {iss.assigned_resources.length > 0 && (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 space-y-1">
                  <div className="text-xs font-semibold text-amber-900">
                    ทรัพยากรที่เข้าช่วยเหลือแล้ว ({iss.assigned_resources.length})
                  </div>
                  {iss.assigned_resources.map((ar) => (
                    <div key={ar.id} className="text-xs text-amber-900/90">
                      • {ar.name} ({ar.owner_name})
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
                      const sorted = [...resources].sort(
                        (a, b) =>
                          haversineKm(iss.latitude, iss.longitude, a.latitude, a.longitude) -
                          haversineKm(iss.latitude, iss.longitude, b.latitude, b.longitude),
                      );
                      setAssignForIssue(iss);
                      setSelectedResourceId(sorted[0].id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-700"
                  >
                    <IconTruck size={14} />
                    <span>ส่งทรัพยากรช่วย</span>
                  </button>
                )}
                {iss.can_manage && iss.status === "open" && (
                  <button
                    type="button"
                    onClick={() => updateStatus(iss, "in_progress")}
                    className="rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173a5c]"
                  >
                    เริ่มดำเนินการ
                  </button>
                )}
                {iss.can_manage && (
                  <button
                    type="button"
                    onClick={() => updateStatus(iss, "resolved")}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <IconCheck size={14} />
                    <span>แก้ไขแล้ว</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Resource Picker Modal (Sorted by Distance) */}
      {assignForIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                เลือกทรัพยากรที่จะส่งไปช่วย
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                เรียงจากใกล้จุดเกิดเหตุมากที่สุด · {assignForIssue.subdistrict_name} อ.
                {assignForIssue.district_name}
              </p>
            </div>
            <select
              value={selectedResourceId}
              onChange={(e) => setSelectedResourceId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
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
                    [~{km} กม.] {r.name} ({r.owner_name})
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignForIssue(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = resources.find((r) => r.id === selectedResourceId);
                  if (res) {
                    setBorrowModal({ resource: res, issueId: assignForIssue.id });
                  }
                  setAssignForIssue(null);
                }}
                className="rounded-xl bg-[#0F2942] px-5 py-2 text-xs font-medium text-white"
              >
                ถัดไป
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
