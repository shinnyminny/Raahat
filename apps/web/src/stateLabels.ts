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

// Whose move it is. The status pill's colour encodes this.
export type Turn = "you" | "raahat" | "insurer" | "done";

export const stateTurn: Record<CaseState, Turn> = {
  QUERY_RECEIVED: "you",
  QUERY_UNDERSTOOD: "you",
  DOCS_MATCHED: "you",
  HOSPITAL_REQUEST_NEEDED: "you",
  AWAITING_APPROVAL: "you",
  APPROVED: "you",
  SUBMITTING: "raahat",
  RESPONSE_UPLOADED: "insurer",
  QUERY_CLEARED: "done",
  QUERY_REOPENED: "you",
};

export const turnLabel: Record<Turn, string> = {
  you: "Your turn",
  raahat: "Working",
  insurer: "Insurer's turn",
  done: "Done",
};

// Ordered stages shown in the progress strip.
export const stages: { label: string; states: CaseState[] }[] = [
  { label: "Understand", states: ["QUERY_RECEIVED", "QUERY_UNDERSTOOD"] },
  { label: "Find document", states: ["DOCS_MATCHED", "HOSPITAL_REQUEST_NEEDED", "QUERY_REOPENED"] },
  { label: "Review", states: ["AWAITING_APPROVAL", "APPROVED"] },
  { label: "Respond", states: ["SUBMITTING", "RESPONSE_UPLOADED"] },
  { label: "Insurer outcome", states: ["QUERY_CLEARED"] },
];

// A cleared query has finished every stage, so the whole journey shows as done.
export const stageIndexOf = (s: CaseState) =>
  s === "QUERY_CLEARED" ? stages.length : stages.findIndex((st) => st.states.includes(s));
