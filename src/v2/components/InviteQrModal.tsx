import { useState } from "react";
import { QRCode } from "antd";
import { IconCheck, IconClipboard, IconX } from "./Icons";
import { ROLE_LABELS, type UserInviteRecord } from "../types";

interface InviteQrModalProps {
  invite: UserInviteRecord;
  areaLabel?: string;
  onClose: () => void;
}

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function InviteQrModal({
  invite,
  areaLabel,
  onClose,
}: InviteQrModalProps) {
  const [copiedMode, setCopiedMode] = useState<"url" | "msg" | null>(null);

  const inviteUrl = `${window.location.origin}/register?invite=${invite.token}`;
  const resolvedArea =
    areaLabel ||
    (invite.subdistrict_name
      ? `${invite.subdistrict_name}${invite.district_name ? ` อ.${invite.district_name}` : ""}`
      : invite.district_name
        ? `อ.${invite.district_name}`
        : "ทั้งจังหวัดขอนแก่น");

  const lineMessage = [
    "เชิญลงทะเบียนเจ้าหน้าที่ระบบบริหารจัดการภัยแล้ง ปภ.ขอนแก่น",
    `บทบาท: ${ROLE_LABELS[invite.role]} (${resolvedArea})`,
    `คลิกลงทะเบียน (อนุมัติทันที): ${inviteUrl}`,
  ].join("\n");

  const lineShareUrl = `https://line.me/R/msg/text/?${encodeURIComponent(lineMessage)}`;

  const handleCopy = async (mode: "url" | "msg") => {
    const ok = await copyTextReliable(mode === "msg" ? lineMessage : inviteUrl);
    if (ok) {
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2200);
    } else {
      window.prompt("คัดลอกข้อความด้านล่าง:", mode === "msg" ? lineMessage : inviteUrl);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-[#0F2942] px-4 py-3.5 text-white">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-amber-300">
              สร้างลิงก์เชิญสำเร็จ · พร้อมส่งทันที
            </div>
            <h2 className="truncate text-sm font-bold">
              QR Code เชิญเจ้าหน้าที่เข้าเขต
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-red-500"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="space-y-3.5 p-4">
          {/* Role & Area Summary */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-center">
            <div className="text-xs font-bold text-emerald-950">
              {ROLE_LABELS[invite.role]}
            </div>
            <div className="mt-0.5 text-xs font-medium text-emerald-800">
              พื้นที่: {resolvedArea}
            </div>
            <div className="mt-1 text-[11px] text-emerald-700">
              จำกัด {invite.max_uses} คน · หมดอายุ{" "}
              {new Date(invite.expires_at).toLocaleDateString("th-TH", {
                day: "numeric",
                month: "short",
                year: "2-digit",
              })}
            </div>
          </div>

          {/* Scannable Offline QR Code */}
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <QRCode
              value={inviteUrl}
              size={212}
              bordered={false}
              color="#0F2942"
              bgColor="#FFFFFF"
            />
            <p className="mt-2 text-center text-[11px] font-medium text-slate-600">
              ให้เจ้าหน้าที่ในทีมสแกน QR Code นี้เพื่อลงทะเบียนและอนุมัติทันที
            </p>
          </div>

          {/* Readonly Link Box */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="truncate font-mono text-[11px] text-slate-600 select-all">
              {inviteUrl}
            </div>
          </div>

          {/* Share & Copy Actions */}
          <div className="space-y-2">
            <a
              href={lineShareUrl}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#06C755] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#05b04b] active:scale-[0.99]"
            >
              <span>ส่งลิงก์เชิญเข้า LINE ทันที</span>
            </a>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCopy("msg")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  copiedMode === "msg"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                {copiedMode === "msg" ? (
                  <>
                    <IconCheck size={14} className="text-emerald-600" />
                    <span>คัดลอกแล้ว</span>
                  </>
                ) : (
                  <>
                    <IconClipboard size={14} />
                    <span>คัดลอกส่ง LINE</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleCopy("url")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  copiedMode === "url"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                {copiedMode === "url" ? (
                  <>
                    <IconCheck size={14} className="text-emerald-600" />
                    <span>คัดลอกลิงก์แล้ว</span>
                  </>
                ) : (
                  <>
                    <IconClipboard size={14} />
                    <span>คัดลอกเฉพาะลิงก์</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
