// Minimal Gemini client (REST, no SDK). Reads PDFs and images directly.

export interface LlmFile {
  name: string;
  mime: string;
  b64: string;
}

export function llmAvailable() {
  return Boolean(process.env.GEMINI_API_KEY);
}

export async function geminiJson(prompt: string, files: LlmFile[], signal?: AbortSignal): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const parts: Record<string, unknown>[] = [{ text: prompt }];
  files.forEach((f, i) => {
    parts.push({ text: `\n--- FILE ${i + 1}: "${f.name}" ---` });
    parts.push({ inline_data: { mime_type: f.mime, data: f.b64 } });
  });

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
    signal,
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  return JSON.parse(cleaned);
}
