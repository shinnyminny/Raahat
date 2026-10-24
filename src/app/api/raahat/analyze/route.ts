import { NextResponse } from "next/server";
import { analyzeDemo, analyzeWithLlm } from "@/lib/raahat/analysis";
import { llmAvailable } from "@/lib/raahat/llm";
import { classify } from "@/lib/raahat/taxonomy";
import { tinyfishConfigured, webSearch } from "@/lib/raahat/tinyfish";
import type { Analysis, PortalQuery } from "@/lib/raahat/types";

export const maxDuration = 120;

const SEARCH_TERMS: Record<string, string> = {
  ICP: "what are indoor case papers health insurance claim India",
  PHRX: "pharmacy bills with prescriptions health insurance reimbursement claim India",
  FCP: "first consultation paper health insurance claim India",
  CHQ: "cancelled cheque health insurance claim reimbursement NEFT India",
  LAB: "investigation reports health insurance claim document India",
};

async function references(a: Analysis) {
  if (!tinyfishConfigured()) return [];
  const pending = a.requirements.filter((r) => r.status !== "matched");
  const out = await Promise.all(
    pending.map(async (r) => {
      const key = /2207/.test(r.item_label) ? "PHRX" : classify(r.item_label)?.key;
      const q = (key && SEARCH_TERMS[key]) || `${r.item_label} health insurance claim India`;
      try {
        const res = await webSearch(q);
        const hit = res.find((x) => !/youtube|facebook|instagram|quora/.test(x.url));
        return hit ? { item_code: r.item_code, title: hit.title, url: hit.url } : null;
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is NonNullable<typeof x> => Boolean(x));
}

export async function POST(req: Request) {
  const form = await req.formData();
  let query: PortalQuery;
  try {
    query = JSON.parse(String(form.get("query") || ""));
  } catch {
    return NextResponse.json({ error: "Missing the insurer query. Read it from the portal first." }, { status: 400 });
  }
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (!files.length) return NextResponse.json({ error: "Add at least one document." }, { status: 400 });

  let analysis: Analysis;
  let note: string | undefined;
  if (llmAvailable()) {
    try {
      const llmFiles = await Promise.all(
        files.map(async (f) => ({
          name: f.name,
          mime: f.type || (f.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg"),
          b64: Buffer.from(await f.arrayBuffer()).toString("base64"),
        })),
      );
      analysis = await analyzeWithLlm(query, llmFiles);
    } catch (e) {
      note = `Document reading failed (${e instanceof Error ? e.message.slice(0, 120) : "error"}). Showing the demo analysis instead.`;
      analysis = analyzeDemo(query, files.map((f) => f.name));
    }
  } else {
    note = "No GEMINI_API_KEY set, so this analysis matches files by name (demo mode).";
    analysis = analyzeDemo(query, files.map((f) => f.name));
  }
  analysis.references = await references(analysis);
  return NextResponse.json({ analysis, note });
}
