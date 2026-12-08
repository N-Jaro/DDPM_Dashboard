export type ReportVerificationOutcome =
  | "confirmed"
  | "additionalInfo"
  | "duplicate"
  | "invalid";

export type ReportVerificationPriority = "P1" | "P2" | "P3" | "P4";

export interface ReportVerificationRecord {
  id: string;
  reportId: string;
  outcome: ReportVerificationOutcome;
  outcomeDetails: string;
  relatedReportId: string;
  priority: ReportVerificationPriority;
  reviewer: string | null;
  reviewedAt: string;
  notes: string;
}

export type ReportVerificationDraft = Omit<
  ReportVerificationRecord,
  "id" | "reviewer" | "reviewedAt"
>;
