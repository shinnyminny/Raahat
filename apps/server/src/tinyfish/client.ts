// Minimal TinyFish REST client: Agent runs and Browser sessions.
// Docs: https://docs.tinyfish.ai
const AGENT = "https://agent.tinyfish.ai/v1";
const BROWSER = "https://api.browser.tinyfish.ai";

export const tinyfishEnabled = () => Boolean(process.env.TINYFISH_API_KEY);

export class TinyFishError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const RETRYABLE = new Set([429, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

async function call<T>(url: string, init: RequestInit = {}, timeoutMs = 90_000): Promise<T> {
  const key = process.env.TINYFISH_API_KEY;
  if (!key) throw new TinyFishError(0, "TINYFISH_API_KEY is not set");
  let res: Response;
  for (let attempt = 1; ; attempt++) {
    res = await fetch(url, {
      ...init,
      headers: { "X-API-Key": key, "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!RETRYABLE.has(res.status) || attempt === MAX_ATTEMPTS) break;
    // Rate limited or a gateway hiccup: wait as told (or back off) and try again.
    const retryAfter = Number(res.headers.get("retry-after"));
    await new Promise((r) => setTimeout(r, (retryAfter > 0 ? Math.min(retryAfter, 30) : 2 * attempt) * 1000));
  }
  const text = await res.text();
  let body: { error?: { message?: string } } & Record<string, unknown>;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new TinyFishError(res.status, `TinyFish returned a non-JSON response (${res.status})`);
  }
  if (!res.ok) throw new TinyFishError(res.status, body?.error?.message || `TinyFish ${res.status}`);
  return body as T;
}

const post = <T>(url: string, data: unknown, timeoutMs?: number) =>
  call<T>(url, { method: "POST", body: JSON.stringify(data) }, timeoutMs);

// ---- Agent runs -------------------------------------------------------------

export interface AgentRunRequest {
  url: string;
  goal: string;
  output_schema?: object;
}

export interface AgentRun {
  run_id: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  result: unknown;
  error: { code?: string; message?: string } | null;
  streaming_url: string | null;
  num_of_steps?: number;
  steps?: { action?: string; status?: string }[];
}

export async function startAgentRun(req: AgentRunRequest): Promise<string> {
  const body = await post<{ run_id: string; error: { message: string } | null }>(`${AGENT}/automation/run-async`, req);
  if (body.error) throw new TinyFishError(0, body.error.message);
  return body.run_id;
}

export const getAgentRun = (runId: string) => call<AgentRun>(`${AGENT}/runs/${runId}`, {}, 30_000);

// ---- Browser sessions -------------------------------------------------------

export interface BrowserSession {
  session_id: string;
  cdp_url: string;
  base_url: string;
}

export const createBrowserSession = (url: string, timeoutSeconds = 300) =>
  post<BrowserSession>(BROWSER, { url, timeout_seconds: timeoutSeconds });

export async function deleteBrowserSession(sessionId: string) {
  await call(`${BROWSER}/${sessionId}`, { method: "DELETE" }, 30_000).catch(() => undefined);
}
