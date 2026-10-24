import type { CaseState } from "./api";

export const stateLabel: Record<CaseState, string> = {
  QUERY_RECEIVED: "Query received",
  QUERY_UNDERSTOOD: "Query explained",
  DOCS_MATCHED: "Document found",
  HOSPITAL_REQUEST_NEEDED: "Hospital document needed",
  AWAITING_APPROVAL: "Waiting for your approval",
  APPROVED: "Approved, ready to submit",
  SUBMITTING: "Submitting",
  RESPONSE_UPLOADED: "Response uploaded",
  QUERY_CLEARED: "Query cleared by insurer",
  QUERY_REOPENED: "Query reopened by insurer",
};

// Ordered stages shown in the progress strip.
export const stages: { label: string; states: CaseState[] }[] = [
  { label: "Understand", states: ["QUERY_RECEIVED", "QUERY_UNDERSTOOD"] },
  { label: "Find document", states: ["DOCS_MATCHED", "HOSPITAL_REQUEST_NEEDED", "QUERY_REOPENED"] },
  { label: "Review", states: ["AWAITING_APPROVAL", "APPROVED"] },
  { label: "Respond", states: ["SUBMITTING", "RESPONSE_UPLOADED"] },
  { label: "Insurer outcome", states: ["QUERY_CLEARED"] },
];
