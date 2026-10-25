// Thin client for the Raahat server. Vite proxies /api to the server in development.

export type CaseState =
  | "QUERY_RECEIVED" | "QUERY_UNDERSTOOD" | "DOCS_MATCHED" | "HOSPITAL_REQUEST_NEEDED"
  | "AWAITING_APPROVAL" | "APPROVED" | "SUBMITTING" | "RESPONSE_UPLOADED"
  | "QUERY_CLEARED" | "QUERY_REOPENED";

export interface Understanding {
  plainLanguage: string;
  requiredDocType: string;
  notSatisfiedBy: string[];
  mustContain?: string[];
  mustBeHospitalIssued?: boolean;
  nextStep?: string;
  source: "stub" | "gemini";
}

export type RequirementStatus = "accepted" | "ready" | "rejected" | "missing";

export interface RequirementVerdict {
  id: string;
  type: string;
  document: string;
  text: string;
  signed?: boolean;
  status: RequirementStatus;
  documentIds: string[];
  reason: string;
  insurerRemark: string | null;
  warning: string | null;
  notHeld: boolean;
}

export interface DocumentVerdict {
  id: string;
  needed: boolean;
  requirementId: string | null;
  reason: string;
}

export interface MatchResult {
  satisfied: boolean;
  matchingDocumentIds: string[];
  verdicts?: { id: string; satisfies: boolean; reason: string }[];
  reason: string;
  requirements?: RequirementVerdict[];
  documents?: DocumentVerdict[];
}

export interface CatalogEntry {
  id: string;
  name: string;
  city?: string;
  portalName?: string;
  live: boolean;
  portalUrl: string | null;
}

export interface Requirement {
  id: string;
  type: string;
  document: string;
  text: string;
  signed?: boolean;
}

export interface HospitalPatient {
  found: boolean;
  name: string | null;
  uhid: string | null;
  ageSex: string | null;
  dateOfBirth: string | null;
  bloodGroup: string | null;
  mobile: string | null;
  address: string | null;
  policyNo: string | null;
  admission: {
    ipNumber: string;
    admitted: string | null;
    discharged: string | null;
    ward: string | null;
    consultant: string | null;
    diagnosis: string | null;
    procedure: string | null;
    finalBillNo: string | null;
  } | null;
  documents: { title: string; type: string; issued: string | null; status: string | null }[];
}

export interface CasePatient {
  fromInsurer?: { name: string; hospital: string; admittedOn: string | null; dischargedOn: string | null };
  hospital: HospitalPatient | null;
  notFound?: boolean;
  readAt?: string;
}

export interface PortalRequirements {
  claimNumber: string;
  claimStatus: string;
  patientName: string;
  hospitalName: string;
  admittedOn: string | null;
  dischargedOn: string | null;
  queryId: string;
  queryStatus: string;
  queryText: string;
  requirements: { document: string; details: string; status: string | null }[];
  guidelines: string[];
}

export interface Classification {
  docType: string;
  summary: string;
  isHospitalIssued: boolean | null;
  hasLineItems: boolean | null;
  patientName: string | null;
  hospitalName: string | null;
  billNumber: string | null;
  totalAmount: number | null;
  confidence: number;
  source: "gemini" | "stub";
}

export interface HospitalRequest {
  subject: string;
  body: string;
  source: "gemini" | "template";
}

export interface ApprovedDoc {
  id: string;
  name: string;
  sha256: string;
}

export interface Case {
  id: string;
  claim_id: string;
  query_text: string;
  state: CaseState;
  understanding: Understanding | null;
  match_result: MatchResult | null;
  response_text: string | null;
  approved_documents: ApprovedDoc[] | null;
  approved_at: string | null;
  ack_no: string | null;
  insurer_query_status: string | null;
  claim_decision: string | null;
  payment_status: string | null;
  insurer_checked_at: string | null;
  hospital_request: HospitalRequest | null;
  updated_at: string;
  portal_query_id: string | null;
  insurer_remark: string | null;
  ack_evidence: { ackNo: string; screenshot: string | null; submittedAt: string; filesListed: string[] } | null;
  created_at: string;
  requirements: Requirement[] | null;
  guidelines: { items: string[]; readAt: string; runId: string } | null;
  patient: CasePatient | null;
  not_held: string[];
  rejections: Record<string, string | null>;
  accepted_document_ids: string[];
  insurer: CatalogEntry | null;
  hospital: CatalogEntry | null;
}

export interface Doc {
  id: string;
  original_name: string;
  mime_type: string;
  size: number;
  sha256: string;
  doc_type: string | null;
  classification: Classification | null;
  source: { kind: "hospital"; hospital: string; portal?: string; title: string; certified: boolean; requestNo: string | null; fetchedAt: string } | null;
  created_at: string;
}

export interface Event {
  id: number;
  type: string;
  from_state: string | null;
  to_state: string | null;
  detail: string | null;
  created_at: string;
}

export interface Run<R = unknown> {
  id: string;
  kind: "read_query" | "read_requirements" | "read_patient" | "fetch_hospital" | "submit" | "check_status" | "guidance";
  status: "RUNNING" | "COMPLETED" | "FAILED";
  streaming_url: string | null;
  progress: string[];
  result: R | null;
  error: string | null;
  created_at: string;
}

export interface PortalQuery {
  claimNumber: string;
  claimStatus: string;
  queryId: string;
  queryStatus: string;
  raisedOn: string | null;
  dueBy: string | null;
  queryText: string;
}

export interface InsurerGuidance {
  insurer: string;
  sourceUrl: string;
  pageTitle: string;
  documents: string[];
  fetchedAt: string;
}

export interface CaseDetail {
  case: Case;
  documents: Doc[];
  events: Event[];
  runs: { submit: Run | null; check_status: Run | null; read_patient: Run | null; fetch_hospital: Run | null };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body as T;
}

const post = <T>(path: string, data: unknown = {}) =>
  call<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

export const api = {
  listCases: () => call<Case[]>("/cases"),
  getCase: (id: string) => call<CaseDetail>(`/cases/${id}`),
  catalog: () => call<{ insurers: CatalogEntry[]; hospitals: CatalogEntry[] }>("/catalog"),
  createCase: (c: { claimId: string; queryText?: string; portalQueryId?: string; fetchRunId?: string; insurerId?: string; hospitalId?: string }) =>
    post<Case>("/cases", c),
  fetchQuery: (claimId: string) => post<{ runId: string }>("/portal/fetch-query", { claimId }),
  readRequirements: (claimId: string, insurerId: string) => post<{ runId: string }>("/portal/read-requirements", { claimId, insurerId }),
  readPatient: (id: string) => post<{ runId: string }>(`/cases/${id}/read-patient`),
  setNotHeld: (id: string, reqId: string, notHeld: boolean) => post<Case>(`/cases/${id}/requirements/${reqId}/not-held`, { notHeld }),
  fetchHospital: (id: string) => post<{ runId: string }>(`/cases/${id}/fetch-hospital`),
  getRun: <R,>(runId: string) => call<Run<R>>(`/runs/${runId}`),
  submitWithTinyFish: (id: string) => post<{ runId: string }>(`/cases/${id}/submit`, {}),
  checkStatus: (id: string) => post<{ runId: string }>(`/cases/${id}/check-status`),
  guidance: () => call<{ guidance: InsurerGuidance | null; run: Run | null }>("/guidance"),
  refreshGuidance: () => post<{ runId: string }>("/guidance/refresh"),
  evidenceUrl: (file: string) => `/api/evidence/${encodeURIComponent(file)}`,
  uploadDocuments: (id: string, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append("documents", f));
    return call<Doc[]>(`/cases/${id}/documents`, { method: "POST", body: form });
  },
  understand: (id: string) => post<Case>(`/cases/${id}/understand`),
  match: (id: string) => post<Case>(`/cases/${id}/match`),
  hospitalRequest: (id: string) => post<Case>(`/cases/${id}/hospital-request`),
  draftResponse: (id: string) => post<{ text: string; source: string }>(`/cases/${id}/draft-response`),
  prepare: (id: string, responseText: string) => post<Case>(`/cases/${id}/prepare`, { responseText }),
  approve: (id: string) => post<Case>(`/cases/${id}/approve`, { confirm: true }),
  submit: (id: string, ackNo: string) => post<Case>(`/cases/${id}/submit`, { ackNo }),
  insurerStatus: (id: string, s: { queryStatus: string; claimDecision?: string; paymentStatus?: string }) =>
    post<Case>(`/cases/${id}/insurer-status`, s),
  fileUrl: (caseId: string, docId: string) => `/api/cases/${caseId}/documents/${docId}/file`,
};

export const docTypeLabel: Record<string, string> = {
  itemised_bill: "Itemised hospital bill",
  bill_summary: "Bill summary",
  payment_receipt: "Payment receipt",
  discharge_summary: "Discharge summary",
  investigation_report: "Investigation report",
  pharmacy_bill: "Pharmacy bill / prescription",
  clinical_notes: "Operation / clinical notes",
  cancelled_cheque: "Cancelled cheque",
  other: "Other document",
};
