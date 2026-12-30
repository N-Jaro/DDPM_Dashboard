import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import {
  IconClipboard,
  IconMap,
  IconMapPin,
  IconShield,
  IconSmartphone,
  IconTruck,
} from "../components/Icons";
import { ROLE_LABELS, type DemoAccount, type UserRole } from "../types";
import {
  isMobileViewport,
  prefersDesktop,
  setPreferDesktop,
} from "../utils/device";

const DEMO_ROLE_CONFIG: Array<{
  role: UserRole;
  preferredUsername: string;
  badgeClass: string;
}> = [
  {
    role: "super_admin",
    preferredUsername: "superadmin",
    badgeClass: "bg-purple-100 text-purple-800",
  },
  {
    role: "executive",
    preferredUsername: "executive",
    badgeClass: "bg-indigo-100 text-indigo-800",
  },
  {
    role: "admin",
    preferredUsername: "admin",
    badgeClass: "bg-amber-100 text-amber-900",
  },
  {
    role: "amphoe_officer",
    preferredUsername: "amphoe_banphai",
    badgeClass: "bg-sky-100 text-sky-900",
  },
  {
    role: "tambon_officer",
    preferredUsername: "tambon_dongkheng",
    badgeClass: "bg-emerald-100 text-emerald-900",
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [showDemo, setShowDemo] = useState(
    () => searchParams.get("demo") === "1",
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!showDemo || accounts.length > 0) return;
    api
      .getDemoAccounts()
      .then((res) => setAccounts(res.accounts))
      .catch(() => {});
  }, [showDemo, accounts.length]);

  const roleDemoItems = useMemo(() => {
    return DEMO_ROLE_CONFIG.map((cfg) => {
      const account =
        accounts.find((a) => a.username === cfg.preferredUsername) ||
        accounts.find((a) => a.role === cfg.role) ||
        null;
      return { ...cfg, account };
    }).filter((item) => item.account !== null);
  }, [accounts]);

  const doLogin = async (u: string, p: string, goMobile?: boolean) => {
    setError("");
    setBusy(true);
    try {
      await login(u, p);
      if (goMobile === true) {
        setPreferDesktop(false);
        navigate("/mobile");
      } else if (goMobile === false) {
        setPreferDesktop(true);
        navigate("/");
      } else {
        const shouldMobile = isMobileViewport() && !prefersDesktop();
        navigate(shouldMobile ? "/mobile" : "/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
      {/* Left: Official Government Command Portal Hero */}
      <div className="relative overflow-hidden lg:col-span-7 bg-gradient-to-br from-[#081726] via-[#0F2942] to-[#133554] text-white px-6 py-10 sm:px-12 lg:px-14 lg:py-12 flex flex-col justify-between">
        {/* Subtle dot grid + warm/sky atmospheric glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 h-96 w-96 rounded-full bg-amber-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl"
        />

        {/* Top Official Identity */}
        <div className="relative z-10 mx-auto w-full max-w-xl">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-[#0F2942] shadow-lg shadow-amber-500/25">
              <IconShield size={25} />
            </div>
            <div>
              <div className="text-xs font-semibold tracking-wide text-amber-300">
                กรมป้องกันและบรรเทาสาธารณภัย
              </div>
              <div className="text-sm font-medium text-slate-200">
                สำนักงาน ปภ. จังหวัดขอนแก่น
              </div>
            </div>
          </div>
        </div>

        {/* Center Hero Copy + Coverage Stats + 3 Capabilities */}
        <div className="relative z-10 mx-auto my-10 w-full max-w-xl space-y-7">
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
              ระบบบริหารจัดการภัยแล้ง
              <span className="block text-amber-300">และทรัพยากรจังหวัดขอนแก่น</span>
            </h1>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-300">
              ศูนย์รวมข้อมูลจุดขาดแคลนน้ำ รถบรรทุกน้ำ เครื่องสูบน้ำ และแหล่งน้ำดิบทั้งจังหวัด
              เพื่อสนับสนุนการตัดสินใจและส่งความช่วยเหลือถึงหมู่บ้านได้อย่างรวดเร็ว
            </p>
          </div>

          {/* 3 Coverage KPI Tiles */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { value: "26", label: "อำเภอครอบคลุม" },
              { value: "199", label: "ตำบล / อปท." },
              { value: "2,469", label: "หมู่บ้านเป้าหมาย" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3.5 backdrop-blur-xs"
              >
                <div className="text-2xl font-bold tabular-nums text-white">
                  {stat.value}
                </div>
                <div className="mt-0.5 text-xs text-slate-300">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          {/* 3 Core Platform Capabilities */}
          <div className="space-y-3">
            {[
              {
                icon: <IconMap size={18} />,
                title: "ศูนย์บัญชาการแผนที่แบบเรียลไทม์",
                desc: "จัดลำดับหมู่บ้านวิกฤตตามวันน้ำคงเหลือ พร้อมกำหนดวันส่งน้ำและขอบเขตปกครอง",
              },
              {
                icon: <IconTruck size={18} />,
                title: "บริหารรถน้ำ–เครื่องจักร และยืมข้ามพื้นที่",
                desc: "ค้นหาทรัพยากรพร้อมใช้ที่ใกล้จุดเกิดเหตุที่สุด พร้อมประสานต้นสังกัดและติดตามการคืน",
              },
              {
                icon: <IconSmartphone size={18} />,
                title: "รับแจ้งเหตุผ่าน LINE OA (@201blisz) และมือถือ",
                desc: "พื้นที่รายงานพิกัดพร้อมภาพถ่ายได้ทันที และเจ้าหน้าที่โทรตรวจสอบยืนยันก่อนสั่งการ",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3.5"
              >
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/25">
                  {item.icon}
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-xs leading-relaxed text-slate-300">
                    {item.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Public Links */}
        <div className="relative z-10 mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-xs text-slate-300">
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
            DDPM Khon Kaen v2
          </span>
        </div>
      </div>

      {/* Right: Clean Production Officer Sign-In Panel */}
      <div className="lg:col-span-5 flex flex-col items-center justify-center px-6 py-10 sm:px-10 bg-slate-50">
        <div className="w-full max-w-md space-y-5">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-7 sm:p-8 shadow-sm">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                เข้าสู่ระบบสำหรับเจ้าหน้าที่
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                ใช้ชื่อผู้ใช้หรือเบอร์โทรศัพท์ที่ลงทะเบียนไว้กับหน่วยงาน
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
                doLogin(username, password);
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
                  placeholder="เช่น 0897112233 หรือชื่อผู้ใช้"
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
          </div>

          {/* Subtle Footer Links + Collapsible Hidden Demo Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
            <a
              href="/manual/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#0F2942] hover:underline"
            >
              คู่มือการใช้งานระบบ (PDF)
            </a>
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className="text-[11px] font-medium text-slate-400 transition hover:text-slate-700"
            >
              {showDemo ? "ซ่อนบัญชีทดสอบ" : "โหมดทดสอบระบบ (Demo)"}
            </button>
          </div>

          {/* Hidden by default — revealed only when clicked or /login?demo=1 */}
          {showDemo && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  เข้าใช้งานด่วนด้วยบัญชีทดสอบ
                </span>
                <span className="text-[11px] text-slate-500">
                  รหัสผ่าน{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                    ddpm1234
                  </code>
                </span>
              </div>
              <div className="space-y-1.5">
                {roleDemoItems.map(({ role, badgeClass, account }) => {
                  if (!account) return null;
                  const isLocal =
                    role === "tambon_officer" || role === "amphoe_officer";
                  const areaLabel = account.subdistrict_name
                    ? `${account.subdistrict_name} อ.${account.district_name}`
                    : account.district_name
                      ? `อ.${account.district_name}`
                      : "ทั้งจังหวัด";
                  return (
                    <div
                      key={role}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                          >
                            {ROLE_LABELS[role]}
                          </span>
                          <span className="truncate text-[10px] text-slate-400">
                            <IconMapPin size={9} className="mr-0.5 inline" />
                            {areaLabel}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            doLogin(account.username, "ddpm1234", false)
                          }
                          className="rounded-lg bg-[#0F2942] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#173a5c] disabled:opacity-50"
                        >
                          เข้าใช้
                        </button>
                        {isLocal && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              doLogin(account.username, "ddpm1234", true)
                            }
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            มือถือ
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
