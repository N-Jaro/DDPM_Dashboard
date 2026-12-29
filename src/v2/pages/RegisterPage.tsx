import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, setStoredToken } from "../api";
import { IconCheck, IconMapPin, IconShield } from "../components/Icons";
import {
  ROLE_LABELS,
  type DistrictItem,
  type SubdistrictItem,
  type UserInviteRecord,
  type UserRole,
} from "../types";

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const inviteToken = (searchParams.get("invite") || "").trim();

  const [invite, setInvite] = useState<UserInviteRecord | null>(null);
  const [inviteError, setInviteError] = useState("");
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [subdistricts, setSubdistricts] = useState<SubdistrictItem[]>([]);

  const [role, setRole] = useState<UserRole>("tambon_officer");
  const [districtCode, setDistrictCode] = useState("");
  const [subdistrictCode, setSubdistrictCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [lineId, setLineId] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedMsg, setSubmittedMsg] = useState("");
  const [submittedUsername, setSubmittedUsername] = useState("");

  useEffect(() => {
    api
      .getPublicDistricts()
      .then((r) => setDistricts(r.districts))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!inviteToken) return;
    api
      .getInvite(inviteToken)
      .then((r) => {
        setInvite(r.invite);
        setRole(r.invite.role);
        setDistrictCode(r.invite.district_code || "");
        setSubdistrictCode(r.invite.subdistrict_code || "");
        if (r.invite.organization) setOrganization(r.invite.organization);
      })
      .catch((err) => {
        setInviteError(
          err instanceof Error ? err.message : "ลิงก์เชิญไม่ถูกต้องหรือหมดอายุแล้ว",
        );
      });
  }, [inviteToken]);

  useEffect(() => {
    if (!districtCode) {
      setSubdistricts([]);
      return;
    }
    api
      .getPublicSubdistricts(districtCode)
      .then((r) => setSubdistricts(r.subdistricts))
      .catch(() => setSubdistricts([]));
  }, [districtCode]);

  const autoFillOrg = (nextRole: UserRole, dCode: string, sCode: string) => {
    if (invite?.organization) return;
    const d = districts.find((x) => x.code === dCode);
    const s = subdistricts.find((x) => x.code === sCode);
    if (nextRole === "tambon_officer" && d && s) {
      setOrganization(`อบต.${s.name_th.replace(/^ต\./, "")} อ.${d.name_th}`);
    } else if (nextRole === "amphoe_officer" && d) {
      setOrganization(`ที่ทำการปกครองอำเภอ${d.name_th}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await api.registerOfficer({
        username: username.trim() || undefined,
        password,
        full_name: fullName.trim(),
        role,
        district_code: districtCode || null,
        subdistrict_code: role === "tambon_officer" ? subdistrictCode || null : null,
        organization: organization.trim(),
        phone: phone.trim(),
        line_id: lineId.trim().replace(/^@/, ""),
        invite_token: invite ? invite.token : undefined,
      });

      if (res.autoApproved && res.token) {
        setStoredToken(res.token);
        window.location.href = "/";
        return;
      }
      setSubmittedMsg(
        res.message ||
          "ส่งคำขอลงทะเบียนเรียบร้อยแล้ว กรุณารอการอนุมัติจากผู้ดูแลระบบหรืออำเภอ",
      );
      setSubmittedUsername(res.username || phone.replace(/[^0-9]/g, ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "ลงทะเบียนไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F2942] px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-slate-950 shadow-sm">
            <IconShield size={22} />
          </div>
          <div>
            <div className="text-xs font-medium text-amber-700">
              ปภ. จังหวัดขอนแก่น · ศูนย์บริหารจัดการภัยแล้ง
            </div>
            <h1 className="mt-0.5 text-xl font-bold text-slate-900">
              ลงทะเบียนบัญชีเจ้าหน้าที่
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              ใช้เบอร์โทรศัพท์เข้าสู่ระบบได้ทันที ไม่ต้องจำชื่อผู้ใช้ที่ซับซ้อน
            </p>
          </div>
        </div>

        {inviteError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 space-y-2">
            <div className="font-semibold">{inviteError}</div>
            <div>
              คุณยังสามารถลงทะเบียนด้วยตนเองด้านล่างเพื่อให้เจ้าหน้าที่อำเภอหรือ ปภ.จังหวัด อนุมัติสิทธิ์ได้
            </div>
          </div>
        )}

        {invite && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-emerald-800">
              <IconCheck size={14} />
              <span>ได้รับลิงก์เชิญเฉพาะพื้นที่ (อนุมัติและเข้าใช้งานได้ทันที)</span>
            </div>
            <div className="flex items-center gap-1 text-emerald-900">
              <IconMapPin size={12} />
              <span>
                บทบาท: <strong>{ROLE_LABELS[invite.role]}</strong>
                {invite.subdistrict_name
                  ? ` · ${invite.subdistrict_name} อ.${invite.district_name}`
                  : invite.district_name
                    ? ` · อ.${invite.district_name}`
                    : " · ทั้งจังหวัดขอนแก่น"}
              </span>
            </div>
          </div>
        )}

        {submittedMsg ? (
          <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
              <IconCheck size={24} />
            </div>
            <h2 className="text-base font-bold text-emerald-950">
              ส่งคำขอลงทะเบียนเรียบร้อยแล้ว
            </h2>
            <p className="text-xs text-emerald-900 leading-relaxed">
              {submittedMsg}
            </p>
            <div className="rounded-xl bg-white px-4 py-2.5 text-xs text-slate-700">
              เมื่อได้รับอนุมัติ สามารถเข้าสู่ระบบด้วยเบอร์โทรหรือชื่อผู้ใช้{" "}
              <strong className="font-mono text-[#0F2942]">
                {submittedUsername}
              </strong>
            </div>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="w-full rounded-xl bg-[#0F2942] py-2.5 text-sm font-semibold text-white hover:bg-[#173a5c]"
            >
              กลับหน้าเข้าสู่ระบบ
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {!invite && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    ระดับหน่วยงาน *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRole("tambon_officer");
                        autoFillOrg("tambon_officer", districtCode, subdistrictCode);
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        role === "tambon_officer"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      เจ้าหน้าที่ตำบล (อบต./เทศบาล)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRole("amphoe_officer");
                        setSubdistrictCode("");
                        autoFillOrg("amphoe_officer", districtCode, "");
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        role === "amphoe_officer"
                          ? "border-sky-600 bg-sky-50 text-sky-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      เจ้าหน้าที่อำเภอ
                    </button>
                  </div>
                </div>

                <div
                  className={
                    role === "tambon_officer" ? "grid grid-cols-2 gap-2.5" : ""
                  }
                >
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      อำเภอ *
                    </label>
                    <select
                      required
                      value={districtCode}
                      onChange={(e) => {
                        setDistrictCode(e.target.value);
                        setSubdistrictCode("");
                        autoFillOrg(role, e.target.value, "");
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
                  {role === "tambon_officer" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        ตำบล *
                      </label>
                      <select
                        required
                        value={subdistrictCode}
                        onChange={(e) => {
                          setSubdistrictCode(e.target.value);
                          autoFillOrg(role, districtCode, e.target.value);
                        }}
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
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                ชื่อ-นามสกุล *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="เช่น นายสมชาย ใจดี"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                หน่วยงาน
              </label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="เช่น อบต.ดงเค็ง อ.หนองสองห้อง"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  เบอร์โทรศัพท์ * (ใช้เข้าสู่ระบบได้)
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08x-xxx-xxxx"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  LINE ID
                </label>
                <input
                  type="text"
                  value={lineId}
                  onChange={(e) => setLineId(e.target.value)}
                  placeholder="เช่น somchai.kk"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  ตั้งรหัสผ่าน * (อย่างน้อย 6 ตัว)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  ชื่อผู้ใช้ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="เว้นว่าง = ใช้เบอร์โทร"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#0F2942] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#173a5c] disabled:opacity-50"
            >
              {submitting
                ? "กำลังบันทึก..."
                : invite
                  ? "ยืนยันลงทะเบียนและเข้าใช้งานทันที"
                  : "ส่งคำขอลงทะเบียนเจ้าหน้าที่"}
            </button>

            <div className="pt-1 text-center text-xs text-slate-500">
              มีบัญชีอยู่แล้ว?{" "}
              <Link
                to="/login"
                className="font-semibold text-[#0F2942] hover:underline"
              >
                กลับไปหน้าเข้าสู่ระบบ
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
