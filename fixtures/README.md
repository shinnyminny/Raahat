# Fixtures: demo case DEMO-RH-001

Synthetic documents for the demo. All names, numbers, hospitals and amounts are fictional, and every page carries a "SYNTHETIC DEMO DOCUMENT" watermark.

Ramesh Sharma (61) was admitted to Sunrise Multispeciality Hospital, Delhi, on 02-Oct-2026 for a laparoscopic cholecystectomy and discharged on 07-Oct-2026. His daughter Neha paid Rs. 1,84,350 and filed a reimbursement claim (CLM-DEMO-RH-001) with Kavach Health Insurance. The insurer has asked for the itemised final bill.

| File | What it is | Answers the itemised-bill query? |
|---|---|---|
| `payment_receipt.pdf` | Proof of payment of Rs. 1,84,350 | No: shows payment only |
| `bill_summary.pdf` | Category totals only | No: no line items |
| `itemised_final_bill.pdf` | Line-by-line break-up of every category, signed and stamped | **Yes** |
| `discharge_summary.pdf` | Diagnosis, procedure and course in hospital | No (answers the discharge-summary query on claim 003) |

The amounts reconcile: the itemised lines add up to the summary's category totals, which add up to the Rs. 1,84,350 claimed on the portal. The Rs. 13,150 of consumables matches the non-payable deduction used later in the back office.

Regenerate with:

```bash
npm run fixtures
```

The generator (`scripts/generate-fixtures.mjs`) refuses to write the files if the totals don't match.
