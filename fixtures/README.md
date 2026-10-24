# Fixtures: demo claims

Synthetic documents for the demo. Every hospital, pharmacy, bank, person, number and amount is fictional. Every page carries a "SYNTHETIC DEMO DOCUMENT" watermark and a footer saying it isn't real.

All claims are on policy `KHI-2026-448812` in the Kavach sandbox. In Raahat, pick Kavach and the claim's hospital, enter the claim number and click **Read requirements from Kavach**. Then upload everything in the claim's folder: that's what the family holds.

The hospital's own copies live in the Sunrise MyRecords sandbox (`apps/hospital-portal/records`), so anything missing for a Sunrise claim can be fetched with **I don't have this**. Claims at other hospitals fall back to a drafted letter.

| Claim | Patient and treatment | Kavach requires | The family holds (`CLM-DEMO-RH-00X/`) | What it shows |
|---|---|---|---|---|
| **CLM-DEMO-RH-001** | Ramesh, gall bladder surgery, **Sunrise** | Discharge summary, itemised final bill (signed and stamped), payment receipt | `discharge_summary.pdf`, `payment_receipt.pdf`, `bill_summary.pdf`, `discharge_prescription.pdf` | The main demo. Bill summary and prescription are not needed; the itemised bill is fetched from Sunrise as a provisional print, rejected by the insurer, and replaced by a certified copy |
| **CLM-DEMO-RH-003** | Sunita, Sunrise | Discharge summary, itemised final bill (signed and stamped), payment receipt | `payment_receipt.pdf`, `discharge_prescription.pdf` | Two documents fetched from Sunrise in one go |
| **CLM-DEMO-RH-005** | Aarav (9), appendicitis, **Sunrise** | Outside medicine bills with prescription, discharge summary, payment receipt | `payment_receipt.pdf`, `outside_pharmacy_bills.pdf` | A chemist's bill is accepted although it isn't from the hospital; the discharge summary is fetched |
| **CLM-DEMO-RH-006** | Ramesh, pneumonia, **Sunrise** | Cancelled cheque, discharge summary, itemised final bill | `cancelled_cheque.pdf`, `discharge_prescription.pdf` | A bank document the hospital can't supply, plus two hospital documents fetched |
| **CLM-DEMO-RH-004** | Neha, dengue, Lotus Care (demo only) | Dengue tests and platelet counts, discharge summary, itemised final bill | `discharge_summary_dengue.pdf`, `lab_reports_dengue.pdf` | No records website: the missing bill gets a drafted letter |
| **CLM-DEMO-RH-007** | Ramesh, hernia surgery, City Care (demo only) | Operation notes signed by the surgeon, discharge summary, itemised final bill | `discharge_summary_hernia.pdf`; later `ot_notes_hernia.pdf` | The drafted-letter path for a document only the hospital can issue |
| **CLM-DEMO-RH-008** | Sunita, knee arthroscopy, Lotus Care (demo only) | Pre-surgery imaging reports, discharge summary, itemised final bill | `knee_xray_report.pdf`, `knee_mri_report.pdf` | Reject the X-ray in the back office ("The MRI that confirmed the tear is required") and send the MRI |
| CLM-DEMO-RH-002 | Ramesh, cataract | (none; already settled) | none | What a finished claim looks like on the portal |

The four PDFs at the top of this folder are claim 001's original v1 set (including the signed `itemised_final_bill.pdf`), kept for the manual-upload path.

**What Sunrise MyRecords holds.** Ramesh (UHID SMH-UH-778213) has two admissions: SMH/IP/2026/10421 for claim 001 (8 records, the itemised bill only as an unsigned provisional print) and SMH/IP/2026/07140 for claim 006. Sunita (SMH-UH-778390) has SMH/IP/2026/06233 for claim 003, and Aarav (SMH-UH-779104) has SMH/IP/2026/08812 for claim 005. A records-desk request that mentions a signature, stamp or certification gets a certified copy, signed and sealed.

**Claim 001's amounts reconcile.** The itemised lines add up to the summary's category totals, which add up to the Rs. 1,84,350 claimed. The Rs. 13,150 of consumables is the deduction the back office suggests when approving.

Regenerate with:

```bash
npm run fixtures
```

The generators are `scripts/generate-fixtures.mjs` (claim 001), `scripts/generate-case-fixtures.mjs` (claims 004–008) and `scripts/generate-hospital-records.mjs` (Sunrise MyRecords and the family-held files for the Sunrise claims), with shared drawing helpers in `scripts/pdf-helpers.mjs`.
