import type { ReactNode } from "react";
import {
  LOCAL_REPORT_STATUS_LABELS,
  type LocalReport,
  type LocalReportStatus,
} from "../data/mockReports";

type ReportIconName = "all" | "pending" | "inProgress" | "completed";

interface ReportCard {
  title: string;
  status: "all" | LocalReportStatus;
  description: string;
  icon: ReportIconName;
  accent: string;
  iconStyle: string;
  barStyle: string;
}

const reportCards: ReportCard[] = [
  {
    title: "รายงานทั้งหมด",
    status: "all",
    description: "รายงานที่ส่งเข้ามาทั้งหมด",
    icon: "all",
    accent: "border-t-[#1765a9]",
    iconStyle: "bg-blue-50 text-[#1765a9]",
    barStyle: "bg-[#1765a9]",
  },
  {
    title: LOCAL_REPORT_STATUS_LABELS.pending,
    status: "pending",
    description: "รอเจ้าหน้าที่ตรวจสอบข้อมูล",
    icon: "pending",
    accent: "border-t-amber-500",
    iconStyle: "bg-amber-50 text-amber-600",
    barStyle: "bg-amber-500",
  },
  {
    title: LOCAL_REPORT_STATUS_LABELS.inProgress,
    status: "inProgress",
    description: "อยู่ระหว่างประสานงานและแก้ไข",
    icon: "inProgress",
    accent: "border-t-sky-500",
    iconStyle: "bg-sky-50 text-sky-600",
    barStyle: "bg-sky-500",
  },
  {
    title: LOCAL_REPORT_STATUS_LABELS.completed,
    status: "completed",
    description: "ดำเนินการและติดตามผลแล้ว",
    icon: "completed",
    accent: "border-t-emerald-500",
    iconStyle: "bg-emerald-50 text-emerald-600",
    barStyle: "bg-emerald-500",
  },
];

function ReportIcon({ name }: { name: ReportIconName }) {
  const paths: Record<ReportIconName, ReactNode> = {
    all: (
      <>
        <path d="M8 4h8l4 4v12H8z" />
        <path d="M16 4v4h4M11 12h6M11 16h6" />
        <path d="M5 8v12h3" />
      </>
    ),
    pending: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    inProgress: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
      </>
    ),
    completed: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 2.5 2.5L16 9" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

function KPI_LocalDataPage({ reports }: { reports: LocalReport[] }) {
  const reportCounts: Record<"all" | LocalReportStatus, number> = {
    all: reports.length,
    pending: reports.filter((report) => report.status === "pending").length,
    inProgress: reports.filter((report) => report.status === "inProgress")
      .length,
    completed: reports.filter((report) => report.status === "completed")
      .length,
  };
  const totalReports = reportCounts.all;

  return (
    <section aria-labelledby="local-reports-kpi-title" className="mt-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 sm:gap-4">
        {reportCards.map((report) => {
          const value = reportCounts[report.status];
          const percentage = Math.round((value / totalReports) * 100);

          return (
            <article
              key={report.title}
              className={`group min-w-0 overflow-hidden rounded-2xl border border-slate-200 border-t-4 ${report.accent} bg-white p-3 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-medium text-slate-600">
                    {report.title}
                  </h3>
                  <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-[#263B50]">
                    {value.toLocaleString("th-TH")}
                  </p>
                </div>
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${report.iconStyle}`}
                >
                  <ReportIcon name={report.icon} />
                </span>
              </div>

              <p className="min-h-5 text-xs text-slate-500">
                {report.description}
              </p>

              <div className="mt-1.5">
                <div className="mb-1.5 flex items-center justify-between text-[12px] text-slate-400">
                  <span>{report.status === "all" ? "ภาพรวม" : "สัดส่วน"}</span>
                  <span className="font-medium tabular-nums text-slate-500">
                    {percentage}%
                  </span>
                </div>
                <div
                  aria-label={`${report.title} ${percentage}% ของรายงานทั้งหมด`}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percentage}
                  className="h-1.5 overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ${report.barStyle}`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default KPI_LocalDataPage;
