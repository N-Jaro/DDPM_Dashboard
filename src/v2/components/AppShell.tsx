import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { ROLE_LABELS } from "../types";
import { setPreferDesktop } from "../utils/device";
import { ContactDirectoryModal } from "./ContactDirectoryModal";
import {
  IconAlert,
  IconClipboard,
  IconLogOut,
  IconMap,
  IconMapPin,
  IconMenu,
  IconPhone,
  IconShield,
  IconSmartphone,
  IconTruck,
  IconUsers,
  IconX,
} from "./Icons";

export function AppShell() {
  const { user, logout, boundaryText } = useAuth();
  const navigate = useNavigate();
  const [showContacts, setShowContacts] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) return null;

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
      isActive
        ? "bg-white/15 text-white shadow-sm ring-1 ring-white/15"
        : "text-slate-300 hover:bg-white/8 hover:text-white"
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0F2942] text-white">
      {/* Brand Header */}
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-sm">
          <IconShield size={20} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold tracking-wide text-white leading-tight">
            ปภ. จังหวัดขอนแก่น
          </div>
          <div className="text-[11px] text-slate-300 truncate">
            ศูนย์บริหารจัดการภัยแล้ง
          </div>
        </div>
      </div>

      {/* Administrative Boundary Pill */}
      <div className="px-4 pt-4">
        <div className="rounded-xl bg-white/8 px-3.5 py-2.5 ring-1 ring-white/10">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
            <IconMapPin size={13} />
            <span>เขตพื้นที่รับผิดชอบ</span>
          </div>
          <div className="mt-0.5 text-xs font-medium text-white leading-snug">
            {boundaryText}
          </div>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4">
        <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          เมนูหลัก
        </div>
        <NavLink
          to="/"
          end
          onClick={() => setMobileMenuOpen(false)}
          className={navClass}
        >
          <IconMap size={18} />
          <span>ภาพรวมสถานการณ์</span>
        </NavLink>
        <NavLink
          to="/issues"
          onClick={() => setMobileMenuOpen(false)}
          className={navClass}
        >
          <IconAlert size={18} />
          <span>จุดแจ้งเหตุภัยแล้ง</span>
        </NavLink>
        <NavLink
          to="/resources"
          onClick={() => setMobileMenuOpen(false)}
          className={navClass}
        >
          <IconTruck size={18} />
          <span>ทรัพยากรและการยืมใช้</span>
        </NavLink>
        {(user.role === "super_admin" ||
          user.role === "admin" ||
          user.role === "amphoe_officer" ||
          user.role === "tambon_officer") && (
          <NavLink
            to="/users"
            onClick={() => setMobileMenuOpen(false)}
            className={navClass}
          >
            <IconUsers size={18} />
            <span>
              {user.role === "super_admin"
                ? "จัดการผู้ใช้งาน"
                : user.role === "tambon_officer"
                  ? "เชิญ / ทีมงานตำบล"
                  : "อนุมัติ / เชิญเจ้าหน้าที่"}
            </span>
          </NavLink>
        )}

        <div className="px-3 pt-4 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          เครื่องมือประสานงาน
        </div>
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setShowContacts(true);
          }}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/8 hover:text-white"
        >
          <IconPhone size={18} />
          <span>สมุดติดต่อเจ้าหน้าที่</span>
        </button>
        <NavLink
          to="/mobile"
          onClick={() => {
            setPreferDesktop(false);
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-emerald-300 transition hover:bg-emerald-500/15 hover:text-emerald-200"
        >
          <IconSmartphone size={18} />
          <span>โหมดมือถือ (พื้นที่)</span>
        </NavLink>
        <a
          href="/manual/"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-amber-300 transition hover:bg-amber-500/15 hover:text-amber-200"
        >
          <IconClipboard size={18} />
          <span>คู่มือการใช้งานระบบ</span>
        </a>
      </nav>

      {/* Logged-in User Footer */}
      <div className="border-t border-white/10 p-4">
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-xs font-medium text-white truncate">
            {user.fullName}
          </div>
          <div className="mt-0.5 text-[11px] text-amber-300">
            {ROLE_LABELS[user.role]}
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/10 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/20 hover:text-white"
          >
            <IconLogOut size={14} />
            <span>สลับบัญชี / ออกจากระบบ</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 print:hidden">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-68 max-w-[82vw] h-full shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            >
              <IconX size={20} />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile-only Compact Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden print:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700"
            >
              <IconMenu size={18} />
            </button>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                ปภ. จังหวัดขอนแก่น
              </div>
              <div className="text-[11px] text-slate-500">{boundaryText}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowContacts(true)}
            className="rounded-lg bg-slate-100 p-2 text-slate-700"
            aria-label="ติดต่อเจ้าหน้าที่"
          >
            <IconPhone size={18} />
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <Outlet />
        </main>
      </div>

      {showContacts && (
        <ContactDirectoryModal onClose={() => setShowContacts(false)} />
      )}
    </div>
  );
}
