import assert from "node:assert/strict";
import { test } from "node:test";
import type { Classification } from "./ai/classifyDocument.js";
import { matchDocuments, type MatchableDoc } from "./match.js";
import { canTransition, CaseState as S, insurerValue, reviewerRemark, stateFromInsurerQueryStatus } from "./state.js";
import { classifyByName, understandQuery, type DocType } from "./stub/understand.js";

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
