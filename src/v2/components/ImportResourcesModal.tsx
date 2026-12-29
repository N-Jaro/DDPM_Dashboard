import { useState } from "react";
import * as XLSX from "xlsx";
import { api } from "../api";
import { IconCheck, IconClipboard, IconX } from "./Icons";

interface ImportResourcesModalProps {
  onClose: () => void;
  onImported: () => void;
}

interface ParsedRow {
  id: string;
  name: string;
  category: string;
  kind: string;
  spec: string;
  status: string;
  owner_level: string;
  owner_name: string;
  district_name: string;
  subdistrict_name: string;
  owner_contact_name: string;
  owner_contact_phone: string;
  owner_contact_line_id: string;
  latitude: number | null;
  longitude: number | null;
  water_capacity_m3: number | null;
  water_current_m3: number | null;
  water_percent: number | null;
  notes: string;
  row_label: string;
  sheet: string;
  clientError?: string;
}

function cleanHeader(h: unknown): string {
  return String(h ?? "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const cleaned = String(v).replace(/,/g, "").replace(/%/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function pickField(
  obj: Record<string, unknown>,
  aliases: string[],
): unknown {
  for (const key of Object.keys(obj)) {
    const norm = cleanHeader(key);
    for (const alias of aliases) {
      if (norm === alias || norm.includes(alias)) {
        const val = obj[key];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return val;
        }
      }
    }
  }
  return "";
}

function parseWorkbook(wb: XLSX.WorkBook): ParsedRow[] {
  const results: ParsedRow[] = [];

  for (const sheetName of wb.SheetNames) {
    const lowName = sheetName.trim().toLowerCase();
    if (
      lowName.includes("ตัวเลือก") ||
      lowName.includes("คู่มือ") ||
      lowName.includes("lookup") ||
      lowName.includes("instruction")
    ) {
      continue;
    }

    const sheet = wb.Sheets[sheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: "",
    });
    if (jsonRows.length === 0) continue;

    const isWaterSheet =
      lowName.includes("แหล่งน้ำ") || lowName.includes("water");

    jsonRows.forEach((raw, idx) => {
      // Skip completely empty rows
      const hasAnyValue = Object.values(raw).some(
        (v) => v !== null && v !== undefined && String(v).trim() !== "",
      );
      if (!hasAnyValue) return;

      const rowNum = idx + 2;
      const name = toStr(
        pickField(raw, ["ชื่อทรัพยากร", "ชื่อแหล่งน้ำ", "name"]),
      );
      const rawCategory = toStr(pickField(raw, ["หมวดหมู่", "category"]));
      const category = isWaterSheet
        ? "water_source"
        : rawCategory || (pickField(raw, ["ประเภทแหล่งน้ำ"]) ? "water_source" : "");
      const kind = toStr(
        pickField(raw, ["ชนิด/รุ่นย่อย", "ประเภทแหล่งน้ำ", "ชนิด", "kind"]),
      );
      const spec = toStr(pickField(raw, ["ขนาด/สเปค", "สเปค", "spec"]));
      const owner_name = toStr(
        pickField(raw, [
          "หน่วยงานเจ้าของ",
          "หน่วยงานดูแล",
          "หน่วยงาน",
          "owner_name",
        ]),
      );
      const owner_level = toStr(
        pickField(raw, ["ระดับหน่วยงาน", "owner_level"]),
      );
      const district_name = toStr(
        pickField(raw, ["อำเภอ", "district_name", "district"]),
      );
      const subdistrict_name = toStr(
        pickField(raw, ["ตำบล", "subdistrict_name", "subdistrict"]),
      );
      const status = toStr(pickField(raw, ["สถานะ", "status"])) || "พร้อมใช้";
      const owner_contact_name = toStr(
        pickField(raw, [
          "ชื่อผู้ประสานงาน",
          "ชื่อผู้ดูแล",
          "ผู้ติดต่อ",
          "owner_contact_name",
        ]),
      );
      const owner_contact_phone = toStr(
        pickField(raw, ["เบอร์โทร", "phone", "owner_contact_phone"]),
      );
      const owner_contact_line_id = toStr(
        pickField(raw, ["line id", "line", "owner_contact_line_id"]),
      );
      const latitude = toNum(pickField(raw, ["ละติจูด", "lat", "latitude"]));
      const longitude = toNum(pickField(raw, ["ลองจิจูด", "lng", "longitude"]));
      const water_capacity_m3 = toNum(
        pickField(raw, ["ความจุเต็ม", "water_capacity_m3", "capacity"]),
      );
      const water_current_m3 = toNum(
        pickField(raw, ["ปริมาณน้ำปัจจุบัน", "water_current_m3"]),
      );
      const water_percent = toNum(
        pickField(raw, ["ระดับน้ำคงเหลือ", "water_percent", "%"]),
      );
      const id = toStr(
        pickField(raw, ["รหัสอ้างอิง", "ทะเบียน", "id", "code"]),
      );
      const notes = toStr(pickField(raw, ["หมายเหตุ", "notes", "note"]));

      let clientError: string | undefined;
      if (!name) clientError = "ขาดชื่อทรัพยากร/แหล่งน้ำ";
      else if (!category) clientError = "ขาดหมวดหมู่";
      else if (!kind) clientError = "ขาดชนิด/ประเภทย่อย";
      else if (!owner_name) clientError = "ขาดหน่วยงานเจ้าของ";

      results.push({
        id,
        name,
        category,
        kind,
        spec,
        status,
        owner_level,
        owner_name,
        district_name,
        subdistrict_name,
        owner_contact_name,
        owner_contact_phone,
        owner_contact_line_id,
        latitude,
        longitude,
        water_capacity_m3,
        water_current_m3,
        water_percent,
        notes,
        row_label: `${sheetName} แถว ${rowNum}`,
        sheet: sheetName,
        clientError,
      });
    });
  }

  return results;
}

export function ImportResourcesModal({
  onClose,
  onImported,
}: ImportResourcesModalProps) {
  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState("");
  const [mode, setMode] = useState<"upsert" | "skip">("upsert");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    created: number;
    updated: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const validRows = parsedRows.filter((r) => !r.clientError);
  const invalidRows = parsedRows.filter((r) => r.clientError);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError("");
    setResult(null);
    setFileName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const rows = parseWorkbook(wb);
      if (rows.length === 0) {
        setParseError(
          "ไม่พบแถวข้อมูลในไฟล์ (ตรวจสอบว่าหัวตารางตรงกับไฟล์แม่แบบและมีข้อมูลอย่างน้อย 1 แถว)",
        );
        setParsedRows([]);
        return;
      }
      setParsedRows(rows);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `อ่านไฟล์ไม่สำเร็จ: ${err.message}`
          : "อ่านไฟล์ Excel/CSV ไม่สำเร็จ",
      );
      setParsedRows([]);
    }
  };

  const handleConfirmImport = async () => {
    if (validRows.length === 0) return;
    setBusy(true);
    setParseError("");
    try {
      const res = await api.importResources({
        mode,
        rows: validRows.map(({ sheet: _s, clientError: _e, ...rest }) => rest),
      });
      setResult(res);
      if (res.created > 0 || res.updated > 0) {
        onImported();
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "นำเข้าข้อมูลไม่สำเร็จ",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between bg-[#0F2942] px-5 py-4 text-white">
          <div>
            <div className="text-[11px] font-medium text-amber-300">
              นำเข้าข้อมูลทรัพยากรและแหล่งน้ำครั้งละหลายรายการ
            </div>
            <h2 className="text-base font-bold">
              นำเข้าทรัพยากรจากไฟล์ Excel (.xlsx / .csv)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-red-500"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Step 1: Download Template */}
          <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="text-sm font-bold text-emerald-950">
                ขั้นตอนที่ 1: ดาวน์โหลดไฟล์แม่แบบ Excel (.xlsx)
              </div>
              <p className="text-xs text-emerald-800">
                มี 2 ชีตแยกชัดเจน (<strong>เครื่องจักรและอุปกรณ์</strong> +{" "}
                <strong>แหล่งน้ำดิบ</strong>) พร้อม Dropdown ตัวเลือกและตัวอย่างการกรอก
              </p>
            </div>
            <a
              href="/templates/ddpm_resources_template.xlsx"
              download="ddpm_resources_template.xlsx"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <IconClipboard size={14} />
              <span>ดาวน์โหลดแม่แบบ Excel</span>
            </a>
          </div>

          {/* Step 2: Upload File */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="text-sm font-bold text-slate-900">
              ขั้นตอนที่ 2: เลือกไฟล์ Excel (.xlsx, .xls) หรือ CSV ที่กรอกแล้ว
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <input
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={handleFileChange}
                className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-xl file:border-0 file:bg-[#0F2942] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#173a5c]"
              />
              {fileName && (
                <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                  {fileName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <span className="font-semibold text-slate-700">
                หากพบรหัสหรือชื่อซ้ำกับของเดิม:
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="dupMode"
                  checked={mode === "upsert"}
                  onChange={() => setMode("upsert")}
                />
                <span>อัปเดตทับข้อมูลเดิม (แนะนำ)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="dupMode"
                  checked={mode === "skip"}
                  onChange={() => setMode("skip")}
                />
                <span>ข้ามรายการที่ซ้ำ</span>
              </label>
            </div>
          </div>

          {parseError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {parseError}
            </div>
          )}

          {/* Preview Table */}
          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-slate-900">
                  ตรวจสอบข้อมูลก่อนนำเข้า ({parsedRows.length} แถว)
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    พร้อมนำเข้า {validRows.length}
                  </span>
                  {invalidRows.length > 0 && (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                      ข้อมูลไม่ครบ {invalidRows.length}
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">ตำแหน่ง</th>
                      <th className="px-2.5 py-2 font-semibold">ชื่อทรัพยากร / แหล่งน้ำ</th>
                      <th className="px-2.5 py-2 font-semibold">หมวดหมู่</th>
                      <th className="px-2.5 py-2 font-semibold">หน่วยงาน</th>
                      <th className="px-2.5 py-2 font-semibold">พื้นที่</th>
                      <th className="px-2.5 py-2 font-semibold">ตรวจสอบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.slice(0, 50).map((r, i) => (
                      <tr
                        key={i}
                        className={r.clientError ? "bg-red-50/70" : "bg-white"}
                      >
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-slate-500">
                          {r.row_label}
                        </td>
                        <td className="px-2.5 py-1.5 font-semibold text-slate-900">
                          {r.name || "—"}
                          {r.spec ? (
                            <span className="ml-1 font-normal text-slate-500">
                              ({r.spec})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-700">
                          {r.category || "—"} · {r.kind || "—"}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-700">
                          {r.owner_name || "—"}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-slate-600">
                          {r.subdistrict_name || r.district_name
                            ? `${r.subdistrict_name ? `ต.${r.subdistrict_name.replace(/^ต\./, "")} ` : ""}${r.district_name ? `อ.${r.district_name.replace(/^อ\./, "")}` : ""}`
                            : "ตามสิทธิ์/จังหวัด"}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5">
                          {r.clientError ? (
                            <span className="font-semibold text-red-700">
                              {r.clientError}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <IconCheck size={12} /> ผ่าน
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsedRows.length > 50 && (
                  <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-center text-[11px] text-slate-500">
                    แสดงตัวอย่าง 50 แถวแรกจากทั้งหมด {parsedRows.length} แถว
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Import Result Summary */}
          {result && (
            <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-emerald-950">
                <IconCheck size={16} className="text-emerald-600" />
                <span>
                  นำเข้าเสร็จสิ้น: เพิ่มใหม่ {result.created} · อัปเดต{" "}
                  {result.updated} · ข้ามซ้ำ {result.skipped} · ผิดพลาด{" "}
                  {result.errors.length}
                </span>
              </div>
              {result.errors.length > 0 && (
                <ul className="max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs text-red-700">
                  {result.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {result ? "ปิดหน้าต่าง" : "ยกเลิก"}
          </button>
          {!result && (
            <button
              type="button"
              disabled={busy || validRows.length === 0}
              onClick={handleConfirmImport}
              className="rounded-xl bg-[#0F2942] px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#173a5c] disabled:opacity-40"
            >
              {busy
                ? "กำลังนำเข้าข้อมูล..."
                : `ยืนยันนำเข้า ${validRows.length} รายการ`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
