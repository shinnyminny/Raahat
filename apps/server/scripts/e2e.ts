// End-to-end demo run against the live sandbox portal, through a running Raahat server.
// Uses real Gemini and TinyFish calls (a few minutes, a few cents).
//
//   npm run dev:server            # in another terminal
//   npm run e2e -w apps/server    # add -- --otp to also check the OTP handoff
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

const API = (process.env.RAAHAT_API || "http://localhost:5000") + "/api";
const PORTAL = process.env.PORTAL_URL!.replace(/\/$/, "");
const KEY = process.env.BACKOFFICE_KEY!;
const FIXTURES = path.resolve(import.meta.dirname, "../../../fixtures");
const CLAIM = "CLM-DEMO-RH-001";
const withOtp = process.argv.includes("--otp");

const started = Date.now();
const log = (msg: string) => console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s] ${msg}`);
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAILED: ${msg}`);
  log(`ok  ${msg}`);
}

async function api<T = any>(p: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API + p, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${p} -> ${res.status} ${body.error ?? ""}`);
  return body as T;
}
const post = <T = any>(p: string, data: unknown = {}) =>
  api<T>(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

async function upload(caseId: string, files: string[]) {
  const form = new FormData();
  for (const f of files) form.append("documents", new Blob([fs.readFileSync(path.join(FIXTURES, f))], { type: "application/pdf" }), f);
  return api(`/cases/${caseId}/documents`, { method: "POST", body: form });
}

async function waitRun(runId: string) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const run = await api(`/runs/${runId}`);
    if (run.status !== "RUNNING") return run;
  }
}

async function backoffice(p: string, form: Record<string, string> = {}) {
  const res = await fetch(`${PORTAL}/backoffice${p}?key=${encodeURIComponent(KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
    redirect: "manual",
  });
  if (res.status !== 302) throw new Error(`back office ${p} -> ${res.status}`);
}

async function main() {
  log(`Portal ${PORTAL}, Raahat ${API}`);
  await backoffice("/reset");
  await backoffice("/settings", {});
  log("Portal reset (OTP and auto-review off)");

  // 1. TinyFish agent reads the query from the portal.
  const fetchRun = await waitRun((await post("/portal/fetch-query", { claimId: CLAIM })).runId);
  check(fetchRun.status === "COMPLETED", `agent read the query (${fetchRun.error ?? "no error"})`);
  const q = fetchRun.result;
  check(q.queryId === "Q-1" && q.queryStatus === "Open", `query ${q.queryId} is ${q.queryStatus}`);
  check(/itemised final hospital bill/i.test(q.queryText), "query text read word for word");

  // 2. Gemini explains it; the documents the family has don't answer it.
  const c0 = await post("/cases", { claimId: CLAIM, queryText: q.queryText, portalQueryId: q.queryId, fetchRunId: fetchRun.id });
  const id: string = c0.id;
  await upload(id, ["bill_summary.pdf", "payment_receipt.pdf"]);
  const understood = await post(`/cases/${id}/understand`);
  check(understood.understanding.requiredDocType === "itemised_bill", `Gemini: needs ${understood.understanding.requiredDocType} (${understood.understanding.source})`);
  const m1 = await post(`/cases/${id}/match`);
  check(m1.state === "HOSPITAL_REQUEST_NEEDED", "bill summary and receipt do not answer it");
  const letter = await post(`/cases/${id}/hospital-request`);
  check(/SMH\/IP\/2026\/10421/.test(letter.hospital_request.body), "hospital request cites the IP number read from the documents");

  // 3. The genuine itemised bill arrives; the caregiver reviews and approves.
  await upload(id, ["itemised_final_bill.pdf"]);
  const m2 = await post(`/cases/${id}/match`);
  check(m2.state === "DOCS_MATCHED", "itemised bill answers the query");
  const reply = await post(`/cases/${id}/draft-response`);
  await post(`/cases/${id}/prepare`, { responseText: reply.text });
  const approved = await post(`/cases/${id}/approve`, { confirm: true });
  check(approved.state === "APPROVED", "caregiver approved the exact file");

  // 4. TinyFish submits on the portal.
  const submitRun = await waitRun((await post(`/cases/${id}/submit`, {})).runId);
  check(submitRun.status === "COMPLETED", `TinyFish submitted (${submitRun.error ?? "no error"})`);
  let detail = await api(`/cases/${id}`);
  check(detail.case.state === "RESPONSE_UPLOADED" && /^ACK-KHI-/.test(detail.case.ack_no), `acknowledgement ${detail.case.ack_no}`);

  // 5. Uploaded is not cleared.
  let statusRun = await waitRun((await post(`/cases/${id}/check-status`)).runId);
  check(statusRun.status === "COMPLETED", `status check ran (${statusRun.error ?? "no error"})`);
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "RESPONSE_UPLOADED", `still uploaded, insurer says "${detail.case.insurer_query_status}"`);

  // 6. The insurer resolves the query; only then is it cleared. Decision and payment stay empty.
  await backoffice(`/claims/${CLAIM}/queries/Q-1/resolve`);
  statusRun = await waitRun((await post(`/cases/${id}/check-status`)).runId);
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "QUERY_CLEARED", `cleared after insurer says "${detail.case.insurer_query_status}"`);
  check(!detail.case.claim_decision && !detail.case.payment_status, "claim decision and payment not inferred");

  if (withOtp) {
    // 7. With OTP login on, Raahat hands off instead of signing in.
    await backoffice("/settings", { otpLogin: "on" });
    const otpRun = await waitRun((await post("/portal/fetch-query", { claimId: CLAIM })).runId);
    check(otpRun.status === "FAILED" && String(otpRun.error).startsWith("HANDOFF:"), "OTP login hands off to the caregiver");
    await backoffice("/settings", {});
  }

  await backoffice("/reset");
  log(`PASS: demo flow works end to end (case ${id})`);
}

main().catch(async (err) => {
  console.error(err.message);
  await backoffice("/settings", {}).catch(() => undefined);
  process.exit(1);
});
