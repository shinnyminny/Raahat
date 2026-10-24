// Drafts the two pieces of text the caregiver needs: a precise request to the hospital for a
// missing document, and the short reply to the insurer. The caregiver reviews and sends both;
// Raahat never contacts the hospital itself.
import { Type, type Schema } from "@google/genai";
import type { Classification } from "./classifyDocument.js";
import type { Understanding } from "../stub/understand.js";
import { generateJson, geminiEnabled } from "./gemini.js";

export interface HospitalRequest {
  subject: string;
  body: string;
  source: "gemini" | "template";
  model?: string;
}

const docName: Record<string, string> = {
  itemised_bill: "itemised final bill",
  bill_summary: "bill summary",
  payment_receipt: "payment receipt",
  discharge_summary: "discharge summary",
  investigation_report: "investigation reports",
  pharmacy_bill: "pharmacy bills and prescriptions",
  clinical_notes: "operation notes",
  cancelled_cheque: "cancelled cheque",
  other: "document",
};

type Facts = Partial<Record<"patientName" | "hospitalName" | "ipNumber" | "billNumber" | "admissionDate" | "dischargeDate", string>>;

// Picks the most common non-empty value of each identifying field across the documents.
export function collectFacts(classifications: (Classification | null)[]): Facts {
  const keys = ["patientName", "hospitalName", "ipNumber", "billNumber", "admissionDate", "dischargeDate"] as const;
  const facts: Facts = {};
  for (const k of keys) {
    const counts = new Map<string, number>();
    for (const c of classifications) {
      const v = c?.[k]?.trim();
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const best = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (best) facts[k] = best[0];
  }
  return facts;
}

const factLines = (claimId: string, f: Facts) =>
  [
    `Insurance claim number: ${claimId}`,
    f.patientName && `Patient: ${f.patientName}`,
    f.hospitalName && `Hospital: ${f.hospitalName}`,
    f.ipNumber && `IP number: ${f.ipNumber}`,
    f.billNumber && `Bill number: ${f.billNumber}`,
    f.admissionDate && `Admitted: ${f.admissionDate}`,
    f.dischargeDate && `Discharged: ${f.dischargeDate}`,
  ].filter(Boolean) as string[];

function templateRequest(claimId: string, u: Understanding, f: Facts): HospitalRequest {
  const doc = docName[u.requiredDocType];
  const must = u.mustContain?.length ? `It should show: ${u.mustContain.join("; ")}.\n\n` : "";
  return {
    subject: `Request for ${doc}${f.patientName ? ` - ${f.patientName}` : ""}${f.ipNumber ? ` (IP ${f.ipNumber})` : ""}`,
    body:
      `Dear Billing Department${f.hospitalName ? `, ${f.hospitalName}` : ""},\n\n` +
      `My family member was recently treated at your hospital, and our health insurer has asked for the ${doc} to process the reimbursement claim.\n\n` +
      `${factLines(claimId, f).join("\n")}\n\n` +
      must +
      `Could you please issue a signed and stamped copy of the ${doc}? I can collect it in person or receive it by email.\n\n` +
      signOff,
    source: "template",
  };
}

const requestSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    subject: { type: Type.STRING },
    paragraphs: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "2-4 short paragraphs of the letter body, without greeting or sign-off.",
    },
  },
  required: ["subject", "paragraphs"],
};

const requestSystem = `You draft a short, polite request from a patient's family member to an Indian hospital's billing or medical-records desk.
Ask for a genuine document the hospital itself issues. Never ask the hospital to alter, backdate or create records, and never suggest anything misleading.
Include every identifier provided, and nothing you were not given. Ask for a signed and stamped copy.
Write only the body paragraphs (no greeting, no sign-off). Under 140 words in total. Simple English.`;

const signOff = "Thank you,\n[Your name]\n[Relationship to patient]\n[Phone number]";

export async function draftHospitalRequest(claimId: string, u: Understanding, classifications: (Classification | null)[]): Promise<HospitalRequest> {
  const facts = collectFacts(classifications);
  if (!geminiEnabled()) return templateRequest(claimId, u, facts);
  try {
    const { value, model } = await generateJson<{ subject: string; paragraphs: string[] }>(
      [{
        text:
          `Document needed: ${docName[u.requiredDocType]}\n` +
          `What it must show: ${(u.mustContain ?? []).join("; ") || "(not specified)"}\n` +
          `Identifiers:\n${factLines(claimId, facts).join("\n")}`,
      }],
      requestSchema,
      requestSystem
    );
    const greeting = `Dear Billing Department${facts.hospitalName ? `, ${facts.hospitalName}` : ""},`;
    return {
      subject: value.subject,
      body: [greeting, ...value.paragraphs.map((p) => p.trim()).filter(Boolean), signOff].join("\n\n"),
      source: "gemini",
      model,
    };
  } catch (err) {
    console.error("draftHospitalRequest: using template:", (err as Error).message);
    return templateRequest(claimId, u, facts);
  }
}

const responseSchema: Schema = {
  type: Type.OBJECT,
  properties: { text: { type: Type.STRING } },
  required: ["text"],
};

export async function draftResponse(u: Understanding, attachedNames: string[]): Promise<{ text: string; source: "gemini" | "template" }> {
  const doc = docName[u.requiredDocType];
  const template = `Attached is the ${doc} requested, issued by the hospital.`;
  if (!geminiEnabled()) return { text: template, source: "template" };
  try {
    const { value } = await generateJson<{ text: string }>(
      [{ text: `Insurer asked for: ${doc}${u.mustContain?.length ? ` showing ${u.mustContain.join("; ")}` : ""}.\nFiles attached: ${attachedNames.join(", ")}` }],
      responseSchema,
      `Write the remarks a family member types when uploading documents in reply to an insurer's query.
One or two plain sentences, under 300 characters. State what is attached. No claims about approval, no extra promises.`
    );
    return { text: value.text.slice(0, 500), source: "gemini" };
  } catch {
    return { text: template, source: "template" };
  }
}
