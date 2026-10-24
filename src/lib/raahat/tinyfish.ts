// TinyFish REST client: Agent (SSE), Browser, Fetch and Search.
// Docs: https://docs.tinyfish.ai

const AGENT = "https://agent.tinyfish.ai";
const BROWSER = "https://api.browser.tinyfish.ai";
const FETCH = "https://api.fetch.tinyfish.ai";
const SEARCH = "https://api.search.tinyfish.ai";

function key() {
  const k = process.env.TINYFISH_API_KEY;
  if (!k) throw new Error("TINYFISH_API_KEY is not set. Add it to .env.local (local) or the Vercel project settings.");
  return k;
}

export interface AgentEvent {
  type: "STARTED" | "STREAMING_URL" | "PROGRESS" | "COMPLETE" | "HEARTBEAT" | string;
  run_id?: string;
  streaming_url?: string;
  purpose?: string;
  status?: "COMPLETED" | "FAILED" | "CANCELLED";
  result?: unknown;
  error?: string;
  help_message?: string;
}

export async function* agentStream(body: {
  url: string;
  goal: string;
  output_schema?: Record<string, unknown>;
  browser_profile?: "lite" | "stealth";
  max_steps?: number;
}): AsyncGenerator<AgentEvent> {
  const res = await fetch(`${AGENT}/v1/automation/run-sse`, {
    method: "POST",
    headers: { "X-API-Key": key(), "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify({
      url: body.url,
      goal: body.goal,
      browser_profile: body.browser_profile ?? "lite",
      output_schema: body.output_schema,
      api_integration: "raahat",
      agent_config: { max_steps: body.max_steps ?? 60, max_duration_seconds: 240 },
    }),
  });
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => "");
    throw new Error(`TinyFish agent ${res.status}: ${t.slice(0, 300)}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = chunk
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      try {
        yield JSON.parse(data) as AgentEvent;
      } catch {
        /* ignore partial or non-JSON frames */
      }
    }
  }
}

export async function createBrowserSession(url?: string) {
  const res = await fetch(BROWSER, {
    method: "POST",
    headers: { "X-API-Key": key(), "content-type": "application/json" },
    body: JSON.stringify({ ...(url ? { url } : {}), timeout_seconds: 300 }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`TinyFish browser ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as { session_id: string; cdp_url: string; base_url: string };
}

export async function closeBrowserSession(id: string) {
  await fetch(`${BROWSER}/${id}`, { method: "DELETE", headers: { "X-API-Key": key() } }).catch(() => {});
}

export async function fetchPage(url: string) {
  const res = await fetch(FETCH, {
    method: "POST",
    headers: { "X-API-Key": key(), "content-type": "application/json" },
    body: JSON.stringify({ urls: [url], format: "markdown", ttl: 0 }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`TinyFish fetch ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    results?: { url: string; text?: string; title?: string }[];
    errors?: { url?: string; error?: string; message?: string }[];
  };
  const r = data.results?.[0];
  if (!r?.text) throw new Error(`TinyFish fetch returned no content${data.errors?.length ? `: ${JSON.stringify(data.errors[0])}` : ""}`);
  return r.text;
}

export async function webSearch(query: string) {
  const u = new URL(SEARCH);
  u.searchParams.set("query", query);
  u.searchParams.set("location", "IN");
  u.searchParams.set("language", "en");
  const res = await fetch(u, { headers: { "X-API-Key": key() }, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`TinyFish search ${res.status}`);
  const data = (await res.json()) as { results?: { title: string; url: string; snippet?: string }[] };
  return data.results ?? [];
}

export function tinyfishConfigured() {
  return Boolean(process.env.TINYFISH_API_KEY);
}
