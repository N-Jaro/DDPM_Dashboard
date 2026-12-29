import { useEffect, useState } from "react";
import { api } from "../api";
import type {
  DistrictItem,
  DroughtIssue,
  ResourceRecord,
  SubdistrictItem,
} from "../types";
import { IconCheck, IconClipboard, IconPhone, IconX } from "./Icons";

interface BorrowResourceModalProps {
  resource: ResourceRecord;
  issues: DroughtIssue[];
  preselectedIssueId?: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function BorrowResourceModal({
  resource,
  issues,
  preselectedIssueId = null,
  onClose,
  onSuccess,
}: BorrowResourceModalProps) {
  const activeIssues = issues.filter((i) => i.status !== "resolved");
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [subdistricts, setSubdistricts] = useState<SubdistrictItem[]>([]);

  const [issueId, setIssueId] = useState<string>(
    preselectedIssueId ? String(preselectedIssueId) : "",
  );
  const [targetDistrictCode, setTargetDistrictCode] = useState(
    resource.owner_district_code || "",
  );
  const [targetSubdistrictCode, setTargetSubdistrictCode] = useState(
    resource.owner_subdistrict_code || "",
  );
  const [borrowedByOrg, setBorrowedByOrg] = useState("");
  const [expectedReturnAt, setExpectedReturnAt] = useState("");
  const [note, setNote] = useState("");
  const [ownerContacted, setOwnerContacted] = useState(false);
  const [copiedField, setCopiedField] = useState<"phone" | "brief" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getDistricts().then((r) => {
      setDistricts(r.districts);
      if (!targetDistrictCode && r.districts[0]) {
        setTargetDistrictCode(r.districts[0].code);
      }
    });
  }, []);

  useEffect(() => {
    if (!targetDistrictCode) return;
    api.getSubdistricts(targetDistrictCode).then((r) => {
      setSubdistricts(r.subdistricts);
    });
  }, [targetDistrictCode]);

  // Auto-fill area when picking an active drought issue
  useEffect(() => {
    if (!issueId) return;
    const hit = activeIssues.find((i) => i.id === Number(issueId));
    if (hit) {
      setTargetDistrictCode(hit.district_code);
      setTargetSubdistrictCode(hit.subdistrict_code);
      setBorrowedByOrg(
        `อบต.${hit.subdistrict_name.replace(/^ต\./, "")} อ.${hit.district_name}`,
      );
    }
  }, [issueId]);

  const isProvinceOwned = resource.owner_level === "province";
  const isSameBoundary =
    !isProvinceOwned &&
    ((resource.owner_level === "amphoe" &&
      Boolean(resource.owner_district_code) &&
      targetDistrictCode === resource.owner_district_code) ||
      (resource.owner_level === "tambon" &&
        Boolean(resource.owner_subdistrict_code) &&
        Boolean(targetSubdistrictCode) &&
        targetSubdistrictCode === resource.owner_subdistrict_code));

  const contactName = resource.owner_contact_name || resource.owner_name;
  const contactPhone = resource.owner_contact_phone || "";
  const contactLineId = resource.owner_contact_line_id || "";
  const telHref = contactPhone
    ? `tel:${contactPhone.replace(/[^0-9+]/g, "")}`
    : "";
  const lineHref = contactLineId
    ? `https://line.me/ti/p/~${encodeURIComponent(contactLineId.replace(/^@/, ""))}`
    : "";

  const copyText = (text: string, field: "phone" | "brief") => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => { });
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 2000);
  };

  const buildCoordinationBrief = () => {
    const selectedIssue = issueId
      ? activeIssues.find((i) => i.id === Number(issueId))
      : null;
    const distName =
      districts.find((d) => d.code === targetDistrictCode)?.name_th || "";
    const subName =
      subdistricts.find((s) => s.code === targetSubdistrictCode)?.name_th || "";
    const targetArea = selectedIssue
      ? `${selectedIssue.subdistrict_name} อ.${selectedIssue.district_name}`
      : [subName, distName ? `อ.${distName}` : ""].filter(Boolean).join(" ") ||
      "พื้นที่ประสบภัยแล้ง";
    const lines = [
      `ประสานขอสนับสนุนทรัพยากร: ${resource.name}`,
      `สังกัดเจ้าของ: ${resource.owner_name}`,
      `พื้นที่ปลายทาง: ${targetArea}`,
    ];
    if (selectedIssue) {
      lines.push(
        `เหตุแจ้ง: ${selectedIssue.title} (น้ำเหลือ ${selectedIssue.water_days_remaining} วัน)`,
      );
    }
    if (!isSameBoundary && borrowedByOrg.trim()) {
      lines.push(`หน่วยงานรับยืม: ${borrowedByOrg.trim()}`);
    }
    if (!isSameBoundary && expectedReturnAt) {
      lines.push(`กำหนดส่งคืน: ${expectedReturnAt}`);
    }
    if (note.trim()) {
      lines.push(`หมายเหตุ: ${note.trim()}`);
    }
    return lines.join("\n");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!targetDistrictCode) {
      setError("กรุณาเลือกอำเภอปลายทาง");
      return;
    }
    if (!isSameBoundary && !borrowedByOrg.trim()) {
      setError("กรุณาระบุหน่วยงานที่ขอยืม");
      return;
    }
    if (!isSameBoundary && !ownerContacted) {
      setError("กรุณาติดต่อประสานงานและยืนยันกับเจ้าของทรัพยากรก่อนส่งออก");
      return;
    }
    setSubmitting(true);
    try {
      await api.borrowResource(resource.id, {
        target_district_code: targetDistrictCode,
        target_subdistrict_code: targetSubdistrictCode || null,
        borrowed_by_org: isSameBoundary
          ? resource.owner_name
          : borrowedByOrg.trim(),
        issue_id: issueId ? Number(issueId) : null,
        expected_return_at: isSameBoundary ? null : expectedReturnAt || null,
        note: note.trim(),
        owner_contacted: isSameBoundary ? true : ownerContacted,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isSameBoundary
            ? "บันทึกการส่งลงพื้นที่ไม่สำเร็จ"
            : "บันทึกการให้ยืมไม่สำเร็จ",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isSameBoundary
                ? "ส่งทรัพยากรลงพื้นที่ (ในเขตสังกัด)"
                : isProvinceOwned
                  ? "ส่งออกภารกิจ (ระดับจังหวัด/ศูนย์เขต)"
                  : "ส่งไปช่วยพื้นที่อื่น / ให้ยืมทรัพยากร"}
            </h2>
            <p className="text-sm text-slate-500">{resource.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
          >
            <IconX size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Step 1: Owner Contact Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {isSameBoundary
                    ? "ข้อมูลผู้ดูแลทรัพยากร (สังกัดเดียวกัน)"
                    : "ขั้นตอนที่ 1 · ติดต่อประสานเจ้าของทรัพยากรก่อนส่งออก"}
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900">
                  {contactName}
                </div>
                <div className="text-xs text-slate-600">
                  สังกัด: {resource.owner_name}
                </div>
                {contactPhone ? (
                  <div className="mt-1 text-sm font-semibold text-[#0F2942]">
                    โทร. {contactPhone}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-slate-400">
                    ไม่พบเบอร์โทรศัพท์ในระบบ
                  </div>
                )}
                {contactLineId && (
                  <div className="mt-0.5 text-xs font-semibold text-[#048C3C]">
                    LINE: {contactLineId}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-col gap-1.5">
                {contactPhone && (
                  <a
                    href={telHref}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#173a5c]"
                  >
                    <IconPhone size={13} />
                    <span>โทรประสาน</span>
                  </a>
                )}
                {contactLineId && (
                  <a
                    href={lineHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#06C755] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#05a847]"
                  >
                    <span>ทัก LINE</span>
                  </a>
                )}
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-200/80 pt-2.5">
              {contactPhone && (
                <button
                  type="button"
                  onClick={() => copyText(contactPhone, "phone")}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  {copiedField === "phone" ? (
                    <>
                      <IconCheck size={12} className="text-emerald-600" />
                      <span className="text-emerald-700">คัดลอกเบอร์แล้ว</span>
                    </>
                  ) : (
                    <>
                      <IconClipboard size={12} />
                      <span>คัดลอกเบอร์</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => copyText(buildCoordinationBrief(), "brief")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                {copiedField === "brief" ? (
                  <>
                    <IconCheck size={12} className="text-emerald-600" />
                    <span className="text-emerald-700">
                      คัดลอกข้อความประสานแล้ว
                    </span>
                  </>
                ) : (
                  <>
                    <IconClipboard size={12} />
                    <span>คัดลอกข้อความประสาน (LINE)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Ownership / Dispatch Mode Banner */}
          {isSameBoundary ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
              <strong>ปฏิบัติงานในเขตสังกัดตนเอง:</strong> {resource.owner_name}
              <div className="text-xs text-sky-800 mt-0.5">
                พื้นที่ปลายทางอยู่ในเขตความรับผิดชอบของท่าน ระบบจะแสดงสถานะ{" "}
                <strong>"กำลังใช้งาน"</strong> (ไม่นับเป็นการยืมข้ามพื้นที่)
                และกดเสร็จภารกิจเพื่อกลับพร้อมใช้ได้ใน 1 คลิก
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <strong>สังกัดเจ้าของเดิม (ไม่เปลี่ยนมือ):</strong>{" "}
                {resource.owner_name}
                <div className="text-xs text-amber-800 mt-0.5">
                  เมื่อส่งไปใช้งานข้ามพื้นที่ ระบบจะแสดงสถานะ
                  "ถูกยืมไปช่วยพื้นที่อื่น" และสามารถกดส่งคืนต้นสังกัดได้ใน 1
                  คลิก
                </div>
              </div>

              {isProvinceOwned && (
                <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/80 px-3.5 py-2.5 text-xs text-indigo-950">
                  <span className="inline-block rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white mr-1.5">
                    DEMO NOTE
                  </span>
                  <strong>ถามเจ้าหน้าที่ ปภ.:</strong>{" "}
                  ทรัพยากรระดับจังหวัด/ศูนย์ ปภ. เขต 6 เรียกว่า{" "}
                  <strong>"ออกภารกิจ"</strong> พร้อมกำหนดวันกลับ —
                  ยืนยันหน้างานว่าคนขับไปด้วยหรือไม่และใครรับผิดชอบค่าน้ำมัน
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {activeIssues.length > 0 && (
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                เชื่อมโยงกับจุดแจ้งเหตุภัยแล้ง (แนะนำ — เติมพื้นที่ให้อัตโนมัติ)
              </label>
              <select
                value={issueId}
                onChange={(e) => setIssueId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                <option value="">
                  — ไม่เชื่อมโยง / เลือกพื้นที่ปลายทางเอง —
                </option>
                {activeIssues.map((iss) => (
                  <option key={iss.id} value={iss.id}>
                    [น้ำเหลือ {iss.water_days_remaining} วัน]{" "}
                    {iss.subdistrict_name} อ.{iss.district_name} — {iss.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">
                อำเภอปลายทาง
              </label>
              <select
                value={targetDistrictCode}
                onChange={(e) => {
                  setTargetDistrictCode(e.target.value);
                  setTargetSubdistrictCode("");
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                {districts.map((d) => (
                  <option key={d.code} value={d.code}>
                    อ.{d.name_th}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">
                ตำบลปลายทาง
              </label>
              <select
                value={targetSubdistrictCode}
                onChange={(e) => setTargetSubdistrictCode(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">ระดับอำเภอ / ทั้งอำเภอ</option>
                {subdistricts.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name_th}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!isSameBoundary && (
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">
                หน่วยงาน / ผู้รับยืมไปใช้งาน
              </label>
              <input
                type="text"
                required
                value={borrowedByOrg}
                onChange={(e) => setBorrowedByOrg(e.target.value)}
                placeholder="เช่น อบต.ดงเค็ง อ.หนองสองห้อง"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          )}

          <div className={isSameBoundary ? "" : "grid grid-cols-2 gap-3"}>
            {!isSameBoundary && (
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700">
                  กำหนดส่งคืน (ไม่บังคับ)
                </label>
                <input
                  type="date"
                  value={expectedReturnAt}
                  onChange={(e) => setExpectedReturnAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">
                หมายเหตุสั้นๆ
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น ช่วยเติมน้ำประปาหมู่บ้าน"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          {!isSameBoundary && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs text-amber-950">
              <input
                type="checkbox"
                checked={ownerContacted}
                onChange={(e) => {
                  setOwnerContacted(e.target.checked);
                  if (e.target.checked) setError("");
                }}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
              />
              <span>
                <strong>ยืนยันการประสานงานเจ้าของทรัพยากรแล้ว:</strong>{" "}
                ติดต่อ {contactName}
                {contactPhone ? ` (${contactPhone})` : ""} แล้ว
                และยืนยันพร้อมส่งออกปฏิบัติงาน
              </span>
            </label>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting || (!isSameBoundary && !ownerContacted)}
              className={`rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 ${isSameBoundary
                  ? "bg-[#0F2942] hover:bg-[#173a5c]"
                  : "bg-amber-600 hover:bg-amber-700"
                }`}
            >
              {submitting
                ? "กำลังบันทึก..."
                : isSameBoundary
                  ? "ยืนยันส่งลงพื้นที่"
                  : isProvinceOwned
                    ? "ยืนยันส่งออกภารกิจ"
                    : "ยืนยันส่งไปช่วย / ให้ยืม"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
