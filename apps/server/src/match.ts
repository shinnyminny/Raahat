// Deterministic rules deciding whether a document answers the insurer's query.
// Gemini describes the documents; it never makes this decision on its own.
import type { Classification } from "./ai/classifyDocument.js";
import type { DocType, Understanding } from "./stub/understand.js";

export interface MatchableDoc {
  id: string;
  original_name: string;
  doc_type: string | null;
  classification: Classification | null;
}

export interface DocVerdict {
  id: string;
  satisfies: boolean;
  reason: string;
}

export interface MatchResult {
  satisfied: boolean;
  matchingDocumentIds: string[];
  verdicts: DocVerdict[];
  reason: string;
}

const MIN_CONFIDENCE = 0.6;

const label: Record<DocType, string> = {
  itemised_bill: "an itemised bill",
  bill_summary: "a bill summary",
  payment_receipt: "a payment receipt",
  discharge_summary: "a discharge summary",
  investigation_report: "an investigation report",
  pharmacy_bill: "a pharmacy bill or prescription",
  clinical_notes: "operation or clinical notes",
  cancelled_cheque: "a cancelled cheque",
  other: "another kind of document",
};

export interface MatchContext {
  // Documents already sent for this query before the insurer reopened it.
  rejectedIds?: Set<string>;
  insurerRemark?: string | null;
}

function judge(u: Understanding, d: MatchableDoc, ctx: MatchContext): DocVerdict {
  const c = d.classification;
  const type = (c?.docType ?? d.doc_type ?? "other") as DocType;
  const no = (reason: string) => ({ id: d.id, satisfies: false, reason });

  if (ctx.rejectedIds?.has(d.id)) {
    return no(`You already sent this and the insurer reopened the query${ctx.insurerRemark ? `: "${ctx.insurerRemark}"` : "."}`);
  }
  if (type !== u.requiredDocType) return no(`This is ${label[type]}, not ${label[u.requiredDocType]}.`);
  // Without Gemini the rules can only go by type; explicit facts are checked when known.
  if (c?.source === "gemini") {
    if (c.confidence < MIN_CONFIDENCE) return no("Raahat isn't sure what this document is. Please check it yourself.");
    if (u.requiredDocType === "itemised_bill" && c.hasLineItems === false) return no("It shows totals only, not individual charges.");
    if (u.mustBeHospitalIssued && c.isHospitalIssued === false) return no("It isn't issued by the hospital.");
  }
  return { id: d.id, satisfies: true, reason: `This is ${label[type]}${c?.source === "gemini" ? " and shows what the insurer asked for" : ""}.` };
}

export function matchDocuments(u: Understanding, docs: MatchableDoc[], ctx: MatchContext = {}): MatchResult {
  const verdicts = docs.map((d) => judge(u, d, ctx));
  const matching = verdicts.filter((v) => v.satisfies).map((v) => v.id);
  return {
    satisfied: matching.length > 0,
    matchingDocumentIds: matching,
    verdicts,
    reason: matching.length
      ? `Found ${label[u.requiredDocType]}.`
      : `None of your documents is ${label[u.requiredDocType]}. It has to come from the hospital.`,
  };
}
