import { classify, TAXONOMY } from "./taxonomy";
import { geminiJson, type LlmFile } from "./llm";
import type { Analysis, MatchStatus, PortalQuery, Requirement } from "./types";

// ---------- LLM analysis ----------

function buildPrompt(q: PortalQuery, fileNames: string[]) {
  const hints = TAXONOMY.map((t) => `- ${t.key}: ${t.plain} Issued by: ${t.who}. How to get it: ${t.how_to_get}`).join("\n");
  return `You help an Indian family member respond to a health insurer's document query on a hospitalisation reimbursement claim.

INSURER QUERY
Claim: ${q.claim_number}${q.patient_name ? `, patient ${q.patient_name}` : ""}${q.hospital ? `, hospital ${q.hospital}` : ""}${q.admission_dates ? `, stay ${q.admission_dates}` : ""}
Query ${q.query_id}: ${q.query_text}
Requirements (code: insurer wording):
${q.items.map((i) => `- ${i.code}: ${i.label}`).join("\n")}

DOCUMENTS THE FAMILY HAS (attached after this text, in this order):
${fileNames.map((n, i) => `${i + 1}. ${n}`).join("\n")}

BACKGROUND ON COMMON REQUIREMENTS
${hints}

TASK
Read every attached document carefully (all pages). For each requirement decide whether the family's documents satisfy it.
- "matched": a document fully satisfies it.
- "partial": something relevant exists but is incomplete (for example a pharmacy bill without its prescription). Say exactly what is missing in "gap", quoting bill numbers or dates you can see.
- "missing": nothing they have satisfies it. A discharge summary is NOT indoor case papers.
Never invent a document or suggest creating or altering one. Missing items must be obtained from whoever genuinely issues them.
List documents that answer no requirement in "unused_files".
If anything is missing or partial and the hospital must issue it, draft a short, polite request to the right hospital department that names the patient, dates and exactly what is needed.
In "cannot_fix" list anything in the query that paperwork cannot solve (for example a policy exclusion or waiting period). Leave it empty if none.

Respond with JSON only, exactly this shape:
{
 "summary": "2-3 plain English sentences for a stressed family member: what the insurer wants and what is left to do",
 "summary_hi": "the same in simple Hindi (Devanagari)",
 "requirements": [{"item_code": "...", "item_label": "...", "plain_meaning": "one sentence, no jargon", "who_issues": "...", "status": "matched|partial|missing", "matched_files": [{"file": "exact file name from the list", "why": "short reason, mention page or bill number"}], "gap": "only if partial or missing"}],
 "unused_files": [{"file": "...", "note": "..."}],
 "hospital_request": {"to": "...", "subject": "...", "message": "..."} or null,
 "cannot_fix": []
}`;
}

function coerce(raw: unknown, q: PortalQuery, fileNames: string[]): Analysis {
  const r = (raw ?? {}) as Record<string, unknown>;
  const names = new Set(fileNames);
  const reqsIn = Array.isArray(r.requirements) ? (r.requirements as Record<string, unknown>[]) : [];
  const requirements: Requirement[] = q.items.map((it) => {
    const m = reqsIn.find((x) => String(x.item_code || "").toUpperCase() === it.code.toUpperCase()) ?? {};
    const t = classify(it.label);
    const matched = (Array.isArray(m.matched_files) ? (m.matched_files as Record<string, unknown>[]) : [])
      .map((f) => ({ file: String(f.file || ""), why: String(f.why || "") }))
      .filter((f) => names.has(f.file));
    let status = (["matched", "partial", "missing"].includes(String(m.status)) ? m.status : "missing") as MatchStatus;
    if (status === "matched" && !matched.length) status = "missing";
    return {
      item_code: it.code,
      item_label: it.label,
      plain_meaning: String(m.plain_meaning || t?.plain || it.label),
      who_issues: String(m.who_issues || t?.who || "Hospital"),
      status,
      matched_files: matched,
      gap: m.gap ? String(m.gap) : undefined,
    };
  });
  const hr = r.hospital_request as Record<string, unknown> | null | undefined;
  return {
    source: "llm",
    summary: String(r.summary || ""),
    summary_hi: r.summary_hi ? String(r.summary_hi) : undefined,
    requirements,
    unused_files: (Array.isArray(r.unused_files) ? (r.unused_files as Record<string, unknown>[]) : [])
      .map((u) => ({ file: String(u.file || ""), note: String(u.note || "") }))
      .filter((u) => names.has(u.file)),
    hospital_request:
      hr && hr.message ? { to: String(hr.to || ""), subject: String(hr.subject || ""), message: String(hr.message) } : undefined,
    cannot_fix: Array.isArray(r.cannot_fix) ? (r.cannot_fix as unknown[]).map(String).filter(Boolean) : [],
    ready_to_submit: requirements.every((x) => x.status === "matched"),
  };
}

export async function analyzeWithLlm(q: PortalQuery, files: LlmFile[]): Promise<Analysis> {
  const names = files.map((f) => f.name);
  const raw = await geminiJson(buildPrompt(q, names), files, AbortSignal.timeout(90_000));
  return coerce(raw, q, names);
}

// ---------- Demo-mode analysis (no model key, or model failure) ----------
// Works on the bundled sample claim packet by reading file names only.

export function analyzeDemo(q: PortalQuery, fileNames: string[]): Analysis {
  const has = (re: RegExp) => fileNames.filter((n) => re.test(n.toLowerCase()));
  const used = new Set<string>();
  const requirements: Requirement[] = q.items.map((it) => {
    const t = classify(it.label);
    const base = {
      item_code: it.code,
      item_label: it.label,
      plain_meaning: t?.plain ?? it.label,
      who_issues: t?.who ?? "Hospital",
    };
    const take = (files: string[], why: string) => {
      files.forEach((f) => used.add(f));
      return files.map((f) => ({ file: f, why }));
    };
    const key = /2207/.test(it.label) ? "RX2207" : t?.key;
    switch (key) {
      case "ICP": {
        const f = has(/indoor|case.?paper|icp/);
        return f.length
          ? { ...base, status: "matched" as const, matched_files: take(f, "Certified indoor case papers with progress notes and nursing chart") }
          : { ...base, status: "missing" as const, matched_files: [], gap: "Not in your papers. The discharge summary does not count. Request a certified copy from the hospital's medical records department." };
      }
      case "RX2207": {
        const f = has(/2207/);
        return f.length
          ? { ...base, status: "matched" as const, matched_files: take(f, "Duplicate prescription issued for bill PH-2207") }
          : { ...base, status: "missing" as const, matched_files: [], gap: "Still not in your papers. Ask the hospital pharmacy or Dr. Mehra for a duplicate prescription for bill PH-2207 (09 Oct)." };
      }
      case "PHRX": {
        const bills = has(/pharmacy/);
        const rx = has(/prescription/);
        if (!bills.length) return { ...base, status: "missing" as const, matched_files: [], gap: "No pharmacy bills found." };
        const files = take([...bills, ...rx], "Pharmacy bills PH-2201, PH-2207, PH-2215 and the prescriptions you have");
        if (rx.some((n) => /2207/.test(n)))
          return { ...base, status: "matched" as const, matched_files: files };
        return {
          ...base,
          status: "partial" as const,
          matched_files: files,
          gap: "Bill PH-2207 (09 Oct, ₹4,816) has no matching prescription. Your prescriptions cover only PH-2201 and PH-2215.",
        };
      }
      case "FCP": {
        const f = has(/opd|consult/);
        return f.length
          ? { ...base, status: "matched" as const, matched_files: take(f, "OPD paper dated 07 Oct where the doctor advised admission") }
          : { ...base, status: "missing" as const, matched_files: [], gap: "No OPD or first consultation paper found." };
      }
      case "CHQ": {
        const f = has(/cheque|check/);
        return f.length
          ? { ...base, status: "matched" as const, matched_files: take(f, "Cancelled cheque with Sunita Verma's name printed") }
          : { ...base, status: "missing" as const, matched_files: [], gap: "No cancelled cheque found." };
      }
      default: {
        const f = t ? fileNames.filter((n) => t.matches.test(n)) : [];
        return f.length
          ? { ...base, status: "matched" as const, matched_files: take(f, "File name matches this requirement") }
          : { ...base, status: "missing" as const, matched_files: [], gap: "Nothing in your papers matches this requirement." };
      }
    }
  });

  const unused = fileNames
    .filter((n) => !used.has(n))
    .map((n) => ({
      file: n,
      note: /discharge|final.?bill|lab/.test(n.toLowerCase())
        ? "Not asked for in this query. The insurer already has it from the original claim."
        : "Not needed for this query.",
    }));

  const needHospital = requirements.filter((r) => r.status !== "matched");
  const patient = q.patient_name || "Rakesh Verma";
  const hospital = q.hospital || "the hospital";
  const lines = needHospital.map((r) =>
    r.item_code === "ICP" ? "• Certified copy of the complete indoor case papers, including doctor's progress notes and nursing / treatment chart"
    : r.item_code === "PHRX" || r.item_code === "RX2207" ? "• Duplicate prescription for pharmacy bill no. PH-2207 dated 09-Oct-2026"
    : `• ${r.item_label}`,
  );

  const summary = needHospital.length
    ? `The insurer wants ${q.items.length} things before it can process the claim. You already have ${requirements.filter((r) => r.status === "matched").length} of them. ${needHospital.length === 1 ? "One thing has" : `${needHospital.length} things have`} to come from the hospital – the request below is ready to send.`
    : "You now have everything the insurer asked for. Review the documents and approve the response to submit it.";
  const summary_hi = needHospital.length
    ? `बीमा कंपनी ने ${q.items.length} दस्तावेज़ माँगे हैं। इनमें से ${requirements.filter((r) => r.status === "matched").length} आपके पास हैं। बाकी अस्पताल से लेने होंगे – नीचे अनुरोध तैयार है।`
    : "बीमा कंपनी ने जो माँगा था, वह सब आपके पास है। दस्तावेज़ देखकर जवाब भेजने की मंज़ूरी दें।";

  return {
    source: "demo",
    summary,
    summary_hi,
    requirements,
    unused_files: unused,
    hospital_request: needHospital.length
      ? {
          to: `Medical Records Department, ${hospital}`,
          subject: `Request for documents – ${patient}, insurance claim ${q.claim_number}`,
          message: `Dear Sir/Madam,

My father ${patient} was admitted at ${hospital}${q.admission_dates ? ` from ${q.admission_dates}` : " from 08 to 11 October 2026"}. His insurer has raised a query on reimbursement claim ${q.claim_number} and needs the following documents from the hospital:

${lines.join("\n")}

Please let me know the fee and when I can collect them, or if they can be shared by email. I can bring the patient's ID and the discharge summary.

Thank you,
Sunita Verma`,
        }
      : undefined,
    cannot_fix: [],
    ready_to_submit: needHospital.length === 0,
  };
}
