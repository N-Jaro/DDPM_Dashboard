import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import {
  ISSUE_STATUS_META,
  RESOURCE_STATUS_META,
  ROLE_LABELS,
  type DroughtIssue,
  type ResourceRecord,
  type ResourceStatus,
} from "../types";

type MobileTab = "issues" | "resources" | "track";

export function MobileOfficerPage() {
  const { user, logout, canWrite, boundaryText } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<MobileTab>("issues");
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [borrowItem, setBorrowItem] = useState<ResourceRecord | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [toast, setToast] = useState("");

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const load = useCallback(async () => {
    const scope =
      user?.role === "tambon_officer" || user?.role === "amphoe_officer"
        ? "my_area"
        : "all";
    const [issRes, resRes] = await Promise.all([
      api.getIssues({ scope }),
      api.getResources({ scope }),
    ]);
    setIssues(issRes.issues);
    setResources(resRes.resources);
  }, [user?.role]);

  useEffect(() => {
    load();
  }, [load]);

  const activeIssues = issues.filter((i) => i.status !== "resolved");

  const handleResourceStatus = async (
    r: ResourceRecord,
    status: ResourceStatus,
  ) => {
    setBusyId(r.id);
    try {
      await api.updateResourceStatus(r.id, status);
      await load();
      flash(`อัปเดต "${r.name}" เป็น ${RESOURCE_STATUS_META[status].label} แล้ว`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (r: ResourceRecord) => {
    setBusyId(r.id);
    try {
      await api.returnResource(r.id);
      await load();
      flash(`ส่งคืน "${r.name}" กลับต้นสังกัดแล้ว`);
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
      flash(`อัปเดตวันน้ำคงเหลือเป็น ${nextDays} วันแล้ว ✓`);
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueStatus = async (
    iss: DroughtIssue,
    status: DroughtIssue["status"],
  ) => {
    setBusyId(iss.id);
    try {
      await api.updateIssue(iss.id, {
        status,
        note:
          status === "resolved"
            ? "เจ้าหน้าที่พื้นที่ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว"
            : "เจ้าหน้าที่พื้นที่กำลังเข้าดำเนินการ",
      });
      await load();
      flash("อัปเดตสถานะเรื่องแจ้งเหตุแล้ว ✓");
    } finally {
      setBusyId(null);
    }
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center">
      <div className="w-full max-w-md min-h-screen bg-slate-50 shadow-xl flex flex-col relative pb-24">
        {/* Mobile Header */}
        <header className="sticky top-0 z-20 bg-blue-800 px-4 py-4 text-white shadow">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-blue-200">
                ปภ. ขอนแก่น · แอปเจ้าหน้าที่พื้นที่
              </div>
              <div className="text-base font-bold leading-snug">
                {boundaryText}
              </div>
              <div className="text-[11px] text-blue-100">
                {user.fullName} ({ROLE_LABELS[user.role]})
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Link
                to="/"
                className="rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
              >
                🖥️ หน้าเว็บหลัก
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate("/login");
                }}
                className="text-[11px] text-blue-200 underline"
              >
                เปลี่ยนผู้ใช้
              </button>
            </div>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="sticky top-[84px] z-20 mx-3 mt-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-xs font-bold text-white shadow-lg">
            {toast}
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 p-4 space-y-4">
          {tab === "issues" && (
            <>
              {canWrite ? (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="w-full rounded-2xl bg-red-600 py-4 px-5 text-lg font-bold text-white shadow-md active:scale-[0.99] transition flex items-center justify-center gap-2"
                >
                  🚨 + แจ้งปัญหาภัยแล้งใหม่
                </button>
              ) : (
                <div className="rounded-2xl bg-blue-50 border border-blue-200 p-3.5 text-xs text-blue-900">
                  โหมดผู้บริหาร (ดูข้อมูลภาพรวม — สลับเป็นเจ้าหน้าที่ตำบล/อำเภอเพื่อทดสอบการแจ้งเหตุ)
                </div>
              )}

              <div>
                <h2 className="text-base font-bold text-slate-900 mb-2">
                  เหตุที่กำลังดูแล ({activeIssues.length})
                </h2>
                {activeIssues.length === 0 ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center text-sm font-semibold text-emerald-800">
                    พื้นที่ของคุณยังไม่มีเหตุภัยแล้งค้างดำเนินการ ✓
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeIssues.map((iss) => (
                      <div
                        key={iss.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-base font-bold text-slate-900">
                              {iss.title}
                            </div>
                            <div className="text-xs text-slate-500">
                              {iss.subdistrict_name} อ.{iss.district_name}
                              {iss.village_name ? ` · ${iss.village_name}` : ""}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white ${
                              iss.water_days_remaining < 7
                                ? "bg-red-600"
                                : "bg-orange-600"
                            }`}
                          >
                            เหลือ {iss.water_days_remaining} วัน
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="rounded-xl bg-slate-50 p-2">
                            <div className="text-base font-bold text-slate-900">
                              {iss.affected_households}
                            </div>
                            <div className="text-slate-500">ครัวเรือน</div>
                          </div>
                          <div className="rounded-xl bg-slate-50 p-2">
                            <div className="text-base font-bold text-slate-900">
                              {iss.affected_people}
                            </div>
                            <div className="text-slate-500">คน</div>
                          </div>
                          <div className="rounded-xl bg-red-50 p-2">
                            <div className="text-base font-bold text-red-700">
                              {iss.fragile_population}
                            </div>
                            <div className="text-red-700">เปราะบาง</div>
                          </div>
                        </div>

                        {iss.photo_data && (
                          <img
                            src={iss.photo_data}
                            alt="ภาพถ่ายหน้างาน"
                            className="h-36 w-full rounded-xl object-cover border border-slate-200"
                          />
                        )}

                        {iss.can_manage && (
                          <div className="flex items-center justify-between rounded-xl bg-red-50/70 border border-red-100 px-3 py-2 text-xs">
                            <span className="font-bold text-red-900">
                              ปรับวันน้ำคงเหลือด่วน:
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() => handleAdjustWaterDays(iss, -1)}
                                className="rounded-lg bg-white border border-red-200 px-3 py-1.5 font-bold text-red-700"
                              >
                                −1 วัน
                              </button>
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() => handleAdjustWaterDays(iss, 1)}
                                className="rounded-lg bg-white border border-red-200 px-3 py-1.5 font-bold text-red-700"
                              >
                                +1 วัน
                              </button>
                            </div>
                          </div>
                        )}

                        {iss.can_manage && (
                          <div className="grid grid-cols-2 gap-2">
                            {iss.status === "open" && (
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() =>
                                  handleIssueStatus(iss, "in_progress")
                                }
                                className="rounded-xl bg-blue-700 py-3 text-xs font-bold text-white"
                              >
                                กำลังเข้าช่วย
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === iss.id}
                              onClick={() => handleIssueStatus(iss, "resolved")}
                              className={`rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white ${
                                iss.status === "open" ? "" : "col-span-2"
                              }`}
                            >
                              ✓ แก้ไขเรียบร้อยแล้ว
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "resources" && (
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  ทรัพยากรในเขตพื้นที่ ({resources.length})
                </h2>
                <p className="text-xs text-slate-500">
                  แตะปุ่มเพื่อเปลี่ยนสถานะได้ทันทีใน 1 ครั้ง
                </p>
              </div>

              {resources.map((r) => {
                const meta = RESOURCE_STATUS_META[r.status];
                return (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-base font-bold text-slate-900">
                          {r.name}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          เจ้าของ: <strong>{r.owner_name}</strong>
                        </div>
                        <div className="text-xs text-slate-500">
                          อยู่ปัจจุบัน: {r.current_location_label}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${meta.bg} ${meta.text}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    {r.is_borrowed && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900">
                        🔄 ถูกยืมไปช่วยงานโดย: {r.borrowed_by_org}
                      </div>
                    )}

                    {r.can_manage && (
                      <div className="space-y-2">
                        {!r.is_borrowed && (
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { st: "available", label: "✓ พร้อมใช้" },
                                { st: "in_use", label: "กำลังใช้" },
                                { st: "maintenance", label: "ซ่อมบำรุง" },
                              ] as const
                            ).map((b) => (
                              <button
                                key={b.st}
                                type="button"
                                disabled={busyId === r.id}
                                onClick={() => handleResourceStatus(r, b.st)}
                                className={`rounded-xl py-3 text-xs font-bold ${
                                  r.status === b.st
                                    ? "bg-slate-900 text-white"
                                    : "bg-slate-100 text-slate-700"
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
                            className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white"
                          >
                            ✓ ส่งคืนต้นสังกัดแล้ว
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setBorrowItem(r)}
                            className="w-full rounded-xl bg-amber-600 py-3 text-sm font-bold text-white"
                          >
                            🔄 ส่งไปช่วยพื้นที่อื่น / ให้ยืม
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === "track" && (
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                ติดตามประวัติเหตุภัยแล้งทั้งหมด ({issues.length})
              </h2>
              {issues.map((iss) => (
                <div
                  key={iss.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${ISSUE_STATUS_META[iss.status].bg} ${ISSUE_STATUS_META[iss.status].text}`}
                    >
                      {ISSUE_STATUS_META[iss.status].label}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      น้ำเหลือ {iss.water_days_remaining} วัน
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {iss.title}
                  </div>
                  <div className="text-xs text-slate-600">
                    {iss.subdistrict_name} อ.{iss.district_name} ·{" "}
                    {iss.affected_households} ครัวเรือน / {iss.affected_people} คน /
                    เปราะบาง {iss.fragile_population} คน
                  </div>
                  {iss.assigned_resources.length > 0 && (
                    <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                      ทรัพยากรสนับสนุน:{" "}
                      {iss.assigned_resources.map((a) => a.name).join(", ")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Bottom Navigation Bar (Thumb-Friendly) */}
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 grid grid-cols-3 border-t border-slate-200 bg-white shadow-lg">
          {[
            { id: "issues", icon: "🚨", label: "แจ้งเหตุ" },
            { id: "resources", icon: "🚒", label: "ทรัพยากร" },
            { id: "track", icon: "📋", label: "ติดตาม" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as MobileTab)}
              className={`py-3 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
                tab === item.id
                  ? "text-blue-700 border-t-2 border-blue-700 bg-blue-50/40"
                  : "text-slate-500"
              }`}
            >
              <span className="text-xl leading-none">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {showCreate && (
          <CreateIssueWizard
            compact
            onClose={() => setShowCreate(false)}
            onCreated={() => {
              load();
              flash("ส่งแจ้งปัญหาภัยแล้งขึ้นแผนที่เรียบร้อยแล้ว ✓");
            }}
          />
        )}

        {borrowItem && (
          <BorrowResourceModal
            resource={borrowItem}
            issues={issues}
            onClose={() => setBorrowItem(null)}
            onSuccess={() => {
              load();
              flash("บันทึกการให้ยืมทรัพยากรเรียบร้อยแล้ว ✓");
            }}
          />
        )}
      </div>
    </div>
  );
}
