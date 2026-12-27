import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { CreateIssueWizard } from "../components/CreateIssueWizard";
import { WaterLevelBox } from "../components/WaterLevelBox";
import {
  IconAlert,
  IconCheck,
  IconList,
  IconLogOut,
  IconMap,
  IconPlus,
  IconSwap,
  IconTruck,
} from "../components/Icons";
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
      flash(`อัปเดต "${r.name}" เป็น ${RESOURCE_STATUS_META[status].label}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (r: ResourceRecord) => {
    setBusyId(r.id);
    try {
      await api.returnResource(r.id);
      await load();
      flash(
        r.is_borrowed
          ? `ส่งคืน "${r.name}" กลับต้นสังกัดแล้ว`
          : `"${r.name}" เสร็จภารกิจ กลับพร้อมใช้แล้ว`,
      );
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
      flash(`อัปเดตวันน้ำคงเหลือเป็น ${nextDays} วันแล้ว`);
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
      flash("อัปเดตสถานะเรื่องแจ้งเหตุแล้ว");
    } finally {
      setBusyId(null);
    }
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-200/70 flex justify-center">
      <div className="relative flex min-h-screen w-full max-w-md flex-col bg-[#F4F6F9] pb-24 shadow-2xl">
        {/* Mobile Navy Header */}
        <header className="sticky top-0 z-20 bg-[#0F2942] px-4 py-4 text-white shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-amber-300">
                ปภ. ขอนแก่น · แอปเจ้าหน้าที่พื้นที่
              </div>
              <div className="mt-0.5 text-base font-semibold leading-snug truncate">
                {boundaryText}
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {user.fullName} · {ROLE_LABELS[user.role]}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <Link
                to="/"
                className="inline-flex items-center gap-1 rounded-lg bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
              >
                <IconMap size={12} />
                <span>หน้าเว็บหลัก</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate("/login");
                }}
                className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
              >
                <IconLogOut size={12} />
                <span>สลับผู้ใช้</span>
              </button>
            </div>
          </div>
        </header>

        {toast && (
          <div className="sticky top-[92px] z-20 mx-4 mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-medium text-white shadow-lg">
            <IconCheck size={14} className="text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        <div className="flex-1 p-4 space-y-4">
          {tab === "issues" && (
            <>
              {canWrite ? (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0F2942] py-4 px-5 text-base font-semibold text-white shadow-md active:scale-[0.99] transition"
                >
                  <IconPlus size={18} />
                  <span>แจ้งปัญหาภัยแล้งใหม่</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600">
                  โหมดผู้บริหาร (ดูข้อมูลภาพรวม — สลับเป็นเจ้าหน้าที่ตำบล/อำเภอเพื่อแจ้งเหตุ)
                </div>
              )}

              <div>
                <h2 className="mb-2.5 text-sm font-semibold text-slate-900">
                  เหตุที่กำลังดูแล ({activeIssues.length})
                </h2>
                {activeIssues.length === 0 ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center text-sm font-medium text-emerald-800">
                    พื้นที่ของคุณยังไม่มีเหตุภัยแล้งค้างดำเนินการ
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeIssues.map((iss) => (
                      <div
                        key={iss.id}
                        className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {iss.title}
                            </div>
                            <div className="text-xs text-slate-500">
                              {iss.subdistrict_name} อ.{iss.district_name}
                              {iss.village_name ? ` · ${iss.village_name}` : ""}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              iss.water_days_remaining < 7
                                ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                                : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                            }`}
                          >
                            เหลือ {iss.water_days_remaining} วัน
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="rounded-xl bg-slate-50 p-2">
                            <div className="text-base font-semibold tabular-nums text-slate-900">
                              {iss.affected_households}
                            </div>
                            <div className="text-[11px] text-slate-500">ครัวเรือน</div>
                          </div>
                          <div className="rounded-xl bg-slate-50 p-2">
                            <div className="text-base font-semibold tabular-nums text-slate-900">
                              {iss.affected_people}
                            </div>
                            <div className="text-[11px] text-slate-500">คน</div>
                          </div>
                          <div className="rounded-xl bg-red-50/70 p-2">
                            <div className="text-base font-semibold tabular-nums text-red-700">
                              {iss.fragile_population}
                            </div>
                            <div className="text-[11px] text-red-700/80">เปราะบาง</div>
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
                          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                            <span className="font-medium text-slate-700">
                              ปรับวันน้ำคงเหลือ
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() => handleAdjustWaterDays(iss, -1)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700"
                              >
                                −1 วัน
                              </button>
                              <button
                                type="button"
                                disabled={busyId === iss.id}
                                onClick={() => handleAdjustWaterDays(iss, 1)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700"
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
                                className="rounded-xl bg-[#0F2942] py-2.5 text-xs font-medium text-white"
                              >
                                กำลังเข้าช่วย
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === iss.id}
                              onClick={() => handleIssueStatus(iss, "resolved")}
                              className={`flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white ${
                                iss.status === "open" ? "" : "col-span-2"
                              }`}
                            >
                              <IconCheck size={14} />
                              <span>แก้ไขแล้ว</span>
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
                <h2 className="text-sm font-semibold text-slate-900">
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
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {r.name}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          เจ้าของ: <span className="text-slate-700">{r.owner_name}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          ตำแหน่งปัจจุบัน: {r.current_location_label}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.bg} ${meta.text}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    {r.category === "water_source" && (
                      <WaterLevelBox
                        resource={r}
                        onUpdated={() => {
                          load();
                          flash(`อัปเดตปริมาณน้ำ "${r.name}" แล้ว`);
                        }}
                        compact
                      />
                    )}

                    {r.is_borrowed && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                        ถูกยืมใช้งานโดย: {r.borrowed_by_org}
                      </div>
                    )}
                    {!r.is_borrowed &&
                      r.status === "in_use" &&
                      r.borrowed_issue_title && (
                        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900">
                          กำลังปฏิบัติงานในพื้นที่: {r.borrowed_issue_title}
                        </div>
                      )}

                    {r.can_manage && r.category !== "water_source" && (
                      <div className="space-y-2">
                        {!r.is_borrowed && (
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { st: "available", label: "พร้อมใช้" },
                                { st: "in_use", label: "กำลังใช้" },
                                { st: "maintenance", label: "ซ่อมบำรุง" },
                              ] as const
                            ).map((b) => (
                              <button
                                key={b.st}
                                type="button"
                                disabled={busyId === r.id}
                                onClick={() => handleResourceStatus(r, b.st)}
                                className={`rounded-xl py-2.5 text-xs font-medium ${
                                  r.status === b.st
                                    ? "bg-[#0F2942] text-white"
                                    : "bg-slate-100 text-slate-600"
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
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white"
                          >
                            <IconCheck size={14} />
                            <span>ส่งคืนต้นสังกัดแล้ว</span>
                          </button>
                        ) : r.status === "in_use" && r.borrowed_issue_id ? (
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => handleReturn(r)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-medium text-white"
                          >
                            <IconCheck size={14} />
                            <span>เสร็จภารกิจ / กลับพร้อมใช้</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setBorrowItem(r)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-xs font-medium text-amber-900"
                          >
                            <IconSwap size={14} />
                            <span>ส่งช่วยพื้นที่ / ให้ยืม</span>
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
              <h2 className="text-sm font-semibold text-slate-900">
                ติดตามประวัติเหตุภัยแล้งทั้งหมด ({issues.length})
              </h2>
              {issues.map((iss) => (
                <div
                  key={iss.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ISSUE_STATUS_META[iss.status].bg} ${ISSUE_STATUS_META[iss.status].text}`}
                    >
                      {ISSUE_STATUS_META[iss.status].label}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      น้ำเหลือ {iss.water_days_remaining} วัน
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {iss.title}
                  </div>
                  <div className="text-xs text-slate-500">
                    {iss.subdistrict_name} อ.{iss.district_name} ·{" "}
                    {iss.affected_households} ครัวเรือน / {iss.affected_people} คน /
                    เปราะบาง {iss.fragile_population}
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

        {/* Clean Bottom Tab Bar */}
        <nav className="fixed bottom-0 left-1/2 z-30 grid w-full max-w-md -translate-x-1/2 grid-cols-3 border-t border-slate-200 bg-white shadow-lg">
          {[
            { id: "issues", Icon: IconAlert, label: "แจ้งเหตุ" },
            { id: "resources", Icon: IconTruck, label: "ทรัพยากร" },
            { id: "track", Icon: IconList, label: "ติดตาม" },
          ].map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as MobileTab)}
              className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-medium transition ${
                tab === id
                  ? "border-t-2 border-[#0F2942] bg-slate-50 text-[#0F2942]"
                  : "text-slate-500"
              }`}
            >
              <Icon size={19} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {showCreate && (
          <CreateIssueWizard
            compact
            onClose={() => setShowCreate(false)}
            onCreated={() => {
              load();
              flash("ส่งแจ้งปัญหาภัยแล้งขึ้นแผนที่เรียบร้อยแล้ว");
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
              flash("บันทึกการให้ยืมทรัพยากรเรียบร้อยแล้ว");
            }}
          />
        )}
      </div>
    </div>
  );
}
