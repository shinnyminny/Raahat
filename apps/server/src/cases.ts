// Data access for cases, documents and the evidence log.
import crypto from "node:crypto";
import { db } from "./db.js";
import { assertTransition, CaseState } from "./state.js";

export interface CaseRow {
  id: string;
  claim_id: string;
  query_text: string;
  state: CaseState;
  understanding: string | null;
  match_result: string | null;
  response_text: string | null;
  approved_documents: string | null;
  approved_at: string | null;
  ack_no: string | null;
  insurer_query_status: string | null;
  claim_decision: string | null;
  payment_status: string | null;
  insurer_checked_at: string | null;
  hospital_request: string | null; // JSON HospitalRequest
  portal_query_id: string | null;
  ack_evidence: string | null;     // JSON SubmitResult
  insurer_remark: string | null;
  rejected_document_ids: string | null; // JSON string[]
  insurer_id: string | null;
  hospital_id: string | null;
  requirements: string | null;     // JSON Requirement[]
  guidelines: string | null;       // JSON { items, readAt, runId }
  patient: string | null;          // JSON CasePatient
  not_held: string | null;         // JSON string[]
  rejections: string | null;       // JSON { [documentId]: remark }
  accepted_document_ids: string | null; // JSON string[]
  created_at: string;
  updated_at: string;
}

export interface DocumentRow {
  id: string;
  case_id: string;
  original_name: string;
  stored_as: string;
  mime_type: string;
  size: number;
  sha256: string;
  doc_type: string | null;
  classification: string | null; // JSON Classification
  source?: string | null;         // JSON DocumentSource
  created_at: string;
}

const now = () => new Date().toISOString();

export function logEvent(caseId: string, type: string, detail: unknown = null, from?: CaseState, to?: CaseState) {
  db.prepare(
    "INSERT INTO events (case_id, type, from_state, to_state, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(caseId, type, from ?? null, to ?? null, detail == null ? null : JSON.stringify(detail), now());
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

export function createCase(n: NewCase): CaseRow {
  const id = `case_${crypto.randomUUID().slice(0, 8)}`;
  const t = now();
  const json = (v: unknown) => (v == null ? null : JSON.stringify(v));
  db.prepare(
    `INSERT INTO cases (id, claim_id, query_text, state, portal_query_id, insurer_id, hospital_id, requirements, guidelines, patient, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, n.claimId, n.queryText, CaseState.QUERY_RECEIVED, n.portalQueryId ?? null, n.insurerId ?? null, n.hospitalId ?? null,
    json(n.requirements), json(n.guidelines), json(n.patient), t, t);
  logEvent(id, "case_created", {
    claimId: n.claimId, portalQueryId: n.portalQueryId ?? null, insurerId: n.insurerId ?? null, hospitalId: n.hospitalId ?? null,
    querySource: n.source ?? { kind: "pasted" }, requirements: n.requirements?.length ?? 0,
  }, undefined, CaseState.QUERY_RECEIVED);
  return getCase(id)!;
}

export function getCase(id: string): CaseRow | undefined {
  return db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as CaseRow | undefined;
}

export function listCases(): CaseRow[] {
  return db.prepare("SELECT * FROM cases ORDER BY created_at DESC").all() as unknown as CaseRow[];
}

// Moves a case to a new state, updating any extra columns, and logs the transition.
export function transition(id: string, to: CaseState, fields: Partial<CaseRow> = {}, detail: unknown = null): CaseRow {
  const c = getCase(id);
  if (!c) throw new Error(`Case ${id} not found`);
  assertTransition(c.state, to);
  updateFields(id, { ...fields, state: to });
  logEvent(id, "state_changed", detail, c.state, to);
  return getCase(id)!;
}

export function updateFields(id: string, fields: Partial<CaseRow>) {
  const entries = Object.entries({ ...fields, updated_at: now() });
  db.prepare(`UPDATE cases SET ${entries.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).run(
    ...(entries.map(([, v]) => v ?? null) as (string | number | null)[]),
    id
  );
}

export function addDocument(doc: Omit<DocumentRow, "id" | "created_at">): DocumentRow {
  const id = `doc_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO documents (id, case_id, original_name, stored_as, mime_type, size, sha256, doc_type, classification, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, doc.case_id, doc.original_name, doc.stored_as, doc.mime_type, doc.size, doc.sha256, doc.doc_type, doc.classification, doc.source ?? null, now());
  const c = doc.classification ? JSON.parse(doc.classification) : null;
  logEvent(doc.case_id, "document_added", {
    id,
    name: doc.original_name,
    sha256: doc.sha256,
    docType: doc.doc_type,
    classifiedBy: c?.model ?? c?.source ?? null,
    from: doc.source ? JSON.parse(doc.source) : null,
  });
  return getDocument(id)!;
}

export function getDocument(id: string): DocumentRow | undefined {
  return db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined;
}

export function listDocuments(caseId: string): DocumentRow[] {
  return db.prepare("SELECT * FROM documents WHERE case_id = ? ORDER BY created_at").all(caseId) as unknown as DocumentRow[];
}

export function listEvents(caseId: string) {
  return db.prepare("SELECT * FROM events WHERE case_id = ? ORDER BY id").all(caseId);
}
