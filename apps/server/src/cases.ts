// Data access for cases, documents and the evidence log.
import crypto from "node:crypto";
import { assertTransition, CaseState } from "./state.js";
import { store, type CaseRow, type DocumentRow } from "./store.js";

export type { CaseRow, DocumentRow } from "./store.js";

const now = () => new Date().toISOString();

export async function logEvent(caseId: string, type: string, detail: unknown = null, from?: CaseState, to?: CaseState) {
  await (await store()).insertEvent({
    case_id: caseId, type, from_state: from ?? null, to_state: to ?? null,
    detail: detail == null ? null : JSON.stringify(detail), created_at: now(),
  });
}

// `source` records where the query text came from: pasted by the caregiver, or read from
// the insurer portal by a TinyFish run (with its run id).
export interface NewCase {
  claimId: string;
  queryText: string;
  portalQueryId?: string | null;
  source?: { kind: "pasted" } | { kind: "tinyfish"; runId: string };
  insurerId?: string | null;
  hospitalId?: string | null;
  requirements?: unknown[] | null;
  guidelines?: unknown | null;
  patient?: unknown | null;
}

export async function createCase(n: NewCase): Promise<CaseRow> {
  const id = `case_${crypto.randomUUID().slice(0, 8)}`;
  const t = now();
  const json = (v: unknown) => (v == null ? null : JSON.stringify(v));
  await (await store()).insertCase({
    id, claim_id: n.claimId, query_text: n.queryText, state: CaseState.QUERY_RECEIVED,
    understanding: null, match_result: null, response_text: null, approved_documents: null, approved_at: null, ack_no: null,
    insurer_query_status: null, claim_decision: null, payment_status: null, insurer_checked_at: null, hospital_request: null,
    portal_query_id: n.portalQueryId ?? null, ack_evidence: null, insurer_remark: null, rejected_document_ids: null,
    insurer_id: n.insurerId ?? null, hospital_id: n.hospitalId ?? null,
    requirements: json(n.requirements), guidelines: json(n.guidelines), patient: json(n.patient),
    not_held: null, rejections: null, accepted_document_ids: null, created_at: t, updated_at: t,
  });
  await logEvent(id, "case_created", {
    claimId: n.claimId, portalQueryId: n.portalQueryId ?? null, insurerId: n.insurerId ?? null, hospitalId: n.hospitalId ?? null,
    querySource: n.source ?? { kind: "pasted" }, requirements: n.requirements?.length ?? 0,
  }, undefined, CaseState.QUERY_RECEIVED);
  return (await getCase(id))!;
}

export const getCase = async (id: string) => (await store()).getCase(id);
export const listCases = async () => (await store()).listCases();

// Moves a case to a new state, updating any extra columns, and logs the transition.
export async function transition(id: string, to: CaseState, fields: Partial<CaseRow> = {}, detail: unknown = null): Promise<CaseRow> {
  const c = await getCase(id);
  if (!c) throw new Error(`Case ${id} not found`);
  assertTransition(c.state, to);
  await updateFields(id, { ...fields, state: to });
  await logEvent(id, "state_changed", detail, c.state, to);
  return (await getCase(id))!;
}

export async function updateFields(id: string, fields: Partial<CaseRow>) {
  await (await store()).updateCase(id, { ...fields, updated_at: now() });
}

export async function addDocument(doc: Omit<DocumentRow, "id" | "created_at">): Promise<DocumentRow> {
  const id = `doc_${crypto.randomUUID().slice(0, 8)}`;
  await (await store()).insertDocument({ ...doc, source: doc.source ?? null, id, created_at: now() });
  const c = doc.classification ? JSON.parse(doc.classification) : null;
  await logEvent(doc.case_id, "document_added", {
    id,
    name: doc.original_name,
    sha256: doc.sha256,
    docType: doc.doc_type,
    classifiedBy: c?.model ?? c?.source ?? null,
    from: doc.source ? JSON.parse(doc.source) : null,
  });
  return (await getDocument(id))!;
}

export const getDocument = async (id: string) => (await store()).getDocument(id);
export const listDocuments = async (caseId: string) => (await store()).listDocuments(caseId);
export const listEvents = async (caseId: string) => (await store()).listEvents(caseId);
