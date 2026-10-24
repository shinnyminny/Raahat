// What we ask TinyFish to do on the insurer's website. Agent tasks return JSON matching
// an output schema; the response submission is scripted with Playwright (see submit.ts).
import { portalConfig } from "./portal.js";

const loginRequired = {
  type: "boolean",
  description: "true if you were shown a login page instead of the logged-in portal",
};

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
    url: `${portalConfig().url}/dashboard`,
    goal:
      `You are on a health insurer's customer portal and already logged in. Open claim ${claimId} from "My Claims". ` +
      `On the claim page, find the query whose status is "Open" or "Reopened" (if none, the most recent query). ` +
      `Return the claim number, the claim status, the query ID, the query status, the raised and due dates, and the full query text exactly as written, word for word. ` +
      `Do not click "Respond" and do not submit or change anything.`,
    output_schema: {
      type: "object",
      properties: {
        loginRequired,
        claimNumber: { type: "string" },
        claimStatus: { type: "string" },
        queryId: { type: "string" },
        queryStatus: { type: "string" },
        raisedOn: { type: ["string", "null"] },
        dueBy: { type: ["string", "null"] },
        queryText: { type: "string" },
      },
      required: ["claimNumber", "claimStatus", "queryId", "queryStatus", "queryText"],
    },
    agent_config: { max_steps: 25 },
  };
}

export interface PortalStatus {
  loginRequired?: boolean;
  claimStatus: string;
  queryStatus: string;
  claimDecision: string | null;
  paymentStatus: string | null;
}

export function checkStatusTask(claimId: string, queryId: string) {
  return {
    url: `${portalConfig().url}/dashboard`,
    goal:
      `You are on a health insurer's customer portal and already logged in. Open claim ${claimId} from "My Claims". ` +
      `Report, copying the exact words shown on the page: the claim status; the status of query ${queryId}; ` +
      `any claim decision shown (approval, rejection, approved amount), or null if none is shown; ` +
      `and any payment or settlement information shown (e.g. settled, UTR number), or null if none is shown. ` +
      `Do not infer anything that is not written on the page. Do not click "Respond" and do not change anything.`,
    output_schema: {
      type: "object",
      properties: {
        loginRequired,
        claimStatus: { type: "string" },
        queryStatus: { type: "string" },
        claimDecision: { type: ["string", "null"] },
        paymentStatus: { type: ["string", "null"] },
      },
      required: ["claimStatus", "queryStatus", "claimDecision", "paymentStatus"],
    },
    agent_config: { max_steps: 25 },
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
        insurer: { type: "string" },
        sourceUrl: { type: "string" },
        pageTitle: { type: "string" },
        documents: { type: "array", items: { type: "string" } },
      },
      required: ["sourceUrl", "pageTitle", "documents"],
    },
    agent_config: { max_steps: 40 },
  };
}
