// Where Raahat keeps cases, documents, the evidence log, TinyFish runs and a small cache.
// Locally this is SQLite (node:sqlite) in the server folder. When hosted (Vercel, or
// RAAHAT_STORE=supabase) it is Supabase: rows in the same locked-down table the sandboxes use,
// under keys starting "raahat:", because a serverless function's disk doesn't last.
import type { CaseState } from "./state.js";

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

export interface EventRow {
  id: number;
  case_id: string;
  type: string;
  from_state: string | null;
  to_state: string | null;
  detail: string | null; // JSON
  created_at: string;
}

export type RunKind =
  | "read_query" | "read_requirements" | "read_patient" | "fetch_hospital" | "submit" | "check_status" | "guidance";

export interface RunRow {
  id: string;
  case_id: string | null;
  kind: RunKind;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  tinyfish_run_id: string | null;
  streaming_url: string | null;
  progress: string; // JSON string[]
  result: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface Store {
  insertCase(row: CaseRow): Promise<void>;
  getCase(id: string): Promise<CaseRow | undefined>;
  listCases(): Promise<CaseRow[]>; // newest first
  updateCase(id: string, fields: Partial<CaseRow>): Promise<void>;
  insertDocument(row: DocumentRow): Promise<void>;
  getDocument(id: string): Promise<DocumentRow | undefined>;
  listDocuments(caseId: string): Promise<DocumentRow[]>; // oldest first
  insertEvent(row: Omit<EventRow, "id">): Promise<void>;
  listEvents(caseId: string): Promise<EventRow[]>; // oldest first
  insertRun(row: RunRow): Promise<void>;
  getRun(id: string): Promise<RunRow | undefined>;
  updateRun(id: string, fields: Partial<RunRow>): Promise<void>;
  latestRun(caseId: string, kind: RunKind): Promise<RunRow | undefined>;
  kvGet(key: string): Promise<string | null>;
  kvSet(key: string, value: string): Promise<void>;
}

export const hosted = Boolean(process.env.VERCEL) || process.env.RAAHAT_STORE === "supabase";

let instance: Promise<Store> | null = null;

// Loaded lazily so the hosted build never opens SQLite and local runs never need Supabase.
export function store(): Promise<Store> {
  instance ??= hosted
    ? import("./store-supabase.js").then((m) => m.createSupabaseStore())
    : import("./store-sqlite.js").then((m) => m.createSqliteStore());
  return instance;
}
