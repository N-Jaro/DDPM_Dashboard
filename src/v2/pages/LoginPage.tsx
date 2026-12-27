import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { ROLE_LABELS, type DemoAccount } from "../types";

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
    <div className="min-h-screen bg-gradient-to-br from-blue-950 via-blue-900 to-slate-900 px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: Quick Demo Role Cards */}
        <div className="lg:col-span-3 rounded-3xl bg-white p-6 shadow-2xl space-y-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
              กรมป้องกันและบรรเทาสาธารณภัย · จังหวัดขอนแก่น
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">
              ระบบติดตามภัยแล้งและบริหารทรัพยากร (v2)
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              เลือกบทบาทผู้ใช้งานเพื่อทดลองใช้งานได้ทันที (กดครั้งเดียวเข้าได้เลย)
            </p>
          </div>

          <div className="space-y-2.5">
            {accounts.map((acc) => {
              const isLocal =
                acc.role === "tambon_officer" || acc.role === "amphoe_officer";
              return (
                <div
                  key={acc.username}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 hover:border-blue-300 hover:bg-blue-50/40 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-900">
                        {ROLE_LABELS[acc.role]}
                      </span>
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {acc.full_name}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      หน่วยงาน: {acc.organization} · เขตสิทธิ์:{" "}
                      <strong>
                        {acc.subdistrict_name
                          ? `${acc.subdistrict_name} อ.${acc.district_name}`
                          : acc.district_name
                            ? `อ.${acc.district_name}`
                            : "ทั้งจังหวัดขอนแก่น (26 อำเภอ)"}
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => doLogin(acc.username, "ddpm1234", false)}
                      className="rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      เข้าใช้งานเว็บ
                    </button>
                    {isLocal && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => doLogin(acc.username, "ddpm1234", true)}
                        className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        📱 โหมดมือถือ
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Standard Password Login */}
        <div className="lg:col-span-2 rounded-3xl bg-white/95 p-6 shadow-2xl flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              เข้าสู่ระบบด้วยบัญชีเจ้าหน้าที่
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              รหัสผ่านทดสอบสำหรับทุกบัญชีคือ <code className="font-bold">ddpm1234</code>
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                doLogin(username, password, false);
              }}
              className="mt-5 space-y-4"
            >
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700">
                  ชื่อผู้ใช้ (Username)
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="เช่น tambon_dongkheng"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700">
                  รหัสผ่าน
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-slate-900 py-3 text-base font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบ"}
              </button>
            </form>
          </div>

          <div className="mt-6 rounded-2xl bg-slate-100 p-3.5 text-xs text-slate-600 space-y-1">
            <div className="font-bold text-slate-800">สิทธิ์ตามระดับพื้นที่:</div>
            <div>• <strong>ผู้บริหาร</strong>: ดูภาพรวมทั้งจังหวัด</div>
            <div>• <strong>ปภ.จังหวัด (Admin)</strong>: จัดการได้ทั้ง 26 อำเภอ</div>
            <div>• <strong>เจ้าหน้าที่อำเภอ</strong>: จัดการเหตุและทรัพยากรในอำเภอ</div>
            <div>• <strong>เจ้าหน้าที่ตำบล</strong>: แจ้งเหตุและอัปเดตทรัพยากรในตำบล</div>
          </div>
        </div>
      </div>
    </div>
  );
}
