import assert from "node:assert/strict";
import { test } from "node:test";
import type { Classification } from "./ai/classifyDocument.js";
import { matchDocuments, matchRequirements, type MatchableDoc, type Requirement } from "./match.js";
import { canTransition, CaseState as S, insurerValue, reviewerRemark, stateFromInsurerQueryStatus } from "./state.js";
import { classifyByName, understandQuery, type DocType } from "./stub/understand.js";
import { docTypeForRequirement } from "./tinyfish/tasks.js";

test("submission is only reachable from an approved response", () => {
  assert.equal(canTransition(S.DOCS_MATCHED, S.SUBMITTING), false);
  assert.equal(canTransition(S.AWAITING_APPROVAL, S.SUBMITTING), false);
  assert.equal(canTransition(S.APPROVED, S.SUBMITTING), true);
});

test("an upload never jumps straight to cleared", () => {
  assert.equal(canTransition(S.SUBMITTING, S.QUERY_CLEARED), false);
  assert.equal(canTransition(S.RESPONSE_UPLOADED, S.QUERY_CLEARED), true);
});

test("portal placeholders never become a claim decision or payment", () => {
  for (const p of ["Not decided yet", "Not paid yet", "pending", "N/A", "-", " none "]) assert.equal(insurerValue(p), null, p);
  assert.equal(insurerValue("Approved - Rs. 1,71,200"), "Approved - Rs. 1,71,200");
  assert.equal(insurerValue(null), null);
});

test("a reviewer remark is kept only on a reopened query, and never the query read back", () => {
  const query = "Please submit the itemised final hospital bill, duly signed and stamped.";
  assert.equal(reviewerRemark("Bill is not stamped.", "Reopened", query), "Bill is not stamped.");
  assert.equal(reviewerRemark("Bill is not stamped.", "Resolved", query), null);
  assert.equal(reviewerRemark(query, "Reopened", query), null);
  assert.equal(reviewerRemark("Not available", "Reopened", query), null);
});

test("only explicit insurer wording clears or reopens a query", () => {
  assert.equal(stateFromInsurerQueryStatus("Resolved"), S.QUERY_CLEARED);
  assert.equal(stateFromInsurerQueryStatus("Reopened"), S.QUERY_REOPENED);
  assert.equal(stateFromInsurerQueryStatus("Responded - Under review"), null);
  assert.equal(stateFromInsurerQueryStatus("Approved"), null);
});

const byName = (id: string, name: string): MatchableDoc => ({ id, original_name: name, doc_type: classifyByName(name), classification: null });

const gemini = (id: string, docType: DocType, facts: Partial<Classification> = {}): MatchableDoc => ({
  id,
  original_name: `${id}.pdf`,
  doc_type: docType,
  classification: {
    docType, summary: "", isHospitalIssued: true, hasLineItems: true, hasStampOrSignature: true,
    patientName: null, hospitalName: null, billNumber: null, ipNumber: null, admissionDate: null,
    dischargeDate: null, totalAmount: null, confidence: 0.95, source: "gemini", ...facts,
  },
});

const itemisedQuery = understandQuery("Please submit the itemised final hospital bill. The bill summary does not show line items.");

test("a bill summary does not satisfy an itemised bill query (file-name fallback)", () => {
  assert.equal(itemisedQuery.requiredDocType, "itemised_bill");
  const docs = [byName("a", "bill_summary.pdf"), byName("b", "payment_receipt.pdf")];
  assert.equal(matchDocuments(itemisedQuery, docs).satisfied, false);
  docs.push(byName("c", "itemised_final_bill.pdf"));
  assert.deepEqual(matchDocuments(itemisedQuery, docs).matchingDocumentIds, ["c"]);
});

test("rules reject an 'itemised bill' that has no line items or isn't from the hospital", () => {
  const u = { ...itemisedQuery, mustBeHospitalIssued: true };
  assert.equal(matchDocuments(u, [gemini("x", "itemised_bill", { hasLineItems: false })]).satisfied, false);
  assert.equal(matchDocuments(u, [gemini("y", "itemised_bill", { isHospitalIssued: false })]).satisfied, false);
  assert.equal(matchDocuments(u, [gemini("z", "itemised_bill", { confidence: 0.4 })]).satisfied, false);
  assert.equal(matchDocuments(u, [gemini("ok", "itemised_bill")]).satisfied, true);
});

test("a document the insurer already rejected no longer counts as the answer", () => {
  const docs = [gemini("sent", "itemised_bill")];
  assert.equal(matchDocuments(itemisedQuery, docs).satisfied, true);
  const r = matchDocuments(itemisedQuery, docs, { rejectedIds: new Set(["sent"]), insurerRemark: "Not signed and stamped." });
  assert.equal(r.satisfied, false);
  assert.match(r.verdicts[0].reason, /reopened the query: "Not signed and stamped\."/);
});

test("every document gets a verdict with a reason", () => {
  const r = matchDocuments(itemisedQuery, [gemini("s", "bill_summary"), gemini("i", "itemised_bill")]);
  assert.equal(r.verdicts.length, 2);
  assert.match(r.verdicts[0].reason, /bill summary/);
  assert.equal(r.verdicts[1].satisfies, true);
});

const claimReqs: Requirement[] = [
  { id: "r1", type: "discharge_summary", document: "Discharge summary", text: "Discharge summary with the final diagnosis." },
  { id: "r2", type: "itemised_bill", document: "Itemised final bill", text: "Itemised final bill, signed and stamped.", signed: true },
  { id: "r3", type: "payment_receipt", document: "Payment receipt", text: "Final payment receipt." },
];

test("each document is sorted into needed or not needed, and missing requirements are named", () => {
  const docs = [gemini("ds", "discharge_summary"), gemini("rx", "pharmacy_bill"), gemini("bs", "bill_summary"), gemini("pr", "payment_receipt")];
  const r = matchRequirements(claimReqs, docs);
  assert.equal(r.satisfied, false);
  assert.deepEqual(r.requirements.map((q) => q.status), ["ready", "missing", "ready"]);
  const v = Object.fromEntries(r.documents.map((d) => [d.id, d]));
  assert.equal(v.ds.needed, true);
  assert.equal(v.rx.needed, false);
  assert.match(v.rx.reason, /hasn't asked for a pharmacy bill/);
  assert.equal(v.bs.needed, false);
  assert.match(r.reason, /Itemised final bill/);
});

test("all requirements met sends one copy of each, and warns on a missing stamp without blocking", () => {
  const docs = [gemini("ds", "discharge_summary"), gemini("ib", "itemised_bill", { hasStampOrSignature: false }), gemini("pr", "payment_receipt")];
  const r = matchRequirements(claimReqs, docs);
  assert.equal(r.satisfied, true);
  assert.deepEqual(r.matchingDocumentIds, ["ds", "ib", "pr"]);
  assert.match(r.requirements[1].warning ?? "", /stamp or signature/);
  const dup = matchRequirements(claimReqs, [...docs.map((d) => ({ ...d, sha256: d.id })), { ...gemini("ds2", "discharge_summary"), sha256: "ds" }]);
  assert.equal(dup.matchingDocumentIds.includes("ds2"), false);
});

test("a rejected copy shows the insurer's remark; accepted ones aren't sent again; a corrected copy clears it", () => {
  const docs = [gemini("ds", "discharge_summary"), gemini("ib", "itemised_bill"), gemini("pr", "payment_receipt")];
  const ctx = { rejected: new Map([["ib", "Not signed and stamped by the hospital."]]), accepted: new Set(["ds", "pr"]) };
  const r = matchRequirements(claimReqs, docs, ctx);
  assert.equal(r.satisfied, false);
  assert.equal(r.requirements[1].status, "rejected");
  assert.equal(r.requirements[1].insurerRemark, "Not signed and stamped by the hospital.");
  assert.deepEqual(r.requirements.map((q) => q.status), ["accepted", "rejected", "accepted"]);
  const fixed = matchRequirements(claimReqs, [...docs, gemini("ib2", "itemised_bill")], ctx);
  assert.equal(fixed.satisfied, true);
  assert.deepEqual(fixed.matchingDocumentIds, ["ib2"]);
});

test("the insurer's document names map to Raahat's types", () => {
  assert.equal(docTypeForRequirement("Itemised final bill"), "itemised_bill");
  assert.equal(docTypeForRequirement("Cancelled cheque / passbook"), "cancelled_cheque");
  assert.equal(docTypeForRequirement("Something else", "Operation theatre notes signed by the surgeon"), "clinical_notes");
});

test("a discharge prescription is not taken for a discharge summary by its file name", () => {
  assert.equal(classifyByName("discharge_prescription.pdf"), "pharmacy_bill");
  assert.equal(classifyByName("discharge_summary.pdf"), "discharge_summary");
});

test("files named in the insurer's remark are the rejected ones, each with its own words", async () => {
  const { remarkNamesFiles } = await import("./routes.js");
  const names = ["discharge_summary.pdf", "itemised_final_bill_provisional.pdf", "payment_receipt.pdf"];
  assert.deepEqual(
    remarkNamesFiles("itemised_final_bill_provisional.pdf: Provisional print, not signed and stamped by the hospital.", names),
    [{ fileName: "itemised_final_bill_provisional.pdf", remark: "Provisional print, not signed and stamped by the hospital." }],
  );
  assert.equal(remarkNamesFiles("payment_receipt.pdf: Blurred. discharge_summary.pdf: Wrong patient.", names).length, 2);
  assert.deepEqual(remarkNamesFiles("Please resubmit the bill.", names), []);
});
