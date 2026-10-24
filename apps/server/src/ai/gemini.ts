// Gemini client: one helper that asks for JSON matching a schema. Tries each model in turn
// with a per-call timeout, because individual models are sometimes overloaded or retired.
import { GoogleGenAI, type Schema } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

export const geminiModels = (process.env.GEMINI_MODEL || "gemini-3-flash-preview,gemini-flash-lite-latest,gemini-3.1-flash-lite")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 20_000;
const QUOTA_COOLDOWN_MS = 60_000;

// Models that recently answered "quota exceeded" are skipped for a minute instead of being
// called (and failing) on every request.
const coolingUntil = new Map<string, number>();
const status = (err: unknown) => Number(/"code":\s*(\d{3})/.exec((err as Error).message)?.[1] ?? 0);

export const geminiEnabled = () => ai !== null;

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

export async function generateJson<T>(
  parts: Part[],
  schema: Schema,
  systemInstruction: string
): Promise<{ value: T; model: string }> {
  if (!ai) throw new Error("GEMINI_API_KEY is not set");
  const errors: string[] = [];
  for (const model of geminiModels) {
    if ((coolingUntil.get(model) ?? 0) > Date.now()) {
      errors.push(`${model}: skipped (quota exceeded recently)`);
      continue;
    }
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: schema,
            temperature: 0,
            httpOptions: { timeout: TIMEOUT_MS },
          },
        });
        if (!res.text) throw new Error("empty response");
        return { value: JSON.parse(res.text) as T, model };
      } catch (err) {
        const code = status(err);
        if (code === 429) coolingUntil.set(model, Date.now() + QUOTA_COOLDOWN_MS);
        // A momentary overload (503) is worth one more try on the same model.
        if (code === 503 && attempt === 1) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        errors.push(`${model}: ${(err as Error).message.slice(0, 200)}`);
        break;
      }
    }
  }
  throw new Error(errors.join(" | "));
}
