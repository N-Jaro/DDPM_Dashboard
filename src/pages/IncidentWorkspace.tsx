import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ReportVerificationModal from "../components/ReportVerificationModal";
import {
  AssistancePlanModal,
  CoordinationModal,
} from "../components/IncidentWorkspaceModals";
import { mockReports, LOCAL_REPORT_STATUS_LABELS } from "../data/mockReports";
import { useIncidentWorkflow } from "../context/useIncidentWorkflow";
import type {
  AssistancePlanStatus,
  IncidentTimelineEntry,
} from "../types/IncidentWorkflow";
import type { ReportVerificationOutcome } from "../types/ReportVerification";

const verificationLabels: Record<ReportVerificationOutcome, string> = {
  confirmed: "ยืนยันข้อมูลถูกต้อง",
  additionalInfo: "ต้องการข้อมูลเพิ่มเติม",
  duplicate: "พบว่าเป็นรายงานซ้ำ",
  invalid: "ไม่พบเหตุการณ์/ข้อมูลไม่ถูกต้อง",
};

const priorityLabels: Record<string, string> = {
  P1: "P1 · วิกฤต",
  P2: "P2 · สูง",
  P3: "P3 · ปานกลาง",
  P4: "P4 · ต่ำ",
};

const planStatusLabels: Record<AssistancePlanStatus, string> = {
  planned: "วางแผนแล้ว",
  inProgress: "กำลังดำเนินการ",
  completed: "เสร็จสิ้น",
  cancelled: "ยกเลิกแผน",
};

const coordinationChannelLabels = {
  phone: "โทรศัพท์",
  line: "LINE",
  email: "อีเมล",
  inPerson: "ประสานงานโดยตรง",
  other: "อื่น ๆ",
};

const timelineLabels: Record<IncidentTimelineEntry["kind"], string> = {
  received: "รับแจ้งเหตุ",
  verification: "ตรวจสอบข้อมูล",
  coordination: "ประสานงาน",
  plan: "แผนช่วยเหลือ",
  operation: "เริ่มปฏิบัติการ",
  closed: "ปิดเหตุการณ์",
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "ไม่พบข้อมูลวันเวลา";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "ไม่พบข้อมูลวันเวลา"
    : date.toLocaleString("th-TH", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function getIncidentArea(report: (typeof mockReports)[number]): string {
  return [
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
}

function Section({
  number,
  title,
  description,
  action,
  children,
}: {
  number: number;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-sm font-bold text-[#1765a9]">
            {number}
          </span>
          <div>
            <h2 className="text-lg font-semibold text-[#263B50]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-sm text-slate-500">{description}</p>
            )}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Info({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 rounded-xl bg-slate-50 p-3 ${className}`}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-[#263B50]">
        {children || "ไม่พบข้อมูล"}
      </dd>
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
      {children}
    </div>
  );
}

function IncidentWorkspace() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    workflows,
    addVerification,
    addCoordination,
    addPlan,
    updatePlanStatus,
    closeIncident,
  } = useIncidentWorkflow();
  const [isVerificationOpen, setIsVerificationOpen] = useState(false);
  const [isCoordinationOpen, setIsCoordinationOpen] = useState(false);
  const [isPlanOpen, setIsPlanOpen] = useState(false);

  const report = mockReports.find((item) => item.id === id);
  const workflow = id ? workflows[id] : undefined;
  const verificationHistory = workflow?.verifications ?? [];
  const latestVerification = verificationHistory[0];
  const coordinations = workflow?.coordinations ?? [];
  const plans = workflow?.plans ?? [];
  const isClosed = Boolean(workflow?.closedAt);
  const incidentArea = report ? getIncidentArea(report) : "";

  const timeline = useMemo(() => {
    if (!report || !id) return [];
    const received: IncidentTimelineEntry = {
      id: `received-${report.id}`,
      incidentId: report.id,
      kind: "received",
      occurredAt: null,
      actor: null,
      details: `รับรายงานเหตุการณ์: ${report.category}`,
    };
    return [received, ...(workflow?.timeline ?? [])].sort((first, second) => {
      if (!first.occurredAt) return -1;
      if (!second.occurredAt) return 1;
      return first.occurredAt.localeCompare(second.occurredAt);
    });
  }, [id, report, workflow?.timeline]);

  if (!report || !id) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#EAF2FB] p-6 font-kanit">
        <section className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-[#263B50]">
            ไม่พบเหตุการณ์นี้
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            รหัสเหตุการณ์อาจไม่ถูกต้องหรือไม่มีอยู่ในข้อมูลปัจจุบัน
          </p>
          <button
            type="button"
            onClick={() => navigate("/local-data")}
            className="mt-5 rounded-lg bg-[#1765a9] px-4 py-2 text-sm font-medium text-white hover:bg-[#12558f]"
          >
            กลับไปหน้าข้อมูลจากพื้นที่
          </button>
        </section>
      </main>
    );
  }

  const handleCloseIncident = () => {
    if (isClosed) return;
    const confirmed = window.confirm(
      `ยืนยันปิดเหตุการณ์ ${report.id} หรือไม่? การปิดเหตุการณ์จะถูกบันทึกใน Timeline`,
    );
    if (confirmed) closeIncident(report.id);
  };

  return (
    <main className="min-h-screen bg-[#EAF2FB] font-kanit text-[#263B50]">
      <header className="bg-[#0F3A60] px-4 py-5 text-white shadow-lg sm:px-8">
        <div className="mx-auto max-w-7xl">
          <button
            type="button"
            onClick={() => navigate("/local-data")}
            className="mb-4 inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm font-medium transition hover:bg-white/20"
          >
            <span aria-hidden="true">←</span>
            กลับไปข้อมูลจากพื้นที่
          </button>
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div className="min-w-0">
              <p className="text-sm text-blue-200">
                Workspace จัดการเหตุการณ์
              </p>
              <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
                {report.category}
              </h1>
              <p className="mt-1 font-mono text-sm text-blue-100">
                {report.id}
              </p>
              <p className="mt-2 text-sm text-blue-100">{incidentArea}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm">
                Priority:{" "}
                {latestVerification
                  ? priorityLabels[latestVerification.priority]
                  : "ยังไม่ประเมิน"}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm">
                ตรวจสอบ:{" "}
                {latestVerification
                  ? verificationLabels[latestVerification.outcome]
                  : "ยังไม่ได้ตรวจสอบ"}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm">
                ประสานงาน:{" "}
                {coordinations.length
                  ? `บันทึกแล้ว ${coordinations.length} ครั้ง`
                  : "ยังไม่มีรายการ"}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm">
                ดำเนินงาน:{" "}
                {isClosed
                  ? "ปิดเหตุการณ์"
                  : LOCAL_REPORT_STATUS_LABELS[report.status]}
              </span>
              {!isClosed && (
                <button
                  type="button"
                  onClick={handleCloseIncident}
                  className="rounded-full border border-white/40 px-3 py-1.5 text-sm font-medium transition hover:bg-white/10"
                >
                  ปิดเหตุการณ์
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-8 sm:py-7">
        <Section number={1} title="ข้อมูลเหตุการณ์">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Info label="รหัสเหตุการณ์">{report.id}</Info>
            <Info label="ประเภทปัญหา">{report.category}</Info>
            <Info label="วันที่และเวลาที่แจ้ง">ไม่พบข้อมูลในรายงาน</Info>
            <Info label="รายละเอียดสถานการณ์" className="sm:col-span-2 lg:col-span-3">
              {report.details}
            </Info>
            <Info label="พื้นที่เกิดเหตุ" className="sm:col-span-2 lg:col-span-3">
              {incidentArea}
            </Info>
            <Info label="จำนวนครัวเรือน">
              {report.households.toLocaleString("th-TH")} ครัวเรือน
            </Info>
            <Info label="จำนวนประชาชน">
              {report.people.toLocaleString("th-TH")} คน
            </Info>
            <Info label="กลุ่มเปราะบาง">ไม่พบข้อมูลในรายงาน</Info>
            <Info label="รูปภาพหลักฐาน">ไม่พบรูปภาพในรายงาน</Info>
            <Info label="พิกัด (ละติจูด, ลองจิจูด)">
              {report.lat}, {report.lng}
            </Info>
          </dl>
        </Section>

        <Section
          number={2}
          title="ผลการตรวจสอบ"
          description="ผลตรวจสอบแยกจากสถานะการดำเนินงาน"
          action={
            <button
              type="button"
              onClick={() => setIsVerificationOpen(true)}
              className="rounded-lg border border-[#1765a9] bg-blue-50 px-3 py-2 text-sm font-medium text-[#1765a9] hover:bg-blue-100"
            >
              แก้ไขผลการตรวจสอบ
            </button>
          }
        >
          {latestVerification ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Info label="ผลการตรวจสอบ">
                {verificationLabels[latestVerification.outcome]}
              </Info>
              <Info label="Priority">
                {priorityLabels[latestVerification.priority]}
              </Info>
              <Info label="เจ้าหน้าที่ผู้ตรวจสอบ">
                {latestVerification.reviewer ?? "ไม่พบข้อมูลผู้ใช้งาน"}
              </Info>
              <Info label="วันที่ตรวจสอบ">
                {formatDateTime(latestVerification.reviewedAt)}
              </Info>
              <Info label="รหัสเหตุการณ์หลัก">
                {latestVerification.relatedReportId || "ไม่ระบุ"}
              </Info>
              <Info label="หมายเหตุ">
                {latestVerification.notes || latestVerification.outcomeDetails}
              </Info>
            </dl>
          ) : (
            <EmptyState>
              ยังไม่มีผลการตรวจสอบ{" "}
              <span className="text-slate-400">
                · สถานะดำเนินงานปัจจุบัน:{" "}
                {LOCAL_REPORT_STATUS_LABELS[report.status]}
              </span>
            </EmptyState>
          )}
        </Section>

        <Section
          number={3}
          title="การประสานงานพื้นที่"
          description={
            coordinations.length
              ? `มีบันทึกการประสานงาน ${coordinations.length} ครั้ง`
              : "ยังไม่มีการบันทึกการประสานงาน"
          }
          action={
            <button
              type="button"
              onClick={() => setIsCoordinationOpen(true)}
              className="rounded-lg bg-[#1765a9] px-3 py-2 text-sm font-medium text-white hover:bg-[#12558f]"
            >
              บันทึกการประสานงาน
            </button>
          }
        >
          {coordinations.length === 0 ? (
            <EmptyState>
              ยังไม่มีรายการประสานงาน สามารถเพิ่มบันทึกได้เมื่อเริ่มประสานหน่วยงาน
            </EmptyState>
          ) : (
            <ol className="space-y-3">
              {coordinations.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-[#263B50]">
                        {item.organization}
                      </h3>
                      <p className="mt-0.5 text-sm text-slate-500">
                        ผู้ประสานงาน: {item.contactName}
                      </p>
                    </div>
                    <time
                      className="text-xs text-slate-500"
                      dateTime={item.coordinatedAt}
                    >
                      {formatDateTime(item.coordinatedAt)}
                    </time>
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Info label="ช่องทาง">
                      {coordinationChannelLabels[item.channel]}
                    </Info>
                    <Info label="รายละเอียด">{item.details}</Info>
                    <Info label="ผลการตอบรับ">{item.response}</Info>
                  </dl>
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section
          number={4}
          title="แผนช่วยเหลือและทรัพยากร"
          description={
            plans.length
              ? `มีแผนที่ผูกกับเหตุการณ์นี้ ${plans.length} แผน`
              : "ไม่จำเป็นต้องสร้างแผนช่วยเหลือสำหรับทุกเหตุการณ์"
          }
          action={
            <button
              type="button"
              onClick={() => setIsPlanOpen(true)}
              className="rounded-lg bg-[#1765a9] px-3 py-2 text-sm font-medium text-white hover:bg-[#12558f]"
            >
              สร้างแผนช่วยเหลือ
            </button>
          }
        >
          {plans.length === 0 ? (
            <EmptyState>
              ยังไม่มีแผนช่วยเหลือ · สามารถติดตามหรือประสานงานโดยไม่สร้างแผนได้
            </EmptyState>
          ) : (
            <ol className="grid gap-3 lg:grid-cols-2">
              {plans.map((plan) => (
                <li
                  key={plan.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-[#263B50]">
                        {plan.name}
                      </h3>
                      <p className="mt-0.5 text-sm text-slate-500">
                        ผู้รับผิดชอบ: {plan.owner}
                      </p>
                    </div>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#1765a9]">
                      {planStatusLabels[plan.status]}
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Info label="เริ่มดำเนินการ">
                      {formatDateTime(plan.startsAt)}
                    </Info>
                    <Info label="งบประมาณ">
                      {plan.budget === null
                        ? "ไม่ระบุ"
                        : `${plan.budget.toLocaleString("th-TH")} บาท`}
                    </Info>
                    <Info label="ทรัพยากรที่ต้องการ">
                      {plan.resourcesNeeded}
                    </Info>
                    <Info label="ทรัพยากรที่ได้รับการจัดสรร">
                      {plan.resourcesAllocated}
                    </Info>
                  </dl>
                  <label className="mt-3 block text-sm font-medium text-slate-700">
                    สถานะแผน
                    <select
                      value={plan.status}
                      onChange={(event) =>
                        updatePlanStatus(
                          report.id,
                          plan.id,
                          event.target.value as AssistancePlanStatus,
                        )
                      }
                      className="ml-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      {Object.entries(planStatusLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="mt-3 text-xs text-slate-500">
                    การจัดการภารกิจจริงยังไม่เชื่อมต่อในเวอร์ชันทดลองนี้
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section
          number={5}
          title="ประวัติการดำเนินงาน"
          description="บันทึกอัตโนมัติเมื่อมีการตรวจสอบ ประสานงาน หรือเปลี่ยนแผน"
        >
          <ol className="relative space-y-0 border-l-2 border-blue-100 pl-5">
            {timeline.map((item) => (
              <li key={item.id} className="relative pb-5 last:pb-0">
                <span className="absolute -left-[1.63rem] top-1 h-3 w-3 rounded-full border-2 border-white bg-[#1765a9] ring-2 ring-blue-100" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#263B50]">
                    {timelineLabels[item.kind]}
                  </span>
                  <time
                    className="text-xs text-slate-500"
                    dateTime={item.occurredAt ?? undefined}
                  >
                    {formatDateTime(item.occurredAt)}
                  </time>
                </div>
                <p className="mt-1 text-sm text-slate-600">{item.details}</p>
                <p className="mt-1 text-xs text-slate-400">
                  ผู้ดำเนินการ: {item.actor ?? "ไม่พบข้อมูลผู้ใช้งาน"}
                </p>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      {isVerificationOpen && (
        <ReportVerificationModal
          report={report}
          history={verificationHistory}
          onCancel={() => setIsVerificationOpen(false)}
          onSave={(draft) => {
            addVerification(draft);
            setIsVerificationOpen(false);
          }}
        />
      )}
      {isCoordinationOpen && (
        <CoordinationModal
          onCancel={() => setIsCoordinationOpen(false)}
          onSave={(draft) => {
            addCoordination(report.id, draft);
            setIsCoordinationOpen(false);
          }}
        />
      )}
      {isPlanOpen && (
        <AssistancePlanModal
          onCancel={() => setIsPlanOpen(false)}
          onSave={(draft) => {
            addPlan(report.id, draft);
            setIsPlanOpen(false);
          }}
        />
      )}
    </main>
  );
}

export default IncidentWorkspace;
