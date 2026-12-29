import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import {
  IconClipboard,
  IconMapPin,
  IconShield,
  IconSmartphone,
} from "../components/Icons";
import { ROLE_LABELS, type DemoAccount, type UserRole } from "../types";

const DEMO_ROLE_CONFIG: Array<{
  role: UserRole;
  preferredUsername: string;
  badgeClass: string;
  desc: string;
}> = [
  {
    role: "super_admin",
    preferredUsername: "superadmin",
    badgeClass: "bg-purple-400/20 text-purple-200 ring-1 ring-purple-300/30",
    desc: "จัดการบัญชีผู้ใช้งานทั้งหมดและควบคุมระบบ",
  },
  {
    role: "executive",
    preferredUsername: "executive",
    badgeClass: "bg-indigo-400/20 text-indigo-200 ring-1 ring-indigo-300/30",
    desc: "ดูภาพรวมสถานการณ์และรายงานสรุปทั้ง 26 อำเภอ",
  },
  {
    role: "admin",
    preferredUsername: "admin",
    badgeClass: "bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30",
    desc: "ยืนยันเหตุและจัดสรร/ยืมทรัพยากรทั้งจังหวัด",
  },
  {
    role: "amphoe_officer",
    preferredUsername: "amphoe_banphai",
    badgeClass: "bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/30",
    desc: "ตรวจสอบเหตุและจัดการทรัพยากรภายในอำเภอ",
  },
  {
    role: "tambon_officer",
    preferredUsername: "tambon_dongkheng",
    badgeClass: "bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/30",
    desc: "แจ้งเหตุภัยแล้งและอัปเดตสถานะในเขตตำบล",
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getDemoAccounts()
      .then((res) => setAccounts(res.accounts))
      .catch(() => {});
  }, []);

  const roleDemoItems = useMemo(() => {
    return DEMO_ROLE_CONFIG.map((cfg) => {
      const account =
        accounts.find((a) => a.username === cfg.preferredUsername) ||
        accounts.find((a) => a.role === cfg.role) ||
        null;
      return { ...cfg, account };
    }).filter((item) => item.account !== null);
  }, [accounts]);

  const doLogin = async (u: string, p: string, goMobile = false) => {
    setError("");
    setBusy(true);
    try {
      await login(u, p);
      navigate(goMobile ? "/mobile" : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
      {/* Left: Executive Dark Navy Hero & Quick Demo Switcher */}
      <div className="relative overflow-hidden lg:col-span-7 bg-gradient-to-br from-[#091A2B] via-[#0F2942] to-[#133554] text-white px-6 py-8 sm:px-10 lg:px-12 lg:py-10 flex flex-col justify-between">
        {/* Subtle atmospheric grid + amber/sky glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.85) 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-amber-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-sky-400/10 blur-3xl"
        />

        <div className="relative z-10 mx-auto w-full max-w-2xl space-y-6">
          {/* Official Crest & Title */}
          <div className="flex items-start gap-4">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-[#0F2942] shadow-lg shadow-amber-500/25">
              <IconShield size={26} />
            </div>
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/25">
                กรมป้องกันและบรรเทาสาธารณภัย · จังหวัดขอนแก่น
              </div>
              <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-white leading-snug">
                ระบบบริหารจัดการภัยแล้งและทรัพยากร
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                ติดตามจุดขาดแคลนน้ำ ตรวจสอบยืนยันเหตุ และประสานจัดสรรรถน้ำ–เครื่องจักรข้ามพื้นที่แบบเรียลไทม์
              </p>
            </div>
          </div>

          {/* Coverage Stats Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { value: "26", label: "อำเภอครอบคลุม" },
              { value: "199", label: "ตำบล / อปท." },
              { value: "2,469", label: "หมู่บ้านเป้าหมาย" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-2.5 backdrop-blur-xs"
              >
                <div className="text-xl font-bold tabular-nums text-white">
                  {stat.value}
                </div>
                <div className="text-[11px] text-slate-300">{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Compact Glassmorphic Demo Role Switcher */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                ทดลองเข้าใช้งานตามบทบาท (Demo)
              </span>
              <span className="text-[11px] text-slate-400">
                คลิกเพื่อเข้าสู่ระบบทันที
              </span>
            </div>

            <div className="space-y-2">
              {roleDemoItems.map(({ role, badgeClass, desc, account }) => {
                if (!account) return null;
                const isLocal =
                  role === "tambon_officer" || role === "amphoe_officer";
                const areaLabel = account.subdistrict_name
                  ? `${account.subdistrict_name} อ.${account.district_name}`
                  : account.district_name
                    ? `อ.${account.district_name}`
                    : "ทั้งจังหวัดขอนแก่น";

                return (
                  <div
                    key={role}
                    className="group flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 transition hover:border-white/20 hover:bg-white/[0.09]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                        >
                          {ROLE_LABELS[role]}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          @{account.username}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-400">
                          <IconMapPin size={10} />
                          <span>{areaLabel}</span>
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-200/90 truncate">
                        {desc}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          doLogin(account.username, "ddpm1234", false)
                        }
                        className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F2942] shadow-xs transition hover:bg-amber-400 hover:text-[#0F2942] disabled:opacity-50"
                      >
                        เข้าใช้งาน
                      </button>
                      {isLocal && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            doLogin(account.username, "ddpm1234", true)
                          }
                          title="เปิดโหมดมือถือภาคสนาม"
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-400/25 disabled:opacity-50"
                        >
                          <IconSmartphone size={13} />
                          <span>มือถือ</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Left Footer Links */}
        <div className="relative z-10 mx-auto mt-6 flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/manual/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20"
            >
              <IconClipboard size={13} />
              <span>คู่มือการใช้งานระบบ (PDF)</span>
            </a>
            <Link
              to="/line-report"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-400/20"
            >
              <span>แจ้งเหตุผ่าน LINE (@201blisz)</span>
            </Link>
          </div>
          <span className="text-[11px] text-slate-400">
            DDPM Khon Kaen Platform v2
          </span>
        </div>
      </div>

      {/* Right: Clean Centered Officer Sign-In Panel */}
      <div className="lg:col-span-5 flex items-center justify-center px-6 py-10 sm:px-10 bg-slate-50">
        <div className="w-full max-w-md space-y-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-7 sm:p-8 shadow-sm">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                เข้าสู่ระบบสำหรับเจ้าหน้าที่
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                กรอกชื่อผู้ใช้หรือเบอร์โทรศัพท์ที่ลงทะเบียนไว้กับหน่วยงาน
              </p>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                doLogin(username, password, false);
              }}
              className="mt-6 space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  ชื่อผู้ใช้ หรือ เบอร์โทรศัพท์
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="เช่น 0897112233 หรือ admin"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 transition focus:border-[#0F2942] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  รหัสผ่าน
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 transition focus:border-[#0F2942] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#0F2942] py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#173a5c] disabled:opacity-50"
              >
                {busy ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบ"}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] text-slate-400">
                เจ้าหน้าที่ใหม่ยังไม่มีบัญชี?
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <Link
              to="/register"
              className="flex w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-[#0F2942] transition hover:border-slate-300 hover:bg-slate-100"
            >
              ลงทะเบียนบัญชีเจ้าหน้าที่ใหม่ (อำเภอ / ตำบล)
            </Link>

            <div className="mt-5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-center text-[11px] text-slate-500">
              รหัสผ่านสำหรับบัญชีทดสอบทุกบทบาท:{" "}
              <code className="rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold text-slate-800">
                ddpm1234
              </code>
            </div>
          </div>

          <div className="text-center text-xs text-slate-500">
            ต้องการดูขั้นตอนการใช้งาน?{" "}
            <a
              href="/manual/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0F2942] underline underline-offset-2 hover:text-amber-700"
            >
              เปิดคู่มือการใช้งานระบบ (เปิดดู / พิมพ์ PDF)
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
