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

// Document names as a person would write them.
export const DOC_NAMES: Record<DocType, string> = {
  itemised_bill: "Itemised final bill",
  bill_summary: "Bill summary",
  payment_receipt: "Payment receipt",
  discharge_summary: "Discharge summary",
  investigation_report: "Investigation report",
  pharmacy_bill: "Pharmacy bill or prescription",
  clinical_notes: "Operation or clinical notes",
  cancelled_cheque: "Cancelled cheque",
  other: "Other document",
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

// ---- Many requirements at once: everything the insurer listed for the claim. ----

export interface Requirement {
  id: string;
  type: DocType;
  document: string;   // the insurer's name for it
  text: string;       // the insurer's wording, verbatim
  signed?: boolean;   // the insurer asks for a signed and stamped copy
  hospitalIssued?: boolean;
}

export type RequirementStatus = "accepted" | "ready" | "rejected" | "missing";

export interface RequirementVerdict extends Requirement {
  status: RequirementStatus;
  documentIds: string[];        // what will be sent for it (ready), or what the insurer accepted
  reason: string;
  insurerRemark: string | null; // when the insurer rejected what was sent
  warning: string | null;       // shown, never blocking
  notHeld: boolean;             // the caregiver said they don't have it
}

export interface DocumentVerdict {
  id: string;
  needed: boolean;
  requirementId: string | null;
  reason: string;
}

export interface RequirementsMatch extends MatchResult {
  requirements: RequirementVerdict[];
  documents: DocumentVerdict[];
}

export interface RequirementsContext {
  rejected?: Map<string, string | null>; // document id -> the insurer's remark
  accepted?: Set<string>;                // document ids the insurer accepted
  notHeld?: Set<string>;                 // requirement ids
}

// Documents a hospital issues itself; a copy from anywhere else doesn't count.
const HOSPITAL_ISSUED: DocType[] = ["discharge_summary", "itemised_bill", "bill_summary", "clinical_notes"];

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function check(r: Requirement, d: MatchableDoc): { ok: boolean; reason: string; warning: string | null } {
  const c = d.classification;
  const type = (c?.docType ?? d.doc_type ?? "other") as DocType;
  if (type !== r.type) return { ok: false, reason: `This is ${label[type]}, not ${label[r.type]}.`, warning: null };
  if (c?.source === "gemini") {
    if (c.confidence < MIN_CONFIDENCE) return { ok: false, reason: "Raahat isn't sure what this document is. Please check it yourself.", warning: null };
    if (r.type === "itemised_bill" && c.hasLineItems === false) return { ok: false, reason: "It shows totals only, not individual charges.", warning: null };
    if ((r.hospitalIssued ?? HOSPITAL_ISSUED.includes(r.type)) && c.isHospitalIssued === false) {
      return { ok: false, reason: "It isn't issued by the hospital.", warning: null };
    }
  }
  const warning = r.signed && c?.source === "gemini" && c.hasStampOrSignature === false
    ? "Raahat couldn't see a hospital stamp or signature on it, and the insurer asks for a signed and stamped copy."
    : null;
  return { ok: true, reason: c?.source === "gemini" ? "Shows what the insurer asked for." : `Looks like ${label[type]} (judged by its file name).`, warning };
}

export function matchRequirements(
  requirements: Requirement[],
  docs: (MatchableDoc & { sha256?: string })[],
  ctx: RequirementsContext = {}
): RequirementsMatch {
  const rejected = ctx.rejected ?? new Map<string, string | null>();
  const accepted = ctx.accepted ?? new Set<string>();
  const docVerdicts = new Map<string, DocumentVerdict>();

  const reqVerdicts = requirements.map((r): RequirementVerdict => {
    const base = { ...r, insurerRemark: null, warning: null, notHeld: ctx.notHeld?.has(r.id) ?? false };
    const ofType = docs.filter((d) => ((d.classification?.docType ?? d.doc_type) as DocType) === r.type);

    const acceptedDocs = ofType.filter((d) => accepted.has(d.id));
    if (acceptedDocs.length) {
      for (const d of acceptedDocs) docVerdicts.set(d.id, { id: d.id, needed: true, requirementId: r.id, reason: "The insurer has accepted this." });
      return { ...base, status: "accepted", documentIds: acceptedDocs.map((d) => d.id), reason: "The insurer has accepted it.", notHeld: false };
    }

    const ready: string[] = [];
    const seen = new Set<string>();
    let warning: string | null = null;
    for (const d of ofType) {
      if (rejected.has(d.id)) {
        const remark = rejected.get(d.id);
        docVerdicts.set(d.id, { id: d.id, needed: false, requirementId: r.id, reason: `The insurer rejected this${remark ? `: "${remark}"` : "."}` });
        continue;
      }
      const v = check(r, d);
      if (!v.ok) {
        docVerdicts.set(d.id, { id: d.id, needed: false, requirementId: r.id, reason: v.reason });
        continue;
      }
      if (d.sha256 && seen.has(d.sha256)) {
        docVerdicts.set(d.id, { id: d.id, needed: false, requirementId: r.id, reason: "The same file is already being sent." });
        continue;
      }
      if (d.sha256) seen.add(d.sha256);
      ready.push(d.id);
      warning ??= v.warning;
      docVerdicts.set(d.id, { id: d.id, needed: true, requirementId: r.id, reason: v.reason });
    }
    if (ready.length) return { ...base, status: "ready", documentIds: ready, reason: `${capital(label[r.type])} is ready to send.`, warning, notHeld: false };

    const lastRejected = ofType.filter((d) => rejected.has(d.id)).at(-1);
    if (lastRejected) {
      const remark = rejected.get(lastRejected.id) ?? null;
      return { ...base, status: "rejected", documentIds: [], insurerRemark: remark, reason: "The insurer rejected the copy that was sent. A corrected copy is needed." };
    }
    return { ...base, status: "missing", documentIds: [], reason: `None of your documents is ${label[r.type]}.` };
  });

  // Anything not tied to a requirement isn't needed for this claim.
  for (const d of docs) {
    if (docVerdicts.has(d.id)) continue;
    const type = (d.classification?.docType ?? d.doc_type ?? "other") as DocType;
    docVerdicts.set(d.id, { id: d.id, needed: false, requirementId: null, reason: `The insurer hasn't asked for ${label[type]} for this claim.` });
  }

  const matching = reqVerdicts.flatMap((r) => (r.status === "ready" ? r.documentIds : []));
  const open = reqVerdicts.filter((r) => r.status === "missing" || r.status === "rejected");
  const satisfied = !open.length && matching.length > 0;
  const documents = docs.map((d) => docVerdicts.get(d.id)!);
  return {
    satisfied,
    matchingDocumentIds: matching,
    verdicts: documents.map((v) => ({ id: v.id, satisfies: matching.includes(v.id), reason: v.reason })),
    reason: open.length
      ? `Still needed: ${open.map((r) => r.document).join(", ")}.`
      : matching.length ? "Everything the insurer asked for is ready to send." : "The insurer has accepted everything it asked for.",
    requirements: reqVerdicts,
    documents,
  };
}
