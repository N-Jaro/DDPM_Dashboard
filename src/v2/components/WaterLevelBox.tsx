import { useState } from "react";
import { api } from "../api";
import type { ResourceRecord } from "../types";
import { compressImageToDataUrl } from "../utils/geo";
import { IconCamera, IconDroplet } from "./Icons";

interface WaterLevelBoxProps {
  resource: ResourceRecord;
  onUpdated: () => void;
  compact?: boolean;
}

export function WaterLevelBox({
  resource,
  onUpdated,
  compact = false,
}: WaterLevelBoxProps) {
  const pct = resource.water_percent;
  const curr = resource.water_current_m3;
  const cap = resource.water_capacity_m3;

  const [editingM3, setEditingM3] = useState(false);
  const [m3Input, setM3Input] = useState(
    curr !== null && curr !== undefined ? String(curr) : "",
  );
  const [busy, setBusy] = useState(false);

  const barColor =
    pct === null || pct === undefined
      ? "bg-sky-500"
      : pct < 20
        ? "bg-red-600"
        : pct < 50
          ? "bg-amber-500"
          : "bg-sky-600";

  const textColor =
    pct === null || pct === undefined
      ? "text-sky-800"
      : pct < 20
        ? "text-red-700"
        : pct < 50
          ? "text-amber-800"
          : "text-sky-800";

  const statusTag =
    pct === null || pct === undefined
      ? "ยังไม่ระบุปริมาณน้ำ"
      : pct < 20
        ? "น้ำน้อยมาก (วิกฤต)"
        : pct < 50
          ? "น้ำปานกลาง (เฝ้าระวัง)"
          : "น้ำเพียงพอ";

  const handleSetPercent = async (nextPct: number) => {
    setBusy(true);
    try {
      await api.updateWaterLevel(resource.id, { water_percent: nextPct });
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveM3 = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(m3Input);
    if (!Number.isFinite(val) || val < 0) return;
    setBusy(true);
    try {
      await api.updateWaterLevel(resource.id, { water_current_m3: val });
      setEditingM3(false);
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      await api.updateWaterLevel(resource.id, { photo_data: dataUrl });
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3 space-y-2.5">
      {resource.photo_data && (
        <img
          src={resource.photo_data}
          alt={resource.name}
          className="h-36 w-full rounded-lg object-cover border border-sky-200/70"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-900">
          <IconDroplet size={14} className="text-sky-600" />
          <span>ปริมาณน้ำคงเหลือ</span>
        </div>
        <span className={`text-xs font-semibold ${textColor}`}>
          {statusTag}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div className={`text-lg font-semibold tabular-nums ${textColor}`}>
          {curr !== null && curr !== undefined
            ? `${Number(curr).toLocaleString()} ลบ.ม.`
            : "— ลบ.ม."}
          {pct !== null && pct !== undefined && (
            <span className="ml-1.5 text-sm font-medium">({pct}%)</span>
          )}
        </div>
        {cap !== null && cap !== undefined && (
          <div className="text-[11px] text-slate-500">
            ความจุ {Number(cap).toLocaleString()} ลบ.ม.
          </div>
        )}
      </div>

      {/* Progress Gauge */}
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-slate-200">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${Math.max(3, Math.min(100, pct ?? 0))}%` }}
        />
      </div>

      {/* 1-Tap % Presets or Exact m3 Input for Authorized Officers */}
      {resource.can_manage && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-slate-600">
              อัปเดตด่วน (%):
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100">
                <IconCamera size={12} />
                <span>ถ่ายรูป</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                <span>อัปโหลดรูป</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setM3Input(
                    curr !== null && curr !== undefined ? String(curr) : "",
                  );
                  setEditingM3((v) => !v);
                }}
                className="text-[11px] font-medium text-[#0F2942] hover:underline"
              >
                {editingM3 ? "ซ่อนช่อง ลบ.ม." : "กรอก ลบ.ม."}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {[10, 25, 50, 75, 100].map((p) => (
              <button
                key={p}
                type="button"
                disabled={busy}
                onClick={() => handleSetPercent(p)}
                className={`rounded-lg py-1.5 text-[11px] font-medium transition ${
                  pct === p
                    ? "bg-[#0F2942] text-white"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                }`}
              >
                {p}%
              </button>
            ))}
          </div>

          {editingM3 && (
            <form onSubmit={handleSaveM3} className="flex gap-1.5">
              <input
                type="number"
                min={0}
                step="any"
                value={m3Input}
                onChange={(e) => setM3Input(e.target.value)}
                placeholder="ปริมาณน้ำคงเหลือ (ลบ.ม.)"
                className={`flex-1 rounded-lg border border-slate-300 bg-white px-2.5 ${compact ? "py-1.5 text-xs" : "py-2 text-xs"}`}
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173a5c] disabled:opacity-50"
              >
                บันทึก
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
