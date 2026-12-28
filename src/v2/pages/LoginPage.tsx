import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { IconMapPin, IconShield, IconSmartphone } from "../components/Icons";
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
    badgeClass: "bg-purple-100 text-purple-800",
    desc: "จัดการบัญชีผู้ใช้งานทั้งหมดและควบคุมระบบทั้งจังหวัด",
  },
  {
    role: "executive",
    preferredUsername: "executive",
    badgeClass: "bg-indigo-100 text-indigo-800",
    desc: "ดูภาพรวมสถานการณ์และรายงานสรุปทั้ง 26 อำเภอ",
  },
  {
    role: "admin",
    preferredUsername: "admin",
    badgeClass: "bg-[#0F2942]/10 text-[#0F2942]",
    desc: "ยืนยันเหตุและจัดสรร/ยืมทรัพยากรได้ทั้งจังหวัด",
  },
  {
    role: "amphoe_officer",
    preferredUsername: "amphoe_banphai",
    badgeClass: "bg-sky-100 text-sky-800",
    desc: "ตรวจสอบเหตุและจัดการทรัพยากรภายในเขตอำเภอ",
  },
  {
    role: "tambon_officer",
    preferredUsername: "tambon_dongkheng",
    badgeClass: "bg-emerald-100 text-emerald-800",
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
    <div className="min-h-screen bg-[#0F2942] px-4 py-10 flex items-center justify-center">
      <div className="w-full max-w-5xl grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: 1-Click Role-Based Demo Access */}
        <div className="lg:col-span-7 rounded-3xl bg-white p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-slate-950 shadow-sm">
              <IconShield size={24} />
            </div>
            <div>
              <div className="text-xs font-medium text-amber-700">
                กรมป้องกันและบรรเทาสาธารณภัย · จังหวัดขอนแก่น
              </div>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">
                ระบบบริหารจัดการภัยแล้งและทรัพยากร
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                เลือกบทบาทเพื่อทดลองเข้าใช้งานระบบตามสิทธิ์และเขตพื้นที่รับผิดชอบ (Demo)
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {roleDemoItems.map(({ role, badgeClass, desc, account }) => {
              if (!account) return null;
              const isLocal =
                role === "tambon_officer" || role === "amphoe_officer";
              const areaLabel = account.subdistrict_name
                ? `${account.subdistrict_name} อ.${account.district_name}`
                : account.district_name
                  ? `อ.${account.district_name}`
                  : "ทั้งจังหวัดขอนแก่น (26 อำเภอ)";

              return (
                <div
                  key={role}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 transition hover:border-slate-300 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
                      >
                        {ROLE_LABELS[role]}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        @{account.username}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-600">{desc}</div>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                      <IconMapPin size={11} />
                      <span>ตัวอย่าง: {areaLabel}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => doLogin(account.username, "ddpm1234", false)}
                      className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#173a5c] disabled:opacity-50"
                    >
                      เข้าใช้งาน
                    </button>
                    {isLocal && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => doLogin(account.username, "ddpm1234", true)}
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <IconSmartphone size={13} />
                        <span>โหมดมือถือ</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Standard Credentials Login */}
        <div className="lg:col-span-5 rounded-3xl bg-slate-50 p-6 sm:p-8 shadow-2xl flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              เข้าสู่ระบบด้วยบัญชีเจ้าหน้าที่
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              รหัสผ่านทดสอบสำหรับทุกบัญชีคือ{" "}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 font-semibold text-slate-800">
                ddpm1234
              </code>
            </p>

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
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  ชื่อผู้ใช้ หรือ เบอร์โทรศัพท์
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="เช่น 0897112233 หรือ superadmin"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:border-[#0F2942] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  รหัสผ่าน
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:border-[#0F2942] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#0F2942] py-3 text-sm font-medium text-white shadow-sm hover:bg-[#173a5c] disabled:opacity-50"
              >
                {busy ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบ"}
              </button>
              <Link
                to="/register"
                className="flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-[#0F2942] transition hover:bg-slate-100"
              >
                ลงทะเบียนบัญชีเจ้าหน้าที่ใหม่ (อำเภอ / ตำบล)
              </Link>
              <a
                href="/manual/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <span>คู่มือการใช้งานระบบ (เปิดดู / พิมพ์ PDF)</span>
              </a>
            </form>
          </div>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-800">
              สิทธิ์การเข้าถึงตามระดับพื้นที่
            </div>
            <div>• Super Admin — จัดการผู้ใช้งานและระบบทั้งหมด</div>
            <div>• ผู้บริหารจังหวัด — ดูภาพรวมและสรุปรายงานทั้งจังหวัด</div>
            <div>• ปภ.จังหวัด (Admin) — บริหารจัดการได้ทั้ง 26 อำเภอ</div>
            <div>• เจ้าหน้าที่อำเภอ — จัดการเหตุและทรัพยากรในเขตอำเภอ</div>
            <div>• เจ้าหน้าที่ตำบล — แจ้งเหตุและอัปเดตสถานะในเขตตำบล</div>
          </div>
        </div>
      </div>
    </div>
  );
}
