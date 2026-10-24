// Case state machine. "Response uploaded", "query cleared", "claim decision" and
// "payment" are deliberately separate: the last two live in their own fields and are
// only ever set from status text the insurer shows.

export const CaseState = {
  QUERY_RECEIVED: "QUERY_RECEIVED",
  QUERY_UNDERSTOOD: "QUERY_UNDERSTOOD",
  DOCS_MATCHED: "DOCS_MATCHED",
  HOSPITAL_REQUEST_NEEDED: "HOSPITAL_REQUEST_NEEDED",
  AWAITING_APPROVAL: "AWAITING_APPROVAL",
  APPROVED: "APPROVED",
  SUBMITTING: "SUBMITTING",
  RESPONSE_UPLOADED: "RESPONSE_UPLOADED",
  QUERY_CLEARED: "QUERY_CLEARED",
  QUERY_REOPENED: "QUERY_REOPENED",
} as const;

export type CaseState = (typeof CaseState)[keyof typeof CaseState];

const S = CaseState;

const transitions: Record<CaseState, CaseState[]> = {
  QUERY_RECEIVED: [S.QUERY_UNDERSTOOD],
  QUERY_UNDERSTOOD: [S.DOCS_MATCHED, S.HOSPITAL_REQUEST_NEEDED],
  // New documents can be added at any point before approval, so matching can re-run.
  DOCS_MATCHED: [S.DOCS_MATCHED, S.HOSPITAL_REQUEST_NEEDED, S.AWAITING_APPROVAL],
  HOSPITAL_REQUEST_NEEDED: [S.DOCS_MATCHED, S.HOSPITAL_REQUEST_NEEDED],
  AWAITING_APPROVAL: [S.APPROVED, S.DOCS_MATCHED, S.HOSPITAL_REQUEST_NEEDED],
  APPROVED: [S.SUBMITTING, S.DOCS_MATCHED, S.HOSPITAL_REQUEST_NEEDED],
  SUBMITTING: [S.RESPONSE_UPLOADED, S.APPROVED],
  RESPONSE_UPLOADED: [S.QUERY_CLEARED, S.QUERY_REOPENED],
  QUERY_CLEARED: [],
  QUERY_REOPENED: [S.DOCS_MATCHED, S.HOSPITAL_REQUEST_NEEDED],
};

export function canTransition(from: CaseState, to: CaseState): boolean {
  return transitions[from].includes(to);
}

export class TransitionError extends Error {
  constructor(from: CaseState, to: CaseState) {
    super(`Cannot move case from ${from} to ${to}`);
  }
}

export function assertTransition(from: CaseState, to: CaseState): void {
  if (!canTransition(from, to)) throw new TransitionError(from, to);
}

// Words a portal shows where a value doesn't exist yet. Copied verbatim by an agent they would
// look like a decision or a payment, so they count as nothing.
const PLACEHOLDER = /^(not (yet )?(decided|paid|available|applicable)( yet)?|pending|none|nil|n\/?a|-+|—|–|null|undefined)\.?$/i;

export function insurerValue(text: string | null | undefined): string | null {
  const t = text?.trim();
  return t && !PLACEHOLDER.test(t) ? t : null;
}

// A reviewer's remark only means something on a reopened query, and must not just be the
// query itself read back.
export function reviewerRemark(remark: string | null | undefined, queryStatus: string, queryText: string): string | null {
  const r = insurerValue(remark);
  if (!r || stateFromInsurerQueryStatus(queryStatus) !== CaseState.QUERY_REOPENED) return null;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return norm(queryText).includes(norm(r)) ? null : r;
}

// Maps the insurer's query status text to a case state. Only explicit wording counts;
// anything else (e.g. "Responded - Under review") leaves the case where it is.
export function stateFromInsurerQueryStatus(text: string): CaseState | null {
  const t = text.trim().toLowerCase();
  if (t === "resolved" || t === "cleared") return S.QUERY_CLEARED;
  if (t === "reopened") return S.QUERY_REOPENED;
  return null;
}
