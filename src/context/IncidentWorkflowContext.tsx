import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { IncidentWorkflowContext } from "./incidentWorkflow";
import type {
  ReportVerificationDraft,
  ReportVerificationOutcome,
  ReportVerificationRecord,
} from "../types/ReportVerification";
import type {
  AssistancePlanStatus,
  IncidentAssistancePlan,
  IncidentAssistancePlanDraft,
  IncidentCoordination,
  IncidentCoordinationDraft,
  IncidentTimelineEntry,
  IncidentWorkflow,
} from "../types/IncidentWorkflow";

const planStatusLabels: Record<AssistancePlanStatus, string> = {
  planned: "วางแผนแล้ว",
  inProgress: "กำลังดำเนินการ",
  completed: "เสร็จสิ้น",
  cancelled: "ยกเลิกแผน",
};

const verificationLabels: Record<ReportVerificationOutcome, string> = {
  confirmed: "ยืนยันข้อมูลถูกต้อง",
  additionalInfo: "ต้องการข้อมูลเพิ่มเติม",
  duplicate: "พบว่าเป็นรายงานซ้ำ",
  invalid: "ไม่พบเหตุการณ์/ข้อมูลไม่ถูกต้อง",
};

function createEmptyWorkflow(): IncidentWorkflow {
  return {
    verifications: [],
    coordinations: [],
    plans: [],
    timeline: [],
    closedAt: null,
  };
}

function appendWorkflow(
  workflows: Readonly<Record<string, IncidentWorkflow>>,
  incidentId: string,
  update: (workflow: IncidentWorkflow) => IncidentWorkflow,
): Record<string, IncidentWorkflow> {
  const current = workflows[incidentId] ?? createEmptyWorkflow();
  return {
    ...workflows,
    [incidentId]: update(current),
  };
}

export function IncidentWorkflowProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [workflows, setWorkflows] = useState<
    Record<string, IncidentWorkflow>
  >({});
  const idSequence = useRef(0);

  const createId = useCallback((prefix: string) => {
    idSequence.current += 1;
    return `${prefix}-${idSequence.current}`;
  }, []);

  const addVerification = useCallback(
    (draft: ReportVerificationDraft) => {
      const now = new Date().toISOString();
      const record: ReportVerificationRecord = {
        ...draft,
        id: createId("verification"),
        reviewer: null,
        reviewedAt: now,
      };
      const timelineEntry: IncidentTimelineEntry = {
        id: createId("timeline"),
        incidentId: draft.reportId,
        kind: "verification",
        occurredAt: now,
        actor: null,
        details: `บันทึกผลตรวจสอบ: ${verificationLabels[draft.outcome]} · Priority ${draft.priority}`,
      };

      setWorkflows((current) =>
        appendWorkflow(current, draft.reportId, (workflow) => ({
          ...workflow,
          verifications: [record, ...workflow.verifications],
          timeline: [timelineEntry, ...workflow.timeline],
        })),
      );
    },
    [createId],
  );

  const addCoordination = useCallback(
    (incidentId: string, draft: IncidentCoordinationDraft) => {
      const now = new Date().toISOString();
      const record: IncidentCoordination = {
        ...draft,
        id: createId("coordination"),
        incidentId,
        recordedAt: now,
        recordedBy: null,
      };
      const timelineEntry: IncidentTimelineEntry = {
        id: createId("timeline"),
        incidentId,
        kind: "coordination",
        occurredAt: now,
        actor: null,
        details: `ประสานงานกับ${draft.organization}: ${draft.details} · ผลตอบรับ: ${draft.response}`,
      };

      setWorkflows((current) =>
        appendWorkflow(current, incidentId, (workflow) => ({
          ...workflow,
          coordinations: [record, ...workflow.coordinations],
          timeline: [timelineEntry, ...workflow.timeline],
        })),
      );
    },
    [createId],
  );

  const addPlan = useCallback(
    (incidentId: string, draft: IncidentAssistancePlanDraft) => {
      const now = new Date().toISOString();
      const record: IncidentAssistancePlan = {
        ...draft,
        id: createId("plan"),
        incidentId,
        recordedAt: now,
        recordedBy: null,
      };
      const timelineEntry: IncidentTimelineEntry = {
        id: createId("timeline"),
        incidentId,
        kind: "plan",
        occurredAt: now,
        actor: null,
        details: `สร้างแผนช่วยเหลือ: ${draft.name}`,
      };
      const startEntry: IncidentTimelineEntry | null =
        draft.status === "inProgress"
          ? {
              id: createId("timeline"),
              incidentId,
              kind: "operation",
              occurredAt: now,
              actor: null,
              details: `เริ่มปฏิบัติการตามแผน: ${draft.name}`,
            }
          : null;

      setWorkflows((current) =>
        appendWorkflow(current, incidentId, (workflow) => ({
          ...workflow,
          plans: [record, ...workflow.plans],
          timeline: [
            timelineEntry,
            ...(startEntry ? [startEntry] : []),
            ...workflow.timeline,
          ],
        })),
      );
    },
    [createId],
  );

  const updatePlanStatus = useCallback(
    (incidentId: string, planId: string, status: AssistancePlanStatus) => {
      const now = new Date().toISOString();
      const timelineId = createId("timeline");

      setWorkflows((current) => {
        const workflow = current[incidentId];
        const plan = workflow?.plans.find((item) => item.id === planId);
        if (!workflow || !plan || plan.status === status) return current;

        const kind = status === "inProgress" ? "operation" : "plan";
        const timelineEntry: IncidentTimelineEntry = {
          id: timelineId,
          incidentId,
          kind,
          occurredAt: now,
          actor: null,
          details: `เปลี่ยนสถานะแผน "${plan.name}" เป็น ${planStatusLabels[status]}`,
        };

        return {
          ...current,
          [incidentId]: {
            ...workflow,
            plans: workflow.plans.map((item) =>
              item.id === planId ? { ...item, status } : item,
            ),
            timeline: [timelineEntry, ...workflow.timeline],
          },
        };
      });
    },
    [createId],
  );

  const closeIncident = useCallback(
    (incidentId: string) => {
      const now = new Date().toISOString();
      const timelineEntry: IncidentTimelineEntry = {
        id: createId("timeline"),
        incidentId,
        kind: "closed",
        occurredAt: now,
        actor: null,
        details: "เจ้าหน้าที่ยืนยันปิดเหตุการณ์",
      };

      setWorkflows((current) => {
        const workflow = current[incidentId] ?? createEmptyWorkflow();
        if (workflow.closedAt) return current;
        return {
          ...current,
          [incidentId]: {
            ...workflow,
            closedAt: now,
            timeline: [timelineEntry, ...workflow.timeline],
          },
        };
      });
    },
    [createId],
  );

  const value = useMemo(
    () => ({
      workflows,
      addVerification,
      addCoordination,
      addPlan,
      updatePlanStatus,
      closeIncident,
    }),
    [
      workflows,
      addVerification,
      addCoordination,
      addPlan,
      updatePlanStatus,
      closeIncident,
    ],
  );

  return (
    <IncidentWorkflowContext.Provider value={value}>
      {children}
    </IncidentWorkflowContext.Provider>
  );
}
