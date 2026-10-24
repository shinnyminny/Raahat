// End-to-end demo run against the live sandbox sites (Kavach insurer, Sunrise MyRecords
// hospital), through a running Raahat server. Uses real Gemini and TinyFish calls (several
// minutes, a few cents).
//
//   npm run dev:server            # in another terminal
//   npm run e2e -w apps/server    # add -- --otp to also check the OTP handoff
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

const API = (process.env.RAAHAT_API || "http://localhost:5000") + "/api";
const PORTAL = process.env.PORTAL_URL!.replace(/\/$/, "");
const KEY = process.env.BACKOFFICE_KEY!;
const HOSPITAL = process.env.HOSPITAL_URL!.replace(/\/$/, "");
const DESK_KEY = process.env.HOSPITAL_DESK_KEY!;
const FIXTURES = path.resolve(import.meta.dirname, "../../../fixtures/CLM-DEMO-RH-001");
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

async function form(url: string, data: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(data),
    redirect: "manual",
  });
  if (res.status !== 302) throw new Error(`${url.replace(/\?.*/, "")} -> ${res.status}`);
}
const backoffice = (p: string, data: Record<string, string> = {}) => form(`${PORTAL}/backoffice${p}?key=${encodeURIComponent(KEY)}`, data);
const resetHospital = () => form(`${HOSPITAL}/desk/reset?key=${encodeURIComponent(DESK_KEY)}`);

// The insurer reviews the latest response: reject the files whose names match, accept the rest.
async function review(fileNames: string[], reject: RegExp | null, remark = "") {
  const data: Record<string, string> = {};
  fileNames.forEach((n, i) => {
    const no = reject?.test(n);
    data[`decision_${i}`] = no ? "rejected" : "accepted";
    if (no) data[`remark_${i}`] = remark;
  });
  await backoffice(`/claims/${CLAIM}/queries/Q-1/review`, data);
}

const status = (c: any, type: string) => c.match_result.requirements.find((r: any) => r.type === type)?.status;

async function main() {
  log(`Insurer ${PORTAL}, hospital ${HOSPITAL}, Raahat ${API}`);
  await backoffice("/reset");
  await backoffice("/settings", {});
  await resetHospital();
  log("Sandboxes reset (OTP and auto-review off)");

  // 1. TinyFish reads everything the insurer requires for the claim.
  const readRun = await waitRun((await post("/portal/read-requirements", { claimId: CLAIM, insurerId: "kavach" })).runId);
  check(readRun.status === "COMPLETED", `agent read the requirements (${readRun.error ?? "no error"})`);
  const r = readRun.result;
  check(r.queryId === "Q-1" && /itemised final hospital bill/i.test(r.queryText), "query read word for word");
  check(r.requirements.length === 3 && r.guidelines.length >= 3, `${r.requirements.length} required documents, ${r.guidelines.length} guidelines`);

  // 2. The case starts from that read; the patient's record is read from the hospital.
  const c0 = await post("/cases", { claimId: CLAIM, fetchRunId: readRun.id, insurerId: "kavach", hospitalId: "sunrise" });
  const id: string = c0.id;
  check(c0.requirements.map((q: any) => q.type).join() === "discharge_summary,itemised_bill,payment_receipt", "requirements mapped to document types");

  // 3. The family uploads everything it has; the prescription and bill summary aren't needed.
  await upload(id, ["discharge_summary.pdf", "payment_receipt.pdf", "bill_summary.pdf", "discharge_prescription.pdf"]);
  await post(`/cases/${id}/understand`);
  let c = await post(`/cases/${id}/match`);
  check(c.state === "HOSPITAL_REQUEST_NEEDED" && status(c, "itemised_bill") === "missing", "itemised bill missing");
  const notNeeded = c.match_result.documents.filter((d: any) => !d.needed).length;
  check(notNeeded === 2, "bill summary and prescription sorted as not needed");

  let detail = await api(`/cases/${id}`);
  if (detail.runs.read_patient?.status === "RUNNING") await waitRun(detail.runs.read_patient.id);
  detail = await api(`/cases/${id}`);
  const p = detail.case.patient.hospital;
  check(p?.uhid === "SMH-UH-778213" && p.admission?.ipNumber === "SMH/IP/2026/10421", `patient read from Sunrise (${p?.uhid}, ${p?.admission?.ipNumber})`);

  // 4. "I don't have this": TinyFish gets the bill from Sunrise MyRecords (the provisional print).
  await post(`/cases/${id}/requirements/r2/not-held`, { notHeld: true });
  let fetchRun = await waitRun((await post(`/cases/${id}/fetch-hospital`)).runId);
  check(fetchRun.status === "COMPLETED", `fetched from the hospital (${fetchRun.error ?? "no error"})`);
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "DOCS_MATCHED", "all three requirements ready");
  check(detail.documents.some((d: any) => d.source?.kind === "hospital" && /provisional/.test(d.original_name)), "provisional bill came from the hospital");

  // 5. Approve and submit the three files.
  const reply = await post(`/cases/${id}/draft-response`);
  await post(`/cases/${id}/prepare`, { responseText: reply.text });
  await post(`/cases/${id}/approve`, { confirm: true });
  let submitRun = await waitRun((await post(`/cases/${id}/submit`, {})).runId);
  check(submitRun.status === "COMPLETED", `TinyFish submitted (${submitRun.error ?? "no error"})`);
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "RESPONSE_UPLOADED", `acknowledgement ${detail.case.ack_no}`);

  // 6. The insurer rejects the bill; a status check reopens the case with its remark.
  const remark = "Provisional print, not signed and stamped by the hospital.";
  await review(detail.case.approved_documents.map((d: any) => d.name), /itemised/, remark);
  let statusRun = await waitRun((await post(`/cases/${id}/check-status`)).runId);
  check(statusRun.status === "COMPLETED", `status check ran (${statusRun.error ?? "no error"})`);
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "QUERY_REOPENED", `reopened, insurer says "${detail.case.insurer_query_status}"`);
  const bill = detail.case.match_result.requirements.find((q: any) => q.type === "itemised_bill");
  check(bill.status === "rejected" && /not signed and stamped/i.test(bill.insurerRemark ?? ""), `bill rejected: "${bill.insurerRemark}"`);
  check(status(detail.case, "discharge_summary") === "accepted", "the files the insurer accepted stay accepted");

  // 7. TinyFish asks Sunrise for a corrected copy, quoting the insurer; it's certified.
  fetchRun = await waitRun((await post(`/cases/${id}/fetch-hospital`)).runId);
  check(fetchRun.status === "COMPLETED" && /certified/i.test(JSON.stringify(fetchRun.result)), "certified copy issued by the records desk");
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "DOCS_MATCHED" && detail.case.match_result.matchingDocumentIds.length === 1, "only the corrected bill is sent again");

  // 8. Resubmit; the insurer accepts; only then is the query cleared.
  await post(`/cases/${id}/prepare`, { responseText: "Attached is the itemised final bill, signed and stamped by the hospital." });
  await post(`/cases/${id}/approve`, { confirm: true });
  submitRun = await waitRun((await post(`/cases/${id}/submit`, {})).runId);
  check(submitRun.status === "COMPLETED", "corrected bill submitted");
  detail = await api(`/cases/${id}`);
  await review(detail.case.approved_documents.map((d: any) => d.name), null);
  statusRun = await waitRun((await post(`/cases/${id}/check-status`)).runId);
  detail = await api(`/cases/${id}`);
  check(detail.case.state === "QUERY_CLEARED", `cleared after insurer says "${detail.case.insurer_query_status}"`);
  check(!detail.case.claim_decision && !detail.case.payment_status, "claim decision and payment not inferred");

  if (withOtp) {
    // 9. With OTP login on, Raahat hands off instead of signing in.
    await backoffice("/settings", { otpLogin: "on" });
    const otpRun = await waitRun((await post("/portal/fetch-query", { claimId: CLAIM })).runId);
    check(otpRun.status === "FAILED" && String(otpRun.error).startsWith("HANDOFF:"), "OTP login hands off to the caregiver");
    await backoffice("/settings", {});
  }

  await backoffice("/reset");
  await resetHospital();
  log(`PASS: full loop works end to end (case ${id})`);
}

main().catch(async (err) => {
  console.error(err.message);
  await backoffice("/settings", {}).catch(() => undefined);
  process.exit(1);
});
