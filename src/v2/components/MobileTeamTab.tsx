import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import {
  ROLE_LABELS,
  type DistrictItem,
  type ManagedUser,
  type SubdistrictItem,
  type UserInviteRecord,
  type UserRole,
} from "../types";
import { ContactDirectoryModal } from "./ContactDirectoryModal";
import {
  IconCheck,
  IconClipboard,
  IconPhone,
  IconPlus,
  IconUsers,
  IconX,
} from "./Icons";
import { InviteQrModal } from "./InviteQrModal";

interface MobileTeamTabProps {
  onFlash: (msg: string) => void;
}

export function MobileTeamTab({ onFlash }: MobileTeamTabProps) {
  const { user, boundaryText } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const isAdmin = user?.role === "admin";
  const isAmphoe = user?.role === "amphoe_officer";
  const isTambon = user?.role === "tambon_officer";
  const canCreateInvite = isSuperAdmin || isAdmin || isAmphoe || isTambon;
  const canApprove = isSuperAdmin || isAdmin || isAmphoe;

  const [pending, setPending] = useState<ManagedUser[]>([]);
  const [officers, setOfficers] = useState<ManagedUser[]>([]);
  const [invites, setInvites] = useState<UserInviteRecord[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [subdistricts, setSubdistricts] = useState<SubdistrictItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [showContacts, setShowContacts] = useState(false);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [invRole, setInvRole] = useState<UserRole>(
    isTambon ? "tambon_officer" : isAmphoe ? "amphoe_officer" : "tambon_officer",
  );
  const [invDistrict, setInvDistrict] = useState(user?.districtCode || "");
  const [invSubdistrict, setInvSubdistrict] = useState(
    user?.subdistrictCode || "",
  );
  const [invMaxUses, setInvMaxUses] = useState(10);
  const [invDays, setInvDays] = useState(7);
  const [invBusy, setInvBusy] = useState(false);
  const [invError, setInvError] = useState("");
  const [qrInvite, setQrInvite] = useState<{
    invite: UserInviteRecord;
    areaLabel?: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, pRes, iRes, uRes] = await Promise.all([
        api.getDistricts().catch(() => ({ districts: [] })),
        canApprove
          ? api.getPendingUsers().catch(() => ({ pending: [] }))
          : Promise.resolve({ pending: [] }),
        canCreateInvite
          ? api.getInvites().catch(() => ({ invites: [] }))
          : Promise.resolve({ invites: [] }),
        canCreateInvite
          ? api.getUsers().catch(() => ({ users: [] }))
          : Promise.resolve({ users: [] }),
      ]);
      setDistricts(dRes.districts);
      setPending(pRes.pending);
      setInvites(iRes.invites);
      setOfficers(uRes.users);
    } finally {
      setLoading(false);
    }
  }, [canApprove, canCreateInvite]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!invDistrict) {
      setSubdistricts([]);
      return;
    }
    api
      .getSubdistricts(invDistrict)
      .then((r) => setSubdistricts(r.subdistricts))
      .catch(() => setSubdistricts([]));
  }, [invDistrict]);

  const handleApprove = async (
    target: ManagedUser,
    decision: "approved" | "rejected",
  ) => {
    try {
      await api.approveUser(target.id, decision);
      onFlash(
        decision === "approved"
          ? `อนุมัติ "${target.full_name}" เรียบร้อยแล้ว`
          : `ปฏิเสธคำขอของ "${target.full_name}" แล้ว`,
      );
      await load();
    } catch (err) {
      onFlash(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setInvError("");
    setInvBusy(true);
    try {
      const effectiveRole: UserRole = isTambon
        ? "tambon_officer"
        : isAmphoe
          ? "amphoe_officer"
          : invRole;
      const effectiveDist =
        isAmphoe || isTambon
          ? user.districtCode
          : effectiveRole === "amphoe_officer" ||
              effectiveRole === "tambon_officer"
            ? invDistrict || null
            : null;
      const effectiveSub = isTambon
        ? user.subdistrictCode
        : effectiveRole === "tambon_officer"
          ? invSubdistrict || null
          : null;

      const res = await api.createInvite({
        role: effectiveRole,
        district_code: effectiveDist,
        subdistrict_code: effectiveSub,
        organization: isTambon ? user.organization || "" : "",
        max_uses: invMaxUses,
        expires_days: invDays,
      });

      const distName =
        districts.find((d) => d.code === effectiveDist)?.name_th ||
        (effectiveDist && user.districtCode === effectiveDist
          ? user.districtName
          : null);
      const subName =
        subdistricts.find((s) => s.code === effectiveSub)?.name_th ||
        (effectiveSub && user.subdistrictCode === effectiveSub
          ? user.subdistrictName
          : null);
      const areaLabel = subName
        ? `${subName}${distName ? ` อ.${distName}` : ""}`
        : distName
          ? `อ.${distName}`
          : "ทั้งจังหวัดขอนแก่น";

      setShowInviteForm(false);
      setQrInvite({ invite: res.invite, areaLabel });
      onFlash("สร้างลิงก์เชิญและ QR Code เรียบร้อยแล้ว");
      await load();
    } catch (err) {
      setInvError(
        err instanceof Error ? err.message : "สร้างลิงก์เชิญไม่สำเร็จ",
      );
    } finally {
      setInvBusy(false);
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-3.5">
      {/* Quick Tools Strip */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowContacts(true)}
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold text-[#0F2942] shadow-xs active:scale-[0.99]"
        >
          <IconPhone size={15} />
          <span>สมุดติดต่อเจ้าหน้าที่</span>
        </button>
        <a
          href="/manual/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs font-semibold text-amber-900 shadow-xs active:scale-[0.99]"
        >
          <IconClipboard size={15} />
          <span>คู่มือการใช้งาน</span>
        </a>
      </div>

      {/* Create Invite Link + Auto QR */}
      {canCreateInvite && (
        <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900">
                เชิญเจ้าหน้าที่เข้าเขต (QR / LINE)
              </div>
              <div className="text-[11px] text-slate-500">
                สร้างลิงก์แล้วแสดง QR Code + ส่งเข้า LINE ทันที
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setInvError("");
                setInvRole(
                  isTambon
                    ? "tambon_officer"
                    : isAmphoe
                      ? "amphoe_officer"
                      : "tambon_officer",
                );
                setInvDistrict(user.districtCode || districts[0]?.code || "");
                setInvSubdistrict(user.subdistrictCode || "");
                setShowInviteForm(true);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              <IconPlus size={14} />
              <span>สร้าง QR เชิญ</span>
            </button>
          </div>

          {invites.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/60">
              {invites.slice(0, 5).map((inv) => {
                const areaText = inv.subdistrict_name
                  ? `${inv.subdistrict_name} อ.${inv.district_name}`
                  : inv.district_name
                    ? `อ.${inv.district_name}`
                    : "ทั้งจังหวัดขอนแก่น";
                return (
                  <div
                    key={inv.token}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {ROLE_LABELS[inv.role]}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {areaText} · ใช้แล้ว {inv.used_count}/{inv.max_uses}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setQrInvite({ invite: inv, areaLabel: areaText })
                      }
                      className="shrink-0 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      เปิด QR / LINE
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Pending Approvals (Super Admin / Admin / Amphoe) */}
      {canApprove && (
        <div className="space-y-2 rounded-2xl border border-amber-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-slate-900">
              คำขอลงทะเบียนรออนุมัติ
            </div>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
              {pending.length}
            </span>
          </div>
          {loading ? (
            <div className="py-3 text-center text-xs text-slate-400">
              กำลังโหลด...
            </div>
          ) : pending.length === 0 ? (
            <div className="rounded-xl bg-slate-50 py-3 text-center text-xs text-slate-500">
              ไม่มีคำขอค้างอนุมัติ
            </div>
          ) : (
            <div className="space-y-2">
              {pending.map((p) => (
                <div
                  key={p.id}
                  className="space-y-2 rounded-xl border border-amber-100 bg-amber-50/40 p-3"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {p.full_name}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {ROLE_LABELS[p.role]} · {p.organization}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {p.subdistrict_name ? `${p.subdistrict_name} ` : ""}
                      {p.district_name ? `อ.${p.district_name}` : ""}
                      {p.phone ? ` · ${p.phone}` : ""}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleApprove(p, "rejected")}
                      className="rounded-xl border border-red-200 bg-white py-1.5 text-xs font-semibold text-red-700"
                    >
                      ปฏิเสธ
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprove(p, "approved")}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-1.5 text-xs font-bold text-white"
                    >
                      <IconCheck size={13} />
                      <span>อนุมัติ</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Officer Roster in Area */}
      {canCreateInvite && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <IconUsers size={15} className="text-[#0F2942]" />
              <span>เจ้าหน้าที่ในเขต ({officers.length})</span>
            </div>
          </div>
          {loading ? (
            <div className="py-4 text-center text-xs text-slate-400">
              กำลังโหลดรายชื่อ...
            </div>
          ) : officers.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500">
              ยังไม่มีรายชื่อเจ้าหน้าที่
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {officers.slice(0, 20).map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-slate-900">
                      {o.full_name}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {ROLE_LABELS[o.role]} · {o.organization}
                    </div>
                  </div>
                  {o.phone && (
                    <a
                      href={`tel:${o.phone.replace(/[^0-9+]/g, "")}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1 text-[11px] font-medium text-white"
                    >
                      <IconPhone size={11} />
                      <span>โทร</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Invite Sheet (Works for ALL roles inside /mobile) */}
      {showInviteForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 sm:items-center sm:p-3">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="text-[11px] font-medium text-emerald-700">
                  เชิญทีมงานเข้าเขต (อนุมัติอัตโนมัติ)
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  สร้างลิงก์เชิญ & QR Code
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteForm(false)}
                aria-label="ปิดหน้าต่าง"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200"
              >
                <IconX size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateInvite} className="mt-3.5 space-y-3 text-xs">
              {invError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {invError}
                </div>
              )}

              {isTambon || isAmphoe ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="font-bold text-slate-900">
                    บทบาท: {ROLE_LABELS[user.role]}
                  </div>
                  <div className="mt-0.5 text-slate-600">
                    พื้นที่: {boundaryText}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      บทบาทที่จะได้รับ
                    </label>
                    <select
                      value={invRole}
                      onChange={(e) => setInvRole(e.target.value as UserRole)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="tambon_officer">เจ้าหน้าที่ตำบล</option>
                      <option value="amphoe_officer">เจ้าหน้าที่อำเภอ</option>
                      <option value="admin">ผู้ดูแลระบบ (ปภ.จังหวัด)</option>
                      <option value="executive">ผู้บริหารจังหวัด</option>
                    </select>
                  </div>
                  {(invRole === "amphoe_officer" ||
                    invRole === "tambon_officer") && (
                    <div
                      className={
                        invRole === "tambon_officer"
                          ? "grid grid-cols-2 gap-2"
                          : ""
                      }
                    >
                      <div>
                        <label className="mb-1 block font-semibold text-slate-700">
                          อำเภอ
                        </label>
                        <select
                          required
                          value={invDistrict}
                          onChange={(e) => {
                            setInvDistrict(e.target.value);
                            setInvSubdistrict("");
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="">— เลือกอำเภอ —</option>
                          {districts.map((d) => (
                            <option key={d.code} value={d.code}>
                              อ.{d.name_th}
                            </option>
                          ))}
                        </select>
                      </div>
                      {invRole === "tambon_officer" && (
                        <div>
                          <label className="mb-1 block font-semibold text-slate-700">
                            ตำบล
                          </label>
                          <select
                            required
                            value={invSubdistrict}
                            onChange={(e) => setInvSubdistrict(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="">— เลือกตำบล —</option>
                            {subdistricts.map((s) => (
                              <option key={s.code} value={s.code}>
                                {s.name_th}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    จำกัดจำนวน (คน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={invMaxUses}
                    onChange={(e) => setInvMaxUses(Number(e.target.value) || 5)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    หมดอายุใน (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={invDays}
                    onChange={(e) => setInvDays(Number(e.target.value) || 7)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={invBusy}
                className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                {invBusy ? "กำลังสร้าง..." : "สร้างลิงก์และแสดง QR Code"}
              </button>
            </form>
          </div>
        </div>
      )}

      {qrInvite && (
        <InviteQrModal
          invite={qrInvite.invite}
          areaLabel={qrInvite.areaLabel}
          onClose={() => setQrInvite(null)}
        />
      )}

      {showContacts && (
        <ContactDirectoryModal onClose={() => setShowContacts(false)} />
      )}
    </div>
  );
}
