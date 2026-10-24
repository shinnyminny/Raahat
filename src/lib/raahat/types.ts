// Types shared by the Raahat app (client and server).

export interface PortalQueryItem {
  code: string;
  label: string;
}

export interface PortalQuery {
  claim_number: string;
  claim_status: string;
  patient_name?: string;
  hospital?: string;
  admission_dates?: string;
  query_id: string;
  raised_on?: string;
  respond_by?: string;
  query_text: string;
  items: PortalQueryItem[];
  upload_link: string;
  track_link: string;
}

export type MatchStatus = "matched" | "partial" | "missing";

export interface Requirement {
  item_code: string;
  item_label: string;
  plain_meaning: string;
  who_issues: string;
  status: MatchStatus;
  matched_files: { file: string; why: string }[];
  gap?: string;
}

export interface HospitalRequest {
  to: string;
  subject: string;
  message: string;
}

export interface Analysis {
  source: "llm" | "demo";
  summary: string;
  summary_hi?: string;
  requirements: Requirement[];
  unused_files: { file: string; note: string }[];
  hospital_request?: HospitalRequest;
  cannot_fix: string[];
  ready_to_submit: boolean;
  references?: { item_code: string; title: string; url: string }[];
}

export type FourState = "uploaded" | "cleared" | "approved" | "paid";

export interface StatusSnapshot {
  claim_status_code: string;
  claim_status_label: string;
  queries: { id: string; status_code: string; ack: string | null }[];
  approved_amount?: string;
  utr?: string;
  fetched_at: string;
  raw_excerpt: string;
}

// Streamed events (NDJSON) from long-running routes
export type RunEvent =
  | { type: "step"; text: string }
  | { type: "live"; url: string }
  | { type: "shot"; label: string; jpeg: string }
  | { type: "result"; data: unknown }
  | { type: "error"; message: string };
