import assert from "node:assert/strict";
import { test } from "node:test";
import { canTransition, CaseState as S, stateFromInsurerQueryStatus } from "./state.js";
import { classifyByName, matchDocuments, understandQuery } from "./stub/understand.js";

test("submission is only reachable from an approved response", () => {
  assert.equal(canTransition(S.DOCS_MATCHED, S.SUBMITTING), false);
  assert.equal(canTransition(S.AWAITING_APPROVAL, S.SUBMITTING), false);
  assert.equal(canTransition(S.APPROVED, S.SUBMITTING), true);
});

test("an upload never jumps straight to cleared", () => {
  assert.equal(canTransition(S.SUBMITTING, S.QUERY_CLEARED), false);
  assert.equal(canTransition(S.RESPONSE_UPLOADED, S.QUERY_CLEARED), true);
});

test("only explicit insurer wording clears or reopens a query", () => {
  assert.equal(stateFromInsurerQueryStatus("Resolved"), S.QUERY_CLEARED);
  assert.equal(stateFromInsurerQueryStatus("Reopened"), S.QUERY_REOPENED);
  assert.equal(stateFromInsurerQueryStatus("Responded - Under review"), null);
  assert.equal(stateFromInsurerQueryStatus("Approved"), null);
});

test("a bill summary does not satisfy an itemised bill query", () => {
  const u = understandQuery("Please submit the itemised final hospital bill. The bill summary does not show line items.");
  assert.equal(u.requiredDocType, "itemised_bill");
  const docs = [
    { id: "a", doc_type: classifyByName("bill_summary.pdf") },
    { id: "b", doc_type: classifyByName("payment_receipt.pdf") },
  ];
  assert.equal(matchDocuments(u, docs).satisfied, false);
  docs.push({ id: "c", doc_type: classifyByName("itemised_final_bill.pdf") });
  assert.deepEqual(matchDocuments(u, docs).matchingDocumentIds, ["c"]);
});
