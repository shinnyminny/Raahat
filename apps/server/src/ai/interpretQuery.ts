// Turns the insurer's query into a plain-language explanation and a precise document spec.
import { Type, type Schema } from "@google/genai";
import { DOC_TYPES, understandQuery, type Understanding } from "../stub/understand.js";
import { generateJson, geminiEnabled } from "./gemini.js";

const schema: Schema = {
  type: Type.OBJECT,
  properties: {
    plainLanguage: {
      type: Type.STRING,
      description: "One or two short sentences a stressed family member understands: what the insurer wants and why.",
    },
    requiredDocType: { type: Type.STRING, enum: [...DOC_TYPES] },
    mustContain: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Specific things the document must show, taken only from the query (e.g. 'room rent break-up', 'hospital stamp').",
    },
    notSatisfiedBy: {
      type: Type.ARRAY,
      items: { type: Type.STRING, enum: [...DOC_TYPES] },
      description: "Document types the family might have that do NOT answer this query.",
    },
    mustBeHospitalIssued: { type: Type.BOOLEAN },
    nextStep: {
      type: Type.STRING,
      description: "The single next action for the family, e.g. 'Ask the hospital billing desk for the itemised final bill.'",
    },
  },
  required: ["plainLanguage", "requiredDocType", "mustContain", "notSatisfiedBy", "mustBeHospitalIssued", "nextStep"],
};

const system = `You help families in India respond to a health-insurance claim document query after hospital discharge.
Read only the insurer's query text. Do not invent requirements it does not state, and do not give medical, legal or claim-outcome advice.
Use simple English. Never promise that the claim will be approved or paid.
Document types:
- itemised_bill: hospital final bill with line-item break-up of charges
- bill_summary: hospital bill showing only category totals
- payment_receipt: proof that the hospital was paid
- discharge_summary: clinical summary with diagnosis and treatment
- investigation_report: laboratory or imaging report (blood tests, serology, X-ray, MRI, CT, ultrasound)
- pharmacy_bill: pharmacy or chemist bill for medicines, or the doctor's prescription for them
- clinical_notes: doctor-written clinical records other than the discharge summary, such as operation (OT) notes, case sheets or treating doctor's certificates
- cancelled_cheque: cancelled cheque or bank passbook page showing the account holder, account number and IFSC
- other: anything else`;

export async function interpretQuery(queryText: string): Promise<Understanding> {
  if (!geminiEnabled()) return understandQuery(queryText);
  try {
    const { value, model } = await generateJson<Omit<Understanding, "source" | "model">>(
      [{ text: `Insurer's query:\n"""${queryText}"""` }],
      schema,
      system
    );
    return { ...value, source: "gemini", model };
  } catch (err) {
    console.error("interpretQuery: falling back to keyword rules:", (err as Error).message);
    return { ...understandQuery(queryText), fallbackReason: (err as Error).message };
  }
}
