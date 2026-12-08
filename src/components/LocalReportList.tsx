import {
  LOCAL_REPORT_SEVERITY_LABELS,
  LOCAL_REPORT_SEVERITY_ORDER,
  LOCAL_REPORT_STATUS_LABELS,
  type LocalReport,
  type LocalReportSeverity,
  type LocalReportStatus,
} from "../data/mockReports";
import {
  type ReportVerificationOutcome,
  type ReportVerificationRecord,
} from "../types/ReportVerification";

const severityStyles: Record<LocalReportSeverity, string> = {
  high: "bg-red-50 text-red-700 ring-red-100",
  medium: "bg-amber-50 text-amber-700 ring-amber-100",
  watch: "bg-yellow-50 text-yellow-700 ring-yellow-100",
};

const statusStyles: Record<LocalReportStatus, string> = {
  pending: "bg-slate-100 text-slate-600",
  inProgress: "bg-sky-50 text-sky-700",
  completed: "bg-emerald-50 text-emerald-700",
};

const statusLegend = [
  {
    status: "pending",
    label: LOCAL_REPORT_STATUS_LABELS.pending,
    color: "#F59E0B",
  },
  {
    status: "inProgress",
    label: LOCAL_REPORT_STATUS_LABELS.inProgress,
    color: "#0EA5E9",
  },
  {
    status: "completed",
    label: LOCAL_REPORT_STATUS_LABELS.completed,
    color: "#16A34A",
  },
] as const;

const verificationOutcomeLabels: Record<ReportVerificationOutcome, string> = {
  confirmed: "ยืนยันข้อมูลถูกต้อง",
  additionalInfo: "ต้องการข้อมูลเพิ่มเติม",
  duplicate: "พบว่าเป็นรายงานซ้ำ",
  invalid: "ไม่พบเหตุการณ์/ข้อมูลไม่ถูกต้อง",
};

function LocalReportList({
  reports: filteredReports,
  onSelectReport,
  onViewDetails,
  onManageIncident,
  latestVerificationByReportId,
}: {
  reports: LocalReport[];
  onSelectReport: (reportId: string) => void;
  onViewDetails: (reportId: string) => void;
  onManageIncident: (reportId: string) => void;
  latestVerificationByReportId: ReadonlyMap<string, ReportVerificationRecord>;
}) {
  const reports = [...filteredReports].sort(
    (first, second) =>
      LOCAL_REPORT_SEVERITY_ORDER.indexOf(first.severity) -
        LOCAL_REPORT_SEVERITY_ORDER.indexOf(second.severity) ||
      first.id.localeCompare(second.id),
  );

  return (
    <section
      aria-labelledby="local-report-list-title"
      className="flex h-[500px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <header className="border-b border-slate-100 p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="local-report-list-title"
              className="text-lg font-semibold text-[#263B50]"
            >
              รายการแจ้งเหตุจากพื้นที่
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              เรียงตามระดับความเสี่ยงจากสูงไปต่ำ
            </p>
            <div
              aria-label="คำอธิบายสีจุดบนแผนที่"
              className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-500"
              role="list"
            >
              {statusLegend.map((item) => (
                <span
                  key={item.status}
                  className="inline-flex items-center gap-1.5"
                  role="listitem"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium tabular-nums text-slate-600">
            {reports.length.toLocaleString("th-TH")} รายการ
          </span>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {reports.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-sm text-slate-500">
            ไม่พบรายงานในพื้นที่ที่เลือก
          </div>
        ) : (
          reports.map((report) => {
            const village = report.village.replace(/^บ\./, "").trim();
            const moo = report.moo.replace(/^ม\.\s*/, "").trim();
            const subdistrict = report.subdistrict.replace(/^ต\./, "").trim();
            const province = report.province.replace(/^จังหวัด/, "").trim();
            const latestVerification = latestVerificationByReportId.get(
              report.id,
            );

            return (
              <article
                key={report.id}
                aria-label={`รายงาน ${report.id}; กด Enter หรือ Space เพื่อแสดงตำแหน่งบนแผนที่`}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-blue-200 hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                onClick={() => onSelectReport(report.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectReport(report.id);
                  }
                }}
                role="group"
                tabIndex={0}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 text-lg font-semibold leading-5 text-[#263B50]">
                    {report.category}
                  </h3>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${severityStyles[report.severity]}`}
                  >
                    {LOCAL_REPORT_SEVERITY_LABELS[report.severity]}
                  </span>
                </div>

                <p className="mt-1 text-xs leading-5 text-slate-500">
                  {report.details}
                </p>

                <p className="mt-2 break-words text-xs leading-5 text-slate-600">
                  หมู่ที่ {moo || "-"} {village ? `หมู่บ้าน${village}` : ""}
                  {" · "}ตำบล{subdistrict} · อำเภอ{report.district}
                  {" · "}จังหวัด{province}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>
                    <span className="font-medium text-slate-700">
                      {report.households.toLocaleString("th-TH")}
                    </span>{" "}
                    ครัวเรือน
                  </span>
                  <span>
                    <span className="font-medium text-slate-700">
                      {report.people.toLocaleString("th-TH")}
                    </span>{" "}
                    คน
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <span className="font-mono text-[11px] font-medium text-slate-400">
                    รหัส {report.id}
                  </span>
                  <span className="flex flex-wrap items-center justify-end gap-1.5">
                    <span
                      title="สถานะการดำเนินงาน"
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyles[report.status]}`}
                    >
                      ดำเนินงาน: {LOCAL_REPORT_STATUS_LABELS[report.status]}
                    </span>
                    {latestVerification && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        ตรวจสอบ:{" "}
                        {verificationOutcomeLabels[latestVerification.outcome]}
                      </span>
                    )}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-start gap-2">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onViewDetails(report.id);
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    className="rounded-md border border-[#1765a9] bg-blue-50 px-3 py-1.5 text-xs font-medium text-[#1765a9] transition hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1765a9]"
                  >
                    ดูรายละเอียด
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onManageIncident(report.id);
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 transition hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1765a9]"
                  >
                    จัดการเหตุการณ์
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

export default LocalReportList;
