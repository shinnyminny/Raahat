// Keyword rules over the query text and file names. Used when Gemini is unavailable,
// and for document classification until step 8.

export const DOC_TYPES = ["itemised_bill", "bill_summary", "payment_receipt", "discharge_summary", "other"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export interface Understanding {
  plainLanguage: string;
  requiredDocType: DocType;
  notSatisfiedBy: DocType[];
  mustContain?: string[];
  mustBeHospitalIssued?: boolean;
  nextStep?: string;
  source: "stub" | "gemini";
  model?: string;
  fallbackReason?: string;
}

export function understandQuery(queryText: string): Understanding {
  const q = queryText.toLowerCase();
  if (/itemi[sz]ed|break-?up|line items/.test(q)) {
    return {
      plainLanguage: "The insurer needs a breakdown of the hospital charges: an itemised final bill from the hospital.",
      requiredDocType: "itemised_bill",
      notSatisfiedBy: ["bill_summary", "payment_receipt"],
      source: "stub",
    };
  }
  if (/discharge summary/.test(q)) {
    return {
      plainLanguage: "The insurer needs the discharge summary issued by the hospital.",
      requiredDocType: "discharge_summary",
      notSatisfiedBy: [],
      source: "stub",
    };
  }
  return { plainLanguage: queryText, requiredDocType: "other", notSatisfiedBy: [], source: "stub" };
}

export function classifyByName(fileName: string): DocType {
  const n = fileName.toLowerCase();
  if (/itemi[sz]ed|break-?up/.test(n)) return "itemised_bill";
  if (/summary/.test(n) && /bill/.test(n)) return "bill_summary";
  if (/receipt/.test(n)) return "payment_receipt";
  if (/discharge/.test(n)) return "discharge_summary";
  return "other";
}

export interface MatchResult {
  satisfied: boolean;
  matchingDocumentIds: string[];
  reason: string;
}

export function matchDocuments(u: Understanding, docs: { id: string; doc_type: string | null }[]): MatchResult {
  const matching = docs.filter((d) => d.doc_type === u.requiredDocType).map((d) => d.id);
  if (matching.length) {
    return { satisfied: true, matchingDocumentIds: matching, reason: `Found ${u.requiredDocType}.` };
  }
  return {
    satisfied: false,
    matchingDocumentIds: [],
    reason: `No ${u.requiredDocType} among the uploaded documents. This needs to come from the hospital.`,
  };
}
