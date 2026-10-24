// Reads an uploaded PDF or image with Gemini and describes what it actually is.
// The facts it extracts feed the deterministic matching rules in match.ts.
import fs from "node:fs";
import { Type, type Schema } from "@google/genai";
import { classifyByName, DOC_TYPES, type DocType } from "../stub/understand.js";
import { generateJson, geminiEnabled } from "./gemini.js";

export interface Classification {
  docType: DocType;
  summary: string;
  isHospitalIssued: boolean | null;
  hasLineItems: boolean | null;
  hasStampOrSignature: boolean | null;
  patientName: string | null;
  hospitalName: string | null;
  billNumber: string | null;
  ipNumber: string | null;
  admissionDate: string | null;
  dischargeDate: string | null;
  totalAmount: number | null;
  confidence: number;
  source: "gemini" | "stub";
  model?: string;
  fallbackReason?: string;
}

const nullableString = { type: Type.STRING, nullable: true };

const schema: Schema = {
  type: Type.OBJECT,
  properties: {
    docType: { type: Type.STRING, enum: [...DOC_TYPES] },
    summary: { type: Type.STRING, description: "One short sentence: what this document is and what it shows." },
    isHospitalIssued: { type: Type.BOOLEAN, description: "Issued on hospital letterhead by the hospital itself." },
    hasLineItems: {
      type: Type.BOOLEAN,
      description: "Lists individual charges (item, quantity, rate, amount), not just category totals.",
    },
    hasStampOrSignature: { type: Type.BOOLEAN },
    patientName: nullableString,
    hospitalName: nullableString,
    billNumber: nullableString,
    ipNumber: { ...nullableString, description: "Inpatient (IP) number, if shown." },
    admissionDate: nullableString,
    dischargeDate: nullableString,
    totalAmount: { type: Type.NUMBER, nullable: true, description: "Grand total in rupees, if this is a bill or receipt." },
    confidence: { type: Type.NUMBER, description: "0 to 1: how sure you are about docType." },
  },
  required: ["docType", "summary", "isHospitalIssued", "hasLineItems", "hasStampOrSignature", "confidence"],
};

const system = `You classify documents a family uploads for an Indian health-insurance reimbursement claim.
Describe only what is visibly in the document; use null when a field is not shown. Do not guess.
Document types:
- itemised_bill: hospital final bill listing individual charges line by line (description, quantity, rate, amount)
- bill_summary: hospital bill showing only category totals (no individual line items)
- payment_receipt: proof that money was paid to the hospital
- discharge_summary: clinical summary with diagnosis, procedure and course in hospital
- investigation_report: laboratory or imaging report (blood tests, serology, X-ray, MRI, CT, ultrasound)
- pharmacy_bill: pharmacy or chemist bill for medicines, or the doctor's prescription for them
- clinical_notes: doctor-written clinical records other than the discharge summary, such as operation (OT) notes or case sheets
- cancelled_cheque: cancelled cheque or bank passbook page (issued by a bank, not a hospital)
- other: anything else`;

function fromFileName(fileName: string, fallbackReason?: string): Classification {
  return {
    docType: classifyByName(fileName),
    summary: "Classified from the file name only.",
    isHospitalIssued: null,
    hasLineItems: null,
    hasStampOrSignature: null,
    patientName: null,
    hospitalName: null,
    billNumber: null,
    ipNumber: null,
    admissionDate: null,
    dischargeDate: null,
    totalAmount: null,
    confidence: 0.3,
    source: "stub",
    fallbackReason,
  };
}

export async function classifyDocument(filePath: string, mimeType: string, fileName: string): Promise<Classification> {
  const supported = mimeType === "application/pdf" || mimeType.startsWith("image/");
  if (!geminiEnabled() || !supported) return fromFileName(fileName);
  try {
    const data = fs.readFileSync(filePath).toString("base64");
    const { value, model } = await generateJson<Omit<Classification, "source" | "model">>(
      [{ inlineData: { mimeType, data } }, { text: `File name (may be misleading): ${fileName}` }],
      schema,
      system
    );
    return { ...fromFileName(fileName), ...value, source: "gemini", model, fallbackReason: undefined };
  } catch (err) {
    console.error("classifyDocument: falling back to file name:", (err as Error).message);
    return fromFileName(fileName, (err as Error).message);
  }
}
