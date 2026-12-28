import { useState } from "react";
import { api } from "../api";
import { RESOURCE_STATUS_META, type DroughtIssue } from "../types";
import { IconCheck, IconMapPin, IconTruck, IconX } from "./Icons";

interface Props {
  issue: DroughtIssue;
  onClose: () => void;
  onResolved: (releasedCount: number) => void;
}

export function ResolveIssueModal({ issue, onClose, onResolved }: Props) {
  const assigned = issue.assigned_resources ?? [];
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    assigned.map((r) => r.id),
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const allSelected =
    assigned.length > 0 && selectedIds.length === assigned.length;

  const handleSubmit = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api.updateIssue(issue.id, {
        status: "resolved",
        note:
          note.trim() || "ดำเนินการช่วยเหลือและแก้ไขปัญหาเรียบร้อยแล้ว",
        release_resource_ids: selectedIds,
      });
      onResolved(res.released_count ?? selectedIds.length);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ไม่สามารถบันทึกการปิดงานได้",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-emerald-50/70 px-5 py-4">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-950">
              <IconCheck size={16} className="text-emerald-700" />
              <span>ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว</span>
            </div>
            <div className="mt-1 text-xs font-medium text-slate-800">
              {issue.title}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
          {assigned.length > 0 ? (
            <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                  <IconTruck size={14} className="text-sky-700" />
                  <span>
                    ทรัพยากรที่กำลังช่วยจุดนี้ ({assigned.length} รายการ)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      allSelected ? [] : assigned.map((r) => r.id),
                    )
                  }
                  className="text-[11px] font-medium text-sky-800 hover:underline"
                >
                  {allSelected ? "ไม่คืนทั้งหมด" : "เลือกคืนทั้งหมด"}
                </button>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                ติ๊กเลือกรายการที่ต้องการคืนกลับสถานะ{" "}
                <strong className="text-emerald-700">"พร้อมใช้"</strong>{" "}
                ทันทีพร้อมปิดงาน (หากยังมีรายการรอขนย้ายหรือรอส่งคืน ให้เอาติ๊กออก)
              </p>

              <div className="space-y-1.5">
                {assigned.map((ar) => {
                  const checked = selectedIds.includes(ar.id);
                  const stMeta =
                    RESOURCE_STATUS_META[ar.status] ??
                    RESOURCE_STATUS_META.in_use;
                  const isBorrowed = ar.status === "borrowed";
                  return (
                    <label
                      key={ar.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                        checked
                          ? "border-emerald-300 bg-white shadow-2xs"
                          : "border-slate-200 bg-slate-50/70 opacity-80"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleId(ar.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900">
                            {ar.name}
                          </span>
                          <span
                            className={`rounded-full border px-1.5 py-0.2 text-[10px] font-medium ${stMeta.bg} ${stMeta.text}`}
                          >
                            {stMeta.label}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          สังกัด: {ar.owner_name}
                        </div>
                        <div
                          className={`mt-1 text-[11px] font-medium ${
                            checked ? "text-emerald-700" : "text-slate-500"
                          }`}
                        >
                          {checked
                            ? isBorrowed
                              ? "→ ส่งคืนต้นสังกัดและปรับเป็นพร้อมใช้"
                              : "→ เสร็จภารกิจและปรับเป็นพร้อมใช้"
                            : "→ คงสถานะเดิมไว้ก่อน (ส่งคืนภายหลัง)"}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              ยืนยันเปลี่ยนสถานะจุดแจ้งเหตุนี้เป็น{" "}
              <strong className="text-emerald-700">"แก้ไขแล้ว"</strong>{" "}
              (ไม่มีทรัพยากรผูกค้างอยู่กับจุดนี้)
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              หมายเหตุการปิดงาน (ไม่บังคับ)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น แจกจ่ายน้ำครบทุกครัวเรือนแล้ว / สูบน้ำเติมถังกลางเต็มความจุ"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#0F2942] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
          >
            <IconCheck size={14} />
            <span>
              {busy
                ? "กำลังบันทึก..."
                : selectedIds.length > 0
                  ? `ยืนยันปิดงานและคืนทรัพยากร (${selectedIds.length})`
                  : "ยืนยันปิดงาน"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
