// Common document-query requirements on Indian reimbursement claims, in
// plain language. Used as context for the model and for demo-mode analysis.

export interface RequirementType {
  key: string;
  matches: RegExp; // matched against the insurer's wording
  plain: string;
  who: string;
  how_to_get: string;
}

export const TAXONOMY: RequirementType[] = [
  {
    key: "ICP",
    matches: /indoor case|\bicp\b|case sheet|progress note|nursing|treatment chart/i,
    plain:
      "The hospital's internal file for the stay: the doctor's daily notes, nursing chart and the record of medicines and drips given. It is not the discharge summary.",
    who: "Hospital medical records department (MRD)",
    how_to_get: "Ask the MRD for a certified copy of the complete indoor case papers. They usually charge a small fee and take 1–3 working days.",
  },
  {
    key: "PHRX",
    matches: /pharmacy|chemist|medicine bill|prescription/i,
    plain:
      "Every medicine bill must come with the doctor's prescription that ordered those medicines, so the insurer can check they were prescribed.",
    who: "Pharmacy (bills) and the treating doctor or hospital (prescriptions)",
    how_to_get: "If a prescription is missing, ask the hospital pharmacy or treating doctor for a duplicate copy that mentions the bill number or date.",
  },
  {
    key: "FCP",
    matches: /first consultation|opd|out.?patient|referral/i,
    plain:
      "The paper from the first time a doctor saw the patient for this illness, before admission. It shows when the illness started and why admission was advised.",
    who: "The doctor or hospital OPD where the patient was first seen",
    how_to_get: "Look for the OPD slip or the doctor's letter advising admission. The hospital's OPD desk can issue a copy.",
  },
  {
    key: "CHQ",
    matches: /cancel+ed cheque|cheque|neft|bank detail/i,
    plain:
      "A cancelled cheque from the policyholder's bank account so the insurer can send the money by NEFT. The name must be printed on the cheque.",
    who: "The policyholder (proposer)",
    how_to_get: "Write CANCELLED across a cheque leaf that has the proposer's name printed. If the chequebook has no printed name, a bank passbook front page or bank letter usually works.",
  },
  {
    key: "LAB",
    matches: /investigation|lab|report|correlat|x.?ray|scan|ultrasound|ct |mri/i,
    plain: "Test reports that support the diagnosis written on the discharge summary.",
    who: "Hospital laboratory or diagnostic centre",
    how_to_get: "Ask the hospital's lab or records desk for copies of all reports done during the stay.",
  },
  {
    key: "KYC",
    matches: /kyc|pan|aadhaar|id proof|address proof|ckyc/i,
    plain: "Identity and address proof of the policyholder, required by law for claim payments above a limit.",
    who: "The policyholder",
    how_to_get: "A self-attested copy of PAN and Aadhaar (or a CKYC number) is usually enough.",
  },
  {
    key: "BILL",
    matches: /final bill|breakup|break-up|itemi[sz]ed|hospital bill/i,
    plain: "The hospital's final bill with an itemised break-up of every charge.",
    who: "Hospital billing desk",
    how_to_get: "Ask the billing desk for the detailed (itemised) final bill, not just the summary bill.",
  },
];

export function classify(label: string): RequirementType | undefined {
  return TAXONOMY.find((t) => t.matches.test(label));
}
