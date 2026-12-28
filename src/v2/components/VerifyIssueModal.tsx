import { useState } from "react";
import { api } from "../api";
import type { DroughtIssue } from "../types";
import { IconCheck, IconMapPin, IconPhone, IconX } from "./Icons";

interface Props {
  issue: DroughtIssue;
  onClose: () => void;
  onVerified: (decision: "verified" | "rejected") => void;
}

export function VerifyIssueModal({ issue, onClose, onVerified }: Props) {
  const [days, setDays] = useState(issue.water_days_remaining);
  const [households, setHouseholds] = useState(issue.affected_households);
  const [people, setPeople] = useState(issue.affected_people);
  const [fragile, setFragile] = useState(issue.fragile_population);
  const [note, setNote] = useState(issue.verification_note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (decision: "verified" | "rejected") => {
    setBusy(true);
    setError("");
    try {
      await api.verifyIssue(issue.id, {
        decision,
        water_days_remaining: days,
        affected_households: households,
        affected_people: people,
        fragile_population: fragile,
        note: note.trim(),
      });
      onVerified(decision);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ไม่สามารถบันทึกการตรวจสอบได้",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-amber-50/80 px-5 py-4">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
              <IconPhone size={15} className="text-amber-700" />
              <span>โทรตรวจสอบและยืนยันเหตุภัยแล้ง</span>
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-900">
              {issue.title}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-600">
              <IconMapPin size={11} />
              <span>
                {issue.village_name ? `${issue.village_name} · ` : ""}
                {issue.subdistrict_name} อ.{issue.district_name}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="max-h-[72vh] space-y-4 overflow-y-auto p-5">
          {/* Reporter Contact Card */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500">
                โทรสอบถามผู้แจ้งเหตุเพื่อยืนยันข้อมูลหน้างาน
              </div>
              <div className="font-semibold text-slate-900">
                {issue.reporter_name}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {issue.reporter_phone && (
                <a
                  href={`tel:${issue.reporter_phone.replace(/[^0-9+]/g, "")}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173a5c]"
                >
                  <IconPhone size={12} />
                  <span>{issue.reporter_phone}</span>
                </a>
              )}
              {issue.reporter_line_id && (
                <a
                  href={`https://line.me/ti/p/~${encodeURIComponent(issue.reporter_line_id.replace(/^@/, ""))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-lg bg-[#06C755]/12 px-2.5 py-1.5 text-xs font-semibold text-[#048C3C] ring-1 ring-[#06C755]/30 hover:bg-[#06C755] hover:text-white transition"
                >
                  LINE: {issue.reporter_line_id}
                </a>
              )}
            </div>
          </div>

          {/* Editable Verified Numbers */}
          <div>
            <div className="mb-2 text-xs font-semibold text-slate-700">
              ปรับปรุงตัวเลขหน้างานหลังโทรสอบถาม (ถ้ามีเปลี่ยนแปลง)
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="block">
                <span className="text-slate-600">น้ำคงเหลือ (วัน)</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">ครัวเรือนที่ได้รับผลกระทบ</span>
                <input
                  type="number"
                  min={0}
                  value={households}
                  onChange={(e) => setHouseholds(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">ประชาชน (คน)</span>
                <input
                  type="number"
                  min={0}
                  value={people}
                  onChange={(e) => setPeople(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                />
              </label>
              <label className="block">
                <span className="text-slate-600">กลุ่มเปราะบาง (คน)</span>
                <input
                  type="number"
                  min={0}
                  value={fragile}
                  onChange={(e) => setFragile(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-red-700"
                />
              </label>
            </div>
          </div>

          <label className="block text-xs">
            <span className="font-medium text-slate-700">
              บันทึกผลการตรวจสอบ
            </span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น โทรสอบถามผู้ใหญ่บ้านแล้ว ยืนยันถังประปาหมู่บ้านแห้งจริง ต้องการรถน้ำด่วน"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
            />
          </label>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => submit("rejected")}
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            แจ้งซ้ำ / ไม่พบเหตุ
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submit("verified")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              <IconCheck size={14} />
              <span>{busy ? "กำลังบันทึก..." : "ยืนยันเหตุจริง"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
