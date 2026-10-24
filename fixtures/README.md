# Fixtures: demo claims

Synthetic documents for the demo. Every hospital, pharmacy, bank, person, number and amount is fictional. Every page carries a "SYNTHETIC DEMO DOCUMENT" watermark and a footer saying it isn't real.

All claims are on policy `KHI-2026-448812` in the Kavach sandbox portal. Enter the claim number in Raahat and click **Read it from the insurer's website**, or paste the query.

| Claim | Patient and treatment | The insurer asks for | Start with | What it shows |
|---|---|---|---|---|
| **CLM-DEMO-RH-001** | Ramesh, gall bladder surgery, Sunrise | Itemised final bill | `bill_summary.pdf`, `payment_receipt.pdf`; then `itemised_final_bill.pdf` | The main demo: neither document answers it, so Raahat drafts a hospital request and the itemised bill arrives later |
| **CLM-DEMO-RH-003** | Sunita, Sunrise | Discharge summary | `discharge_summary.pdf` | You already have it, so it goes straight to the reply |
| **CLM-DEMO-RH-004** | Neha, dengue, Lotus Care | Dengue tests and platelet counts | `CLM-DEMO-RH-004/discharge_summary_dengue.pdf`, `lab_reports_dengue.pdf` | Picks the lab report and explains why the discharge summary isn't it |
| **CLM-DEMO-RH-005** | Aarav (9), appendicitis, Sunrise | Bills for medicines bought outside, with prescriptions | `payment_receipt.pdf`, `CLM-DEMO-RH-005/outside_pharmacy_bills.pdf` | A chemist's bill is accepted although it isn't from the hospital |
| **CLM-DEMO-RH-006** | Ramesh, pneumonia, Sunrise | Cancelled cheque for NEFT | `CLM-DEMO-RH-006/cancelled_cheque.pdf` | A bank document, not a medical one |
| **CLM-DEMO-RH-007** | Ramesh, hernia surgery, City Care | Surgeon's operation notes | `CLM-DEMO-RH-007/discharge_summary_hernia.pdf`; then `ot_notes_hernia.pdf` | Only the hospital can issue it: the hospital-request path |
| **CLM-DEMO-RH-008** | Sunita, knee arthroscopy, Lotus Care | Imaging reports of the knee | `CLM-DEMO-RH-008/knee_xray_report.pdf`; then `knee_mri_report.pdf` | The reopen demo (see below) |
| CLM-DEMO-RH-002 | Ramesh, cataract | (none; already settled) | none | What a finished claim looks like on the portal |

**Reopen demo (008).**
1. Send the X-ray report. It is a genuine imaging report, so Raahat accepts it.
2. In the back office, click **Reopen with remark**, for example *"The MRI report that confirmed the meniscus tear is required."*
3. In Raahat, click **Check status**. Raahat shows the remark, and the X-ray no longer counts.
4. Add `knee_mri_report.pdf` and submit again.

**Claim 001's amounts reconcile.** The itemised lines add up to the summary's category totals, which add up to the Rs. 1,84,350 claimed. The Rs. 13,150 of consumables is the deduction the back office suggests when approving.

Regenerate with:

```bash
npm run fixtures
```

The generators are `scripts/generate-fixtures.mjs` (claim 001) and `scripts/generate-case-fixtures.mjs` (claims 004–008), with shared drawing helpers in `scripts/pdf-helpers.mjs`.
