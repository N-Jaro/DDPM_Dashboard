import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { ROLE_LABELS } from "../types";
import { ContactDirectoryModal } from "./ContactDirectoryModal";

export function AppShell() {
  const { user, logout, boundaryText } = useAuth();
  const navigate = useNavigate();
  const [showContacts, setShowContacts] = useState(false);

  if (!user) return null;

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `px-3.5 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap ${
      isActive
        ? "bg-blue-700 text-white shadow-sm"
        : "text-slate-700 hover:bg-slate-100"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-lg font-bold text-white shadow-sm">
              ปภ
            </div>
            <div>
              <div className="text-base font-bold text-slate-900 leading-tight">
                ศูนย์ติดตามภัยแล้ง จังหวัดขอนแก่น
              </div>
              <div className="text-xs text-slate-500">
                เขตสิทธิ์:{" "}
                <span className="font-semibold text-blue-800">
                  {boundaryText}
                </span>
              </div>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 overflow-x-auto">
            <NavLink to="/" end className={navClass}>
              🗺️ แผนที่สถานการณ์
            </NavLink>
            <NavLink to="/issues" className={navClass}>
              🚨 แจ้งปัญหาภัยแล้ง
            </NavLink>
            <NavLink to="/resources" className={navClass}>
              🚒 ทรัพยากรและยืมใช้
            </NavLink>
            <button
              type="button"
              onClick={() => setShowContacts(true)}
              className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
            >
              📞 ติดต่อเจ้าหน้าที่
            </button>
            <NavLink
              to="/mobile"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
            >
              📱 โหมดมือถือ
            </NavLink>
          </nav>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-bold text-slate-800">
                {user.fullName}
              </div>
              <div className="text-[11px] font-semibold text-blue-700">
                {ROLE_LABELS[user.role]}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate("/login");
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              เปลี่ยนผู้ใช้
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
        <Outlet />
      </main>

      {showContacts && (
        <ContactDirectoryModal onClose={() => setShowContacts(false)} />
      )}
    </div>
  );
}
