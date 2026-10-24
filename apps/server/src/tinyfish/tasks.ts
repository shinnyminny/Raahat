// What we ask TinyFish to do on the insurer's website. Agent tasks return JSON matching
// an output schema; the response submission is scripted with Playwright (see submit.ts).
import { portalConfig } from "./portal.js";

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
