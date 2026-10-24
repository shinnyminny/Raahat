// Sandbox insurer/TPA portal data model.
// This is a fictional portal used to demonstrate Raahat end to end.

export type Skin = "medilink" | "carewell";
export const SKINS: Skin[] = ["medilink", "carewell"];

export type LayoutVariant = "A" | "B" | "C";

export type ClaimStatus =
  | "QUERY_RAISED"
  | "RESPONSE_RECEIVED"
  | "QUERY_CLEARED"
  | "UNDER_ASSESSMENT"
  | "APPROVED"
  | "PAID"
  | "REJECTED";

export type QueryStatus = "OPEN" | "RESPONDED" | "CLEARED" | "SUPERSEDED";

export interface QueryItem {
  code: string; // e.g. ICP
  label: string; // insurer wording
}

export interface UploadedFile {
  id: string;
  itemCode: string; // which query item it answers, or OTHER
  name: string;
  mime: string;
  size: number;
  stored: boolean; // false when too large to keep in the sandbox store
}

export interface QueryResponse {
  ackNo: string;
  at: string; // ISO
  files: UploadedFile[];
  remarks: string;
}

export interface ClaimQuery {
  id: string; // QRY-1
  raisedAt: string;
  respondBy: string;
  text: string;
  items: QueryItem[];
  status: QueryStatus;
  uploadToken: string;
  responses: QueryResponse[];
  reviewerNote?: string;
}

export interface Claim {
  id: string;
  policyNo: string;
  proposer: string;
  patient: string;
  relation: string;
  hospital: string;
  admittedOn: string;
  dischargedOn: string;
  diagnosis: string;
  claimedAmount: number;
  approvedAmount?: number;
  utr?: string;
  mobile: string;
  status: ClaimStatus;
  queries: ClaimQuery[];
  history: { at: string; text: string }[];
}

export interface PortalState {
  version: number;
  layout: LayoutVariant;
  claims: Claim[];
}

export const STATUS_LABEL: Record<ClaimStatus, string> = {
  QUERY_RAISED: "Pending for documents",
  RESPONSE_RECEIVED: "Documents received – under review",
  QUERY_CLEARED: "Query cleared – under assessment",
  UNDER_ASSESSMENT: "Under assessment",
  APPROVED: "Claim approved",
  PAID: "Claim settled – amount paid",
  REJECTED: "Claim repudiated",
};

export const QUERY_STATUS_LABEL: Record<QueryStatus, string> = {
  OPEN: "Open – documents awaited",
  RESPONDED: "Response received – under review",
  CLEARED: "Cleared",
  SUPERSEDED: "Closed – new query raised",
};
