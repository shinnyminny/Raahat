// Gemini client: one helper that asks for JSON matching a schema. Tries each model in turn
// with a per-call timeout, because individual models are sometimes overloaded or retired.
import { GoogleGenAI, type Schema } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

export const geminiModels = (process.env.GEMINI_MODEL || "gemini-3-flash-preview,gemini-flash-lite-latest")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 20_000;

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
      errors.push(`${model}: ${(err as Error).message.slice(0, 200)}`);
    }
  }
  throw new Error(errors.join(" | "));
}
