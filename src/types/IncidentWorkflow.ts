import type {
  ReportVerificationDraft,
  ReportVerificationRecord,
} from "./ReportVerification";

export type CoordinationChannel =
  | "phone"
  | "line"
  | "email"
  | "inPerson"
  | "other";

export interface IncidentCoordination {
  id: string;
  incidentId: string;
  organization: string;
  contactName: string;
  coordinatedAt: string;
  channel: CoordinationChannel;
  details: string;
  response: string;
  recordedAt: string;
  recordedBy: string | null;
}

export type IncidentCoordinationDraft = Omit<
  IncidentCoordination,
  "id" | "incidentId" | "recordedAt" | "recordedBy"
>;

export type AssistancePlanStatus =
  | "planned"
  | "inProgress"
  | "completed"
  | "cancelled";

export interface IncidentAssistancePlan {
  id: string;
  incidentId: string;
  name: string;
  owner: string;
  startsAt: string;
  budget: number | null;
  resourcesNeeded: string;
  resourcesAllocated: string;
  status: AssistancePlanStatus;
  recordedAt: string;
  recordedBy: string | null;
}

export type IncidentAssistancePlanDraft = Omit<
  IncidentAssistancePlan,
  "id" | "incidentId" | "recordedAt" | "recordedBy"
>;

export type IncidentTimelineKind =
  | "received"
  | "verification"
  | "coordination"
  | "plan"
  | "operation"
  | "closed";

export interface IncidentTimelineEntry {
  id: string;
  incidentId: string;
  kind: IncidentTimelineKind;
  occurredAt: string | null;
  actor: string | null;
  details: string;
}

export interface IncidentWorkflow {
  verifications: ReportVerificationRecord[];
  coordinations: IncidentCoordination[];
  plans: IncidentAssistancePlan[];
  timeline: IncidentTimelineEntry[];
  closedAt: string | null;
}

export interface IncidentWorkflowContextValue {
  workflows: Readonly<Record<string, IncidentWorkflow>>;
  addVerification: (draft: ReportVerificationDraft) => void;
  addCoordination: (
    incidentId: string,
    draft: IncidentCoordinationDraft,
  ) => void;
  addPlan: (incidentId: string, draft: IncidentAssistancePlanDraft) => void;
  updatePlanStatus: (
    incidentId: string,
    planId: string,
    status: AssistancePlanStatus,
  ) => void;
  closeIncident: (incidentId: string) => void;
}
