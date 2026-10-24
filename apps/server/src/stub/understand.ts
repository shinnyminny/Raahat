// Keyword rules over the query text and file names. Used when Gemini is unavailable.

export const DOC_TYPES = [
  "itemised_bill",
  "bill_summary",
  "payment_receipt",
  "discharge_summary",
  "investigation_report",
  "pharmacy_bill",
  "clinical_notes",
  "cancelled_cheque",
  "other",
] as const;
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
  const simple: [RegExp, DocType, string, boolean][] = [
    [/discharge summary/, "discharge_summary", "The insurer needs the discharge summary issued by the hospital.", true],
    [/cancelled cheque|passbook|ifsc/, "cancelled_cheque", "To pay the claim into your bank account, the insurer needs a cancelled cheque showing the account details.", false],
    [/pharmacy|prescription|medicines bought/, "pharmacy_bill", "The insurer needs the bills for medicines bought outside the hospital, with the doctor's prescription.", false],
    [/operation (theatre )?notes|ot notes|surgeon/, "clinical_notes", "The insurer needs the surgeon's operation notes from the hospital.", true],
    [/investigation|report|platelet|imaging|x-?ray|mri|scan/, "investigation_report", "The insurer needs the test or scan reports done during the treatment.", true],
  ];
  for (const [pattern, type, plain, hospital] of simple) {
    if (pattern.test(q)) {
      return { plainLanguage: plain, requiredDocType: type, notSatisfiedBy: [], mustBeHospitalIssued: hospital, source: "stub" };
    }
  }
  return { plainLanguage: queryText, requiredDocType: "other", notSatisfiedBy: [], source: "stub" };
}

export function classifyByName(fileName: string): DocType {
  const n = fileName.toLowerCase();
  if (/itemi[sz]ed|break-?up/.test(n)) return "itemised_bill";
  if (/summary/.test(n) && /bill/.test(n)) return "bill_summary";
  if (/receipt/.test(n)) return "payment_receipt";
  if (/pharmacy|chemist|prescription/.test(n)) return "pharmacy_bill";
  if (/discharge/.test(n)) return "discharge_summary";
  if (/lab|report|mri|x-?ray|scan|usg|ct_/.test(n)) return "investigation_report";
  if (/ot_notes|operation|clinical|case_sheet/.test(n)) return "clinical_notes";
  if (/cheque|passbook/.test(n)) return "cancelled_cheque";
  return "other";
}
