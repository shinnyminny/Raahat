// Tracks long-running TinyFish work in the runs table so the UI can poll progress and a
// live-view URL, and so results are applied even if nobody is watching.
import crypto from "node:crypto";
import { db } from "../db.js";
import { getAgentRun, startAgentRun, type AgentRunRequest } from "./client.js";
import { agentSignInUrl, HandoffRequired, type Site } from "./portal.js";

const siteName = (site: Site) => (site === "hospital" ? "hospital's records website" : "insurer's website");
const signInHandoff = (site: Site) =>
  new HandoffRequired(`The ${siteName(site)} asked for a sign-in Raahat can't complete (for example an OTP sent to your mobile).`);

export type RunKind =
  | "read_query" | "read_requirements" | "read_patient" | "fetch_hospital" | "submit" | "check_status" | "guidance";

export interface RunRow {
  id: string;
  case_id: string | null;
  kind: RunKind;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  tinyfish_run_id: string | null;
  streaming_url: string | null;
  progress: string;
  result: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

const now = () => new Date().toISOString();

export const getRun = (id: string) => db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as RunRow | undefined;

export const latestRun = (caseId: string, kind: RunKind) =>
  db.prepare("SELECT * FROM runs WHERE case_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1").get(caseId, kind) as RunRow | undefined;

export const presentRun = (r: RunRow) => ({
  ...r,
  progress: JSON.parse(r.progress) as string[],
  result: r.result ? JSON.parse(r.result) : null,
});

function update(id: string, fields: Partial<RunRow>) {
  const entries = Object.entries({ ...fields, updated_at: now() });
  db.prepare(`UPDATE runs SET ${entries.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).run(
    ...(entries.map(([, v]) => v ?? null) as (string | null)[]),
    id
  );
}

export function addProgress(id: string, message: string) {
  const run = getRun(id);
  if (!run) return;
  const progress = JSON.parse(run.progress) as string[];
  if (progress.at(-1) !== message) update(id, { progress: JSON.stringify([...progress, message].slice(-12)) });
}

function createRun(kind: RunKind, caseId: string | null): string {
  const id = `run_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    "INSERT INTO runs (id, case_id, kind, status, created_at, updated_at) VALUES (?, ?, ?, 'RUNNING', ?, ?)"
  ).run(id, caseId, kind, now(), now());
  return id;
}

// Runs `work` in the background, recording its outcome. `work` reports progress through
// the callback and returns the result to store; `onDone` applies it (e.g. to a case).
export function startJob<T>(
  kind: RunKind,
  caseId: string | null,
  work: (runId: string, progress: (msg: string) => void) => Promise<T>,
  hooks: { onDone?: (result: T) => void | Promise<void>; onFail?: (error: Error) => void | Promise<void> } = {}
): string {
  const id = createRun(kind, caseId);
  (async () => {
    try {
      const result = await work(id, (msg) => addProgress(id, msg));
      await hooks.onDone?.(result);
      update(id, { status: "COMPLETED", result: JSON.stringify(result) });
    } catch (err) {
      console.error(`TinyFish ${kind} run ${id} failed:`, err);
      update(id, { status: "FAILED", error: (err as Error).message });
      await hooks.onFail?.(err as Error);
    }
  })();
  return id;
}

const POLL_MS = 3000;
const MAX_WAIT_MS = 10 * 60 * 1000;

// Starts a TinyFish Agent run and waits for it, mirroring its live-view URL and step
// descriptions into the runs row. With `portalLogin` (true for the insurer, or the site), the
// run starts from a short-lived signed sign-in link (the request's url is used as the landing
// page) and is retried once with a fresh link if the agent still reports a login page.
export async function runAgent<T extends { loginRequired?: boolean }>(
  runId: string,
  request: AgentRunRequest,
  progress: (msg: string) => void,
  portalLogin: boolean | Site = false
): Promise<T> {
  const site: Site = portalLogin === "hospital" ? "hospital" : "insurer";
  for (let attempt = 0; attempt < 2; attempt++) {
    const req = { ...request };
    if (portalLogin) {
      progress(`Signing in to the ${siteName(site)}${attempt ? " again" : ""}…`);
      const landing = new URL(request.url);
      req.url = agentSignInUrl(landing.pathname + landing.search, site);
    }
    progress("TinyFish agent started");
    const tfRunId = await startAgentRun(req);
    update(runId, { tinyfish_run_id: tfRunId });

    const started = Date.now();
    let pollFailures = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      let run;
      try {
        run = await getAgentRun(tfRunId);
        pollFailures = 0;
      } catch (err) {
        // Status polls occasionally hit a gateway error; the run itself carries on.
        if (++pollFailures >= 5) throw err;
        continue;
      }
      if (run.streaming_url) update(runId, { streaming_url: run.streaming_url });
      const last = run.steps?.filter((s) => s.action).at(-1)?.action;
      if (last) progress(last);
      if (run.status === "FAILED" || run.status === "CANCELLED") {
        throw new Error(run.error?.message || `TinyFish run ${run.status.toLowerCase()}`);
      }
      if (run.status === "COMPLETED") {
        // COMPLETED means the browser worked, not that the goal succeeded.
        const result = run.result as (T & { status?: string; reason?: string }) | null;
        if (!result || result.status === "failure") throw new Error(result?.reason || "The agent could not complete the task");
        if (portalLogin && result.loginRequired && attempt === 0) break; // retry with a fresh login
        if (result.loginRequired) throw signInHandoff(site);
        return result;
      }
      if (Date.now() - started > MAX_WAIT_MS) throw new Error("TinyFish run timed out");
    }
  }
  throw signInHandoff(site);
}
