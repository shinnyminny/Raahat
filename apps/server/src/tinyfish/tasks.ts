// What we ask TinyFish to do on the insurer's website. Agent tasks return JSON matching
// an output schema; the response submission is scripted with Playwright (see submit.ts).
import { understandQuery, type DocType } from "../stub/understand.js";
import { hospitalConfig, portalConfig } from "./portal.js";

// TinyFish output schemas are a JSON Schema subset without "description", so field
// meanings go in the goal text instead.
const loginRequired = { type: "boolean" };
const loginNote =
  " Never click \"Log out\". Never type, guess or try any username, policy number or password. If you see a login page instead of the logged-in portal, " +
  'immediately set "loginRequired" to true and stop.';

export interface PortalQuery {
  loginRequired?: boolean;
  claimNumber: string;
  claimStatus: string;
  queryId: string;
  queryStatus: string;
  raisedOn: string | null;
  dueBy: string | null;
  queryText: string;
}

export function readQueryTask(claimId: string) {
  return {
    url: `${portalConfig().url}/claims/${encodeURIComponent(claimId)}?tab=queries`,
    goal:
      `You are on the "Queries" tab of claim ${claimId}'s page in a health insurer's customer portal, already logged in. ` +
      `Find the query whose status is "Open" or "Reopened" (if none, the most recent query). ` +
      `Return the claim number, the claim status, the query ID, the query status, the raised and due dates, and the full query text exactly as written, word for word. ` +
      `Do not click "Respond" and do not submit or change anything.` + loginNote,
    output_schema: {
      type: "object",
      properties: {
        loginRequired,
        claimNumber: { type: "string" },
        claimStatus: { type: "string" },
        queryId: { type: "string" },
        queryStatus: { type: "string" },
        raisedOn: { type: "string", nullable: true },
        dueBy: { type: "string", nullable: true },
        queryText: { type: "string" },
      },
      required: ["claimNumber", "claimStatus", "queryId", "queryStatus", "queryText"],
    },
  };
}

export interface PortalStatus {
  loginRequired?: boolean;
  claimStatus: string;
  queryStatus: string;
  reviewerRemark: string | null;
  claimDecision: string | null;
  paymentStatus: string | null;
  // Files of the latest response the insurer rejected, with its remark word for word.
  rejectedDocuments?: { fileName: string; remark: string }[];
}

export function checkStatusTask(claimId: string, queryId: string) {
  return {
    url: `${portalConfig().url}/claims/${encodeURIComponent(claimId)}`,
    goal:
      `You are on claim ${claimId}'s page in a health insurer's customer portal, already logged in. ` +
      `Copy the exact words shown on the page. On the "Overview" tab: the claim status, the "Claim decision" and the "Payment" values ` +
      `(use null when they say "Not decided yet" or "Not paid yet"). Then open the "Queries" tab: the status of query ${queryId}, ` +
      `and the reviewer's remark on that query if one is shown (otherwise null). ` +
      `Under that query, the latest response lists each file with a decision: return every file whose decision is "Rejected" as rejectedDocuments, with the file name and the reviewer's remark for that file exactly as written (an empty list if none). ` +
      `Do not infer anything that is not written on the page. Do not click "Respond" and do not change anything.` + loginNote,
    output_schema: {
      type: "object",
      properties: {
        loginRequired,
        claimStatus: { type: "string" },
        queryStatus: { type: "string" },
        reviewerRemark: { type: "string", nullable: true },
        claimDecision: { type: "string", nullable: true },
        paymentStatus: { type: "string", nullable: true },
        rejectedDocuments: {
          type: "array",
          items: { type: "object", properties: { fileName: { type: "string" }, remark: { type: "string" } }, required: ["fileName", "remark"] },
        },
      },
      required: ["claimStatus", "queryStatus", "reviewerRemark", "claimDecision", "paymentStatus", "rejectedDocuments"],
    },
  };
}

export interface InsurerGuidance {
  loginRequired?: boolean;
  insurer: string;
  sourceUrl: string;
  pageTitle: string;
  documents: string[];
  fetchedAt?: string;
}

export function guidanceTask() {
  return {
    url: "https://www.nivabupa.com/",
    goal:
      "Find Niva Bupa's official web page that lists the documents required for a reimbursement (non-cashless) health insurance claim. " +
      "Return that page's URL and title, and the list of required documents as written on the page (at most 15 items). " +
      "Do not log in, fill in any form, or start a claim.",
    output_schema: {
      type: "object",
      properties: {
        sourceUrl: { type: "string" },
        pageTitle: { type: "string" },
        documents: { type: "array", items: { type: "string" } },
      },
      required: ["sourceUrl", "pageTitle", "documents"],
    },
  };
}

// What the insurer requires for a claim, read from its Documents required and Queries tabs.
export interface PortalRequirements {
  loginRequired?: boolean;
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

export function readRequirementsTask(claimId: string) {
  return {
    url: `${portalConfig().url}/claims/${encodeURIComponent(claimId)}?tab=overview`,
    goal:
      `You are on claim ${claimId}'s page in a health insurer's customer portal, already logged in. Copy the exact words shown; do not summarise or infer. ` +
      `1) On the "Overview" tab: the claim number, the claim status, the patient name, the hospital name, and the admitted and discharged dates (shown under the claim title and in the facts list). ` +
      `2) Open the "Documents required" tab: for every row of the required-documents table, the document name (first column), what is needed (second column, word for word) and the status shown (third column). ` +
      `Also every bullet under "Guidelines for submitting documents", word for word. ` +
      `3) Open the "Queries" tab: the query whose status is "Open" or "Reopened" (if none, the most recent one): its ID, its status and its full text word for word. ` +
      `Do not click "Respond" and do not submit or change anything.` + loginNote,
    output_schema: {
      type: "object",
      properties: {
        loginRequired,
        claimNumber: { type: "string" },
        claimStatus: { type: "string" },
        patientName: { type: "string" },
        hospitalName: { type: "string" },
        admittedOn: { type: "string", nullable: true },
        dischargedOn: { type: "string", nullable: true },
        queryId: { type: "string" },
        queryStatus: { type: "string" },
        queryText: { type: "string" },
        requirements: {
          type: "array",
          items: {
            type: "object",
            properties: { document: { type: "string" }, details: { type: "string" }, status: { type: "string", nullable: true } },
            required: ["document", "details"],
          },
        },
        guidelines: { type: "array", items: { type: "string" } },
      },
      required: ["claimNumber", "claimStatus", "patientName", "hospitalName", "queryId", "queryStatus", "queryText", "requirements", "guidelines"],
    },
  };
}

// The insurer portal's document names, so a requirement read by the agent gets Raahat's type.
const INSURER_LABELS: Record<string, DocType> = {
  "itemised final bill": "itemised_bill",
  "discharge summary": "discharge_summary",
  "investigation report (lab / imaging)": "investigation_report",
  "pharmacy bill with prescription": "pharmacy_bill",
  "operation / clinical notes": "clinical_notes",
  "cancelled cheque / passbook": "cancelled_cheque",
  "payment receipt": "payment_receipt",
  "bill summary": "bill_summary",
};

export function docTypeForRequirement(document: string, details = ""): DocType {
  const known = INSURER_LABELS[document.trim().toLowerCase()];
  if (known) return known;
  return understandQuery(`${document}. ${details}`).requiredDocType;
}

// The patient and admission as the hospital's records website shows them.
export interface HospitalPatient {
  loginRequired?: boolean;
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

export function readPatientTask(patientName: string, admittedOn: string | null, dischargedOn: string | null) {
  const when = admittedOn ? ` The admission was from ${admittedOn}${dischargedOn ? ` to ${dischargedOn}` : ""}.` : "";
  return {
    url: `${hospitalConfig().url}/family`,
    goal:
      `You are on the "My family" page of a hospital's patient-records website, already logged in. Open the patient named "${patientName}".${when} ` +
      `On the patient's page, copy the profile exactly as shown (UHID, age / sex, date of birth, blood group, mobile, address, insurance policy). ` +
      `Then in the Admissions table open the admission whose dates match${admittedOn ? "" : " (the most recent one if no dates are given)"} by clicking its IP number, ` +
      `and copy the admission details (IP number, admitted, discharged, ward / bed, consultant, diagnosis, procedure, final bill no.) and every row of the Documents table ` +
      `(document title, type, issued date and status). Copy the exact words; do not infer. If there is no such patient or admission, set "found" to false. ` +
      `Do not download anything, do not use the "Request a document" form, and do not change anything.` + loginNote,
    output_schema: {
      type: "object",
      properties: {
        loginRequired,
        found: { type: "boolean" },
        name: { type: "string", nullable: true },
        uhid: { type: "string", nullable: true },
        ageSex: { type: "string", nullable: true },
        dateOfBirth: { type: "string", nullable: true },
        bloodGroup: { type: "string", nullable: true },
        mobile: { type: "string", nullable: true },
        address: { type: "string", nullable: true },
        policyNo: { type: "string", nullable: true },
        admission: {
          type: "object",
          nullable: true,
          properties: {
            ipNumber: { type: "string" },
            admitted: { type: "string", nullable: true },
            discharged: { type: "string", nullable: true },
            ward: { type: "string", nullable: true },
            consultant: { type: "string", nullable: true },
            diagnosis: { type: "string", nullable: true },
            procedure: { type: "string", nullable: true },
            finalBillNo: { type: "string", nullable: true },
          },
          required: ["ipNumber"],
        },
        documents: {
          type: "array",
          items: {
            type: "object",
            properties: { title: { type: "string" }, type: { type: "string" }, issued: { type: "string", nullable: true }, status: { type: "string", nullable: true } },
            required: ["title", "type"],
          },
        },
      },
      required: ["found", "name", "uhid", "admission", "documents"],
    },
  };
}
