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

// After the query is cleared, how far the claim has got, judged only by whether the insurer
// has stated a decision or a payment (their words are shown verbatim, never interpreted).
export type Outcome = "paid" | "decided" | null;

export function outcomeOf(c: { state: CaseState; claim_decision: string | null; payment_status: string | null }): Outcome {
  if (c.state !== "QUERY_CLEARED") return null;
  if (c.payment_status) return "paid";
  if (c.claim_decision) return "decided";
  return null;
}

export const outcomeLabel: Record<Exclude<Outcome, null>, string> = {
  paid: "Complete: insurer reports payment",
  decided: "Insurer has decided",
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
