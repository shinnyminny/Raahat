import { agentStream, type AgentEvent } from "@/lib/raahat/tinyfish";
import { ndjsonStream } from "@/lib/raahat/stream";
import type { PortalQuery } from "@/lib/raahat/types";

export const maxDuration = 300;

const SCHEMA = {
  type: "object",
  properties: {
    claim_number: { type: "string" },
    claim_status: { type: "string" },
    patient_name: { type: "string" },
    hospital: { type: "string" },
    admission_dates: { type: "string" },
    query_id: { type: "string" },
    raised_on: { type: "string" },
    respond_by: { type: "string" },
    query_text: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { code: { type: "string" }, label: { type: "string" } },
        required: ["code", "label"],
      },
    },
    upload_link: { type: "string" },
    track_link: { type: "string" },
  },
  required: ["claim_number", "query_id", "query_text", "items", "upload_link", "track_link"],
};

function goal(mobile: string, claimNo: string) {
  return `You are helping a family member check a pending health-insurance reimbursement claim on this insurer portal. Read only; never upload, submit, or change anything.

1. If a cookie or notice banner covers the page, accept or dismiss it.
2. Log in with the registered mobile number ${mobile}. Ask for an OTP. This is a sandbox portal: SMS is switched off and the OTP is displayed on the page after you request it. Enter that OTP and log in.
3. Open claim ${claimNo} from the list of claims.
4. Find the document query that is currently open (documents awaited). Read the whole claim page.
5. Return JSON with these keys:
- claim_number, claim_status (as shown), patient_name, hospital, admission_dates (as shown)
- query_id, raised_on, respond_by
- query_text: the insurer's covering text of the open query, verbatim
- items: every requirement in the open query as {"code": the short code shown next to it, "label": the requirement wording verbatim}
- upload_link: the full secure upload link URL shown on the page for this query
- track_link: the full public tracking link URL shown on the page
If you cannot log in or there is no open query, return {"error": "<what you saw>"}.`;
}

function findQuery(x: unknown): PortalQuery | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (Array.isArray(o.items) && typeof o.query_text === "string") return o as unknown as PortalQuery;
  for (const v of Object.values(o)) {
    if (typeof v === "string" && v.trim().startsWith("{")) {
      try {
        const p = findQuery(JSON.parse(v));
        if (p) return p;
      } catch {
        /* not JSON */
      }
    }
    if (v && typeof v === "object") {
      const p = findQuery(v);
      if (p) return p;
    }
  }
  return null;
}

export async function POST(req: Request) {
  const body = (await req.json()) as { portal_url?: string; mobile?: string; claim_no?: string };
  const portalUrl = String(body.portal_url || "").trim();
  const mobile = String(body.mobile || "").replace(/\D/g, "").slice(-10);
  const claimNo = String(body.claim_no || "").trim().toUpperCase();

  return ndjsonStream(async (emit) => {
    if (!/^https:\/\//.test(portalUrl)) throw new Error("Enter the insurer portal's https:// address.");
    if (mobile.length !== 10) throw new Error("Enter the 10-digit registered mobile number.");
    emit({ type: "step", text: "Starting the TinyFish web agent" });

    const run = async (withSchema: boolean) => {
      let complete: AgentEvent | null = null;
      for await (const ev of agentStream({
        url: portalUrl,
        goal: goal(mobile, claimNo),
        output_schema: withSchema ? SCHEMA : undefined,
      })) {
        if (ev.type === "STREAMING_URL" && ev.streaming_url) emit({ type: "live", url: ev.streaming_url });
        else if (ev.type === "PROGRESS" && ev.purpose) emit({ type: "step", text: ev.purpose });
        else if (ev.type === "COMPLETE") complete = ev;
      }
      return complete as AgentEvent | null;
    };

    let done: AgentEvent | null;
    try {
      done = await run(true);
    } catch (e) {
      // Retry once without a structured-output schema if the API rejects it
      if (e instanceof Error && /400|INVALID_INPUT|schema/i.test(e.message)) {
        emit({ type: "step", text: "Retrying without a structured-output schema" });
        done = await run(false);
      } else throw e;
    }

    if (!done) throw new Error("The agent run ended without a result.");
    if (done.status !== "COMPLETED") throw new Error(`Agent run ${done.status?.toLowerCase()}: ${done.error || done.help_message || "no details"}`);
    const q = findQuery(done.result);
    if (!q) {
      const err = (done.result as Record<string, unknown> | null)?.error;
      throw new Error(`The agent could not read an open query${err ? `: ${String(err)}` : "."}`);
    }
    q.items = q.items.filter((i) => i && i.code && i.label);
    emit({ type: "step", text: `Read query ${q.query_id} with ${q.items.length} requirements` });
    emit({ type: "result", data: q });
  });
}
