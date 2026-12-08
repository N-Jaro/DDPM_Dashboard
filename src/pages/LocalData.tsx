import { useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import KPI_LocalDataPage from "../components/KPI_LocalDataPage";
import AreaIncidentSummary from "../components/AreaIncidentSummary";
import LocalReportList from "../components/LocalReportList";
import LocalDataMap from "../components/map/LocalDataMap";
import ReportVerificationModal from "../components/ReportVerificationModal";
import type { FilterContextType } from "../layout/MainLayout";
import {
  mockReports,
  type LocalReportStatus,
} from "../data/mockReports";
import { useIncidentWorkflow } from "../context/useIncidentWorkflow";
import type {
  ReportVerificationDraft,
  ReportVerificationRecord,
} from "../types/ReportVerification";

type ReportFilter = "all" | LocalReportStatus;

function normalizeAreaName(value: string): string {
  return value
    .replace(/^(จังหวัด|อำเภอ|ตำบล|หมู่บ้าน|ต\.|อ\.|บ\.|ม\.)\s*/u, "")
    .trim();
}

function LocalData() {
  const navigate = useNavigate();
  const { workflows, addVerification } = useIncidentWorkflow();
  const [statusFilter, setStatusFilter] = useState<ReportFilter>("all");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [verificationReportId, setVerificationReportId] = useState<
    string | null
  >(null);
  const { province, district, subdistrict, village, selectArea } =
    useOutletContext<FilterContextType>();
  const reports = useMemo(
    () =>
      mockReports.filter(
        (report) =>
          (!province ||
            normalizeAreaName(report.province) ===
              normalizeAreaName(province)) &&
          (!district ||
            normalizeAreaName(report.district) ===
              normalizeAreaName(district)) &&
          (!subdistrict ||
            normalizeAreaName(report.subdistrict) ===
              normalizeAreaName(subdistrict)) &&
          (!village ||
            normalizeAreaName(report.village) === normalizeAreaName(village)),
      ),
    [district, province, subdistrict, village],
  );
  const visibleReports = useMemo(
    () =>
      statusFilter === "all"
        ? reports
        : reports.filter((report) => report.status === statusFilter),
    [reports, statusFilter],
  );
  const selectReport = (reportId: string) => {
    setSelectedReportId(reportId);
    setSelectionVersion((version) => version + 1);
  };
  const verificationReport =
    reports.find((report) => report.id === verificationReportId) ?? null;
  const latestVerificationByReportId = useMemo(() => {
    const latest = new Map<string, ReportVerificationRecord>();
    Object.entries(workflows).forEach(([reportId, workflow]) => {
      if (workflow.verifications[0]) {
        latest.set(reportId, workflow.verifications[0]);
      }
    });
    return latest;
  }, [workflows]);
  const saveVerification = (draft: ReportVerificationDraft) => {
    addVerification(draft);
    setVerificationReportId(null);
  };
  return (
    <div className="font-kanit">
      <div className="mb-3 flex min-w-0 items-stretch gap-3">
        <span
          aria-hidden="true"
          className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-[#1765a9]"
        />
        <div className="min-w-0">
          <span className="text-xl font-semibold text-[#263B50]">
            ข้อมูลจากพื้นที่ในบริบท
          </span>
          <p className="text-sm text-slate-500">
            ติดตามรายงานเหตุการณ์และประสานการช่วยเหลือในพื้นที่
          </p>
        </div>
      </div>
      {/* <hr className="border border-zinc-200" /> */}
      <KPI_LocalDataPage reports={reports} />

      <section aria-labelledby="local-report-map-title" className="mt-4">
        <div className="mb-3 flex min-w-0 items-stretch gap-3">
          <span
            aria-hidden="true"
            className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-[#1765a9]"
          />
          <div className="min-w-0">
            <h2
              id="local-report-map-title"
              className="text-lg font-semibold text-[#263B50]"
            >
              แผนที่และรายการแจ้งเหตุจากพื้นที่
            </h2>
            <p className="text-sm text-slate-500">
              เลือกหมุดเพื่อดูรายละเอียด และติดตามรายงานเรียงตามระดับความเสี่ยง
            </p>
            {/* <p className="mt-1 text-xs font-medium text-[#1765a9]">
              ขอบเขตที่เลือก: {selectedArea}
            </p> */}
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <LocalDataMap
              reports={reports}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              selectedReportId={selectedReportId}
              selectionVersion={selectionVersion}
              province={province}
              district={district}
              subdistrict={subdistrict}
              village={village}
            />
          </div>
          <LocalReportList
            reports={visibleReports}
            onSelectReport={selectReport}
            onViewDetails={setVerificationReportId}
            onManageIncident={(reportId) =>
              navigate(`/incidents/${encodeURIComponent(reportId)}`)
            }
            latestVerificationByReportId={latestVerificationByReportId}
          />
        </div>
      </section>
      <AreaIncidentSummary
        key={JSON.stringify([province, district, subdistrict, village])}
        reports={reports}
        selectedSubdistrict={subdistrict}
        onSelectVillage={selectArea}
      />
      {verificationReport && (
        <ReportVerificationModal
          report={verificationReport}
          history={
            workflows[verificationReport.id]?.verifications ?? []
          }
          onCancel={() => setVerificationReportId(null)}
          onSave={saveVerification}
        />
      )}
    </div>
  );
}

export default LocalData;
