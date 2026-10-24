import type { Claim, PortalState } from "./types";

export const SANDBOX_OTP = "482916";
export const DEMO_MOBILE = "9000000001";
export const DEMO_CLAIM_ID = "CLM-2610-48213";
export const DEMO_POLICY = "CWH-2025-0091734";

function token() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

export function seedClaim(): Claim {
  const raised = "2026-10-18T10:42:00+05:30";
  return {
    id: DEMO_CLAIM_ID,
    policyNo: DEMO_POLICY,
    proposer: "Sunita Verma",
    patient: "Rakesh Verma",
    relation: "Father",
    hospital: "Navjeevan Care Hospital, Pitampura, Delhi",
    admittedOn: "2026-10-08",
    dischargedOn: "2026-10-11",
    diagnosis: "Acute gastroenteritis with moderate dehydration",
    claimedAmount: 68450,
    mobile: DEMO_MOBILE,
    status: "QUERY_RAISED",
    history: [
      { at: "2026-10-14T16:05:00+05:30", text: "Reimbursement claim registered" },
      { at: "2026-10-16T12:20:00+05:30", text: "Claim documents scrutinised" },
      { at: raised, text: "Query raised: additional documents required" },
    ],
    queries: [
      {
        id: "QRY-1",
        raisedAt: raised,
        respondBy: "2026-11-02",
        status: "OPEN",
        uploadToken: token(),
        responses: [],
        text:
          "Dear Customer, with reference to the above reimbursement claim, the following documents are required to process the claim further. " +
          "Kindly submit the same within 15 days from the date of this letter, failing which the claim shall be closed as per policy terms and conditions.",
        items: [
          { code: "ICP", label: "Complete indoor case papers (ICP) including doctor's progress notes and nursing / treatment chart" },
          { code: "PHRX", label: "All pharmacy bills along with corresponding prescriptions" },
          { code: "FCP", label: "First consultation paper / OPD note for the present ailment" },
          { code: "CHQ", label: "Cancelled cheque with proposer's name pre-printed (for NEFT)" },
        ],
      },
    ],
  };
}

export function seedState(): PortalState {
  return { version: 1, layout: "A", claims: [seedClaim()] };
}

export function newToken() {
  return token();
}
