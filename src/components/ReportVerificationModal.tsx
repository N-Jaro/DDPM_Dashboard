import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LOCAL_REPORT_STATUS_LABELS,
  type LocalReport,
} from "../data/mockReports";
import {
  type ReportVerificationDraft,
  type ReportVerificationOutcome,
  type ReportVerificationPriority,
  type ReportVerificationRecord,
} from "../types/ReportVerification";

interface ReportVerificationModalProps {
  report: LocalReport;
  history: ReportVerificationRecord[];
  onCancel: () => void;
  onSave: (draft: ReportVerificationDraft) => void;
}

const outcomes: Array<{
  value: ReportVerificationOutcome;
  label: string;
}> = [
  { value: "confirmed", label: "ยืนยันข้อมูลถูกต้อง" },
  { value: "additionalInfo", label: "ต้องการข้อมูลเพิ่มเติม" },
  { value: "duplicate", label: "พบว่าเป็นรายงานซ้ำ" },
  { value: "invalid", label: "ไม่พบเหตุการณ์/ข้อมูลไม่ถูกต้อง" },
];

const priorities: Array<{
  value: ReportVerificationPriority;
  label: string;
  description: string;
  style: string;
}> = [
  {
    value: "P1",
    label: "วิกฤต",
    description: "เร่งด่วนสูงสุด มีความเสี่ยงต่อชีวิตหรือกระทบเป็นวงกว้าง",
    style: "border-red-200 bg-red-50 text-red-800",
  },
  {
    value: "P2",
    label: "สูง",
    description: "ผลกระทบรุนแรง ควรเร่งประสานและดำเนินการ",
    style: "border-orange-200 bg-orange-50 text-orange-800",
  },
  {
    value: "P3",
    label: "ปานกลาง",
    description: "มีผลกระทบ ควรติดตามและวางแผนช่วยเหลือ",
    style: "border-amber-200 bg-amber-50 text-amber-800",
  },
  {
    value: "P4",
    label: "ต่ำ",
    description: "ผลกระทบจำกัด ติดตามและดำเนินการตามลำดับ",
    style: "border-slate-200 bg-slate-50 text-slate-700",
  },
];

const outcomeLabels = Object.fromEntries(
  outcomes.map(({ value, label }) => [value, label]),
) as Record<ReportVerificationOutcome, string>;

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function InformationField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-[#263B50]">
        {value || "ไม่พบข้อมูล"}
      </dd>
    </div>
  );
}

function ReportVerificationModal({
  report,
  history,
  onCancel,
  onSave,
}: ReportVerificationModalProps) {
  const [outcome, setOutcome] = useState<ReportVerificationOutcome | "">("");
  const [outcomeDetails, setOutcomeDetails] = useState("");
  const [relatedReportId, setRelatedReportId] = useState("");
  const [priority, setPriority] = useState<ReportVerificationPriority | "">("");
  const [notes, setNotes] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [onCancel]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!outcome || !priority) return;

    onSave({
      reportId: report.id,
      outcome,
      outcomeDetails: outcomeDetails.trim(),
      relatedReportId: relatedReportId.trim(),
      priority,
      notes: notes.trim(),
    });
  };

  const location = [
    report.village.replace(/^บ\./, "").trim()
      ? `หมู่บ้าน${report.village.replace(/^บ\./, "").trim()}`
      : "",
    report.moo.replace(/^ม\.\s*/, "").trim()
      ? `หมู่ที่ ${report.moo.replace(/^ม\.\s*/, "").trim()}`
      : "",
    report.subdistrict.replace(/^ต\./, "").trim()
      ? `ตำบล${report.subdistrict.replace(/^ต\./, "").trim()}`
      : "",
    report.district.replace(/^อ\./, "").trim()
      ? `อำเภอ${report.district.replace(/^อ\./, "").trim()}`
      : "",
    report.province.replace(/^จังหวัด/, "").trim()
      ? `จังหวัด${report.province.replace(/^จังหวัด/, "").trim()}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        aria-labelledby="report-verification-title"
        aria-modal="true"
        className="my-auto flex max-h-[calc(100vh-1.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none sm:max-h-[calc(100vh-3rem)]"
        role="dialog"
        tabIndex={-1}
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-7">
          <div>
            <p className="text-xs font-medium text-[#1765a9]">
              ตรวจสอบความถูกต้องก่อนดำเนินการต่อ
            </p>
            <h2
              id="report-verification-title"
              className="mt-1 text-xl font-semibold text-[#263B50]"
            >
              ตรวจสอบข้อมูลรายงาน
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              รหัสเหตุการณ์ {report.id}
            </p>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่างตรวจสอบ"
            onClick={onCancel}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1765a9]"
          >
            <svg
              aria-hidden="true"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                d="m6 6 12 12M18 6 6 18"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
              />
            </svg>
          </button>
        </header>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
        >
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
            <section aria-labelledby="verification-event-title">
              <h3
                id="verification-event-title"
                className="mb-3 text-base font-semibold text-[#263B50]"
              >
                1. ข้อมูลเหตุการณ์
              </h3>
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <InformationField label="รหัสเหตุการณ์" value={report.id} />
                <InformationField label="ประเภทปัญหา" value={report.category} />
                <InformationField
                  label="สถานะการดำเนินงาน"
                  value={LOCAL_REPORT_STATUS_LABELS[report.status]}
                />
                <div className="sm:col-span-2 lg:col-span-3">
                  <InformationField
                    label="รายละเอียดสถานการณ์"
                    value={report.details}
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <InformationField label="พื้นที่" value={location} />
                </div>
                <InformationField
                  label="วันที่และเวลาที่แจ้ง"
                  value="ไม่พบข้อมูลในรายงาน"
                />
                <InformationField
                  label="จำนวนครัวเรือน"
                  value={report.households.toLocaleString("th-TH")}
                />
                <InformationField
                  label="จำนวนประชาชน"
                  value={report.people.toLocaleString("th-TH")}
                />
                <InformationField
                  label="กลุ่มเปราะบาง"
                  value="ไม่พบข้อมูลในรายงาน"
                />
                <InformationField
                  label="รูปภาพประกอบ"
                  value="ไม่พบรูปภาพในรายงาน"
                />
                <InformationField
                  label="พิกัดตำแหน่ง (ละติจูด, ลองจิจูด)"
                  value={`${report.lat}, ${report.lng}`}
                />
              </dl>
            </section>

            <section
              aria-labelledby="verification-result-title"
              className="border-t border-slate-100 pt-5"
            >
              <h3
                id="verification-result-title"
                className="mb-3 text-base font-semibold text-[#263B50]"
              >
                2. ผลการตรวจสอบ
              </h3>
              <label className="block text-sm font-medium text-slate-700">
                ผลการตรวจสอบ <span className="text-red-600">*</span>
                <select
                  required
                  value={outcome}
                  onChange={(event) => {
                    setOutcome(
                      event.target.value as ReportVerificationOutcome | "",
                    );
                    setOutcomeDetails("");
                    setRelatedReportId("");
                  }}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-[#263B50] outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
                >
                  <option value="" disabled>
                    เลือกผลการตรวจสอบ
                  </option>
                  {outcomes.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              {outcome === "additionalInfo" && (
                <label className="mt-3 block text-sm font-medium text-slate-700">
                  ข้อมูลที่ต้องการขอเพิ่มเติม{" "}
                  <span className="text-red-600">*</span>
                  <textarea
                    required
                    value={outcomeDetails}
                    onChange={(event) => setOutcomeDetails(event.target.value)}
                    rows={3}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
                    placeholder="ระบุข้อมูลหรือหลักฐานที่ต้องการเพิ่มเติม"
                  />
                </label>
              )}

              {outcome === "duplicate" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700">
                    รหัสเหตุการณ์หลักที่เกี่ยวข้อง{" "}
                    <span className="text-red-600">*</span>
                    <input
                      required
                      value={relatedReportId}
                      onChange={(event) =>
                        setRelatedReportId(event.target.value)
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
                      placeholder="ระบุรหัสเหตุการณ์"
                    />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    รายละเอียดประกอบ (ถ้ามี)
                    <input
                      value={outcomeDetails}
                      onChange={(event) =>
                        setOutcomeDetails(event.target.value)
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
                      placeholder="ข้อมูลที่ช่วยยืนยันว่าเป็นรายงานซ้ำ"
                    />
                  </label>
                </div>
              )}

              {outcome === "invalid" && (
                <label className="mt-3 block text-sm font-medium text-slate-700">
                  รายละเอียดเหตุผล{" "}
                  <span className="text-red-600">*</span>
                  <textarea
                    required
                    value={outcomeDetails}
                    onChange={(event) => setOutcomeDetails(event.target.value)}
                    rows={3}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
                    placeholder="ระบุเหตุผลที่ไม่พบเหตุการณ์หรือข้อมูลไม่ถูกต้อง"
                  />
                </label>
              )}
            </section>

            <section
              aria-labelledby="verification-priority-title"
              className="border-t border-slate-100 pt-5"
            >
              <h3
                id="verification-priority-title"
                className="mb-1 text-base font-semibold text-[#263B50]"
              >
                3. การประเมินความสำคัญ{" "}
                <span className="text-red-600">*</span>
              </h3>
              <p className="mb-3 text-xs text-slate-500">
                ระดับ Priority ใช้สำหรับจัดลำดับความสำคัญ และไม่เปลี่ยนสถานะการดำเนินงาน
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {priorities.map((item) => (
                  <label
                    key={item.value}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 ${item.style} ${
                      priority === item.value
                        ? "ring-2 ring-[#1765a9] ring-offset-1"
                        : ""
                    }`}
                  >
                    <input
                      required
                      type="radio"
                      name="verification-priority"
                      value={item.value}
                      checked={priority === item.value}
                      onChange={() => setPriority(item.value)}
                      className="mt-1 accent-[#1765a9]"
                    />
                    <span>
                      <span className="text-sm font-semibold">
                        {item.value} {item.label}
                      </span>
                      <span className="mt-0.5 block text-xs opacity-80">
                        {item.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </section>

            <section
              aria-labelledby="verification-record-title"
              className="border-t border-slate-100 pt-5"
            >
              <h3
                id="verification-record-title"
                className="mb-3 text-base font-semibold text-[#263B50]"
              >
                4. บันทึกผลการตรวจสอบ
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <InformationField
                  label="เจ้าหน้าที่ผู้ตรวจสอบ"
                  value="ไม่พบข้อมูลบัญชีผู้ใช้งานในระบบ"
                />
                <InformationField
                  label="วันที่และเวลาบันทึก"
                  value={`${new Date().toLocaleString("th-TH")} (บันทึกเวลาจริงเมื่อกดบันทึก)`}
                />
              </div>
              <label className="mt-3 block text-sm font-medium text-slate-700">
                หมายเหตุเพิ่มเติม (ถ้ามี)
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
                  placeholder="บันทึกข้อมูลประกอบการตรวจสอบ"
                />
              </label>
            </section>

            <section
              aria-labelledby="verification-history-title"
              className="border-t border-slate-100 pt-5"
            >
              <h3
                id="verification-history-title"
                className="mb-3 text-base font-semibold text-[#263B50]"
              >
                ประวัติการตรวจสอบในหน้านี้
              </h3>
              <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                ประวัตินี้เก็บไว้ในหน่วยความจำของหน้านี้เท่านั้น
                และจะหายเมื่อรีเฟรชหรือออกจากหน้า
              </p>
              {history.length === 0 ? (
                <p className="rounded-lg bg-slate-50 px-3 py-4 text-sm text-slate-500">
                  ยังไม่มีประวัติการตรวจสอบ
                </p>
              ) : (
                <ol className="space-y-2">
                  {history.map((record) => (
                    <li
                      key={record.id}
                      className="rounded-lg border border-slate-200 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#263B50]">
                          {outcomeLabels[record.outcome]}
                        </span>
                        <time
                          className="text-xs text-slate-500"
                          dateTime={record.reviewedAt}
                        >
                          {formatDateTime(record.reviewedAt)}
                        </time>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {record.priority} · ผู้ตรวจสอบ:{" "}
                        {record.reviewer ?? "ไม่พบข้อมูลผู้ใช้งาน"}
                      </p>
                      {record.relatedReportId && (
                        <p className="mt-1 text-xs text-slate-600">
                          รหัสเหตุการณ์หลัก: {record.relatedReportId}
                        </p>
                      )}
                      {record.outcomeDetails && (
                        <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">
                          {record.outcomeDetails}
                        </p>
                      )}
                      {record.notes && (
                        <p className="mt-1 whitespace-pre-wrap text-xs text-slate-500">
                          หมายเหตุ: {record.notes}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-white px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1765a9]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#1765a9] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#12558f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
            >
              บันทึกผลตรวจสอบ
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default ReportVerificationModal;
