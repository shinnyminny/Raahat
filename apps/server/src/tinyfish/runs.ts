// Tracks long-running TinyFish work in the runs table so the UI can poll progress and a
// live-view URL, and so results are applied even if nobody is watching.
import crypto from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { store, type RunKind, type RunRow } from "../store.js";
import { getAgentRun, startAgentRun, type AgentRunRequest } from "./client.js";
import { agentSignInUrl, HandoffRequired } from "./portal.js";

const signInHandoff = () =>
  new HandoffRequired("The insurer's website asked for a sign-in Raahat can't complete (for example an OTP sent to your mobile).");

export type { RunKind, RunRow } from "../store.js";

const now = () => new Date().toISOString();

export const getRun = async (id: string) => (await store()).getRun(id);
export const latestRun = async (caseId: string, kind: RunKind) => (await store()).latestRun(caseId, kind);

export const presentRun = (r: RunRow) => ({
  ...r,
  progress: JSON.parse(r.progress) as string[],
  result: r.result ? JSON.parse(r.result) : null,
});

// Writes to one run happen one after another, so progress, the live-view URL and the outcome
// never overwrite each other.
const queues = new Map<string, Promise<unknown>>();
function queued<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).then(fn, fn);
  queues.set(id, next.catch(() => undefined));
  return next;
}

const update = (id: string, fields: Partial<RunRow>) =>
  queued(id, async () => (await store()).updateRun(id, { ...fields, updated_at: now() }));

export function addProgress(id: string, message: string) {
  return queued(id, async () => {
    const run = await getRun(id);
    if (!run) return;
    const progress = JSON.parse(run.progress) as string[];
    if (progress.at(-1) !== message) {
      await (await store()).updateRun(id, { progress: JSON.stringify([...progress, message].slice(-12)), updated_at: now() });
    }
  });
}

async function createRun(kind: RunKind, caseId: string | null): Promise<string> {
  const id = `run_${crypto.randomUUID().slice(0, 8)}`;
  const t = now();
  await (await store()).insertRun({
    id, case_id: caseId, kind, status: "RUNNING", tinyfish_run_id: null, streaming_url: null,
    progress: "[]", result: null, error: null, created_at: t, updated_at: t,
  });
  return id;
}

// Runs `work` in the background, recording its outcome. `work` reports progress through
// the callback and returns the result to store; `onDone` applies it (e.g. to a case).
// When hosted, waitUntil keeps the function alive after the response until the work ends.
export async function startJob<T>(
  kind: RunKind,
  caseId: string | null,
  work: (runId: string, progress: (msg: string) => void) => Promise<T>,
  hooks: { onDone?: (result: T) => void | Promise<void>; onFail?: (error: Error) => void | Promise<void> } = {}
): Promise<string> {
  const id = await createRun(kind, caseId);
  waitUntil((async () => {
    try {
      const result = await work(id, (msg) => void addProgress(id, msg));
      await hooks.onDone?.(result);
      await update(id, { status: "COMPLETED", result: JSON.stringify(result) });
    } catch (err) {
      console.error(`TinyFish ${kind} run ${id} failed:`, err);
      await update(id, { status: "FAILED", error: (err as Error).message });
      await hooks.onFail?.(err as Error);
    } finally {
      queues.delete(id);
    }
  })());
  return id;
}

const POLL_MS = 3000;
const MAX_WAIT_MS = 10 * 60 * 1000;

// Starts a TinyFish Agent run and waits for it, mirroring its live-view URL and step
// descriptions into the runs row. With `portalLogin`, the run starts from a short-lived signed
// sign-in link to the insurer portal (the request's url is used as the landing page) and is
// retried once with a fresh link if the agent still reports a login page.
export async function runAgent<T>(
  runId: string,
  request: AgentRunRequest,
  progress: (msg: string) => void,
  portalLogin = false
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const req = { ...request };
    if (portalLogin) {
      progress(attempt ? "Signing in to the insurer's website again…" : "Signing in to the insurer's website…");
      const landing = new URL(request.url);
      req.url = agentSignInUrl(landing.pathname + landing.search);
    }
    progress("TinyFish agent started");
    const tfRunId = await startAgentRun(req);
    await update(runId, { tinyfish_run_id: tfRunId });
    let stream: string | null = null;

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
      if (run.streaming_url && run.streaming_url !== stream) await update(runId, { streaming_url: (stream = run.streaming_url) });
      const last = run.steps?.filter((s) => s.action).at(-1)?.action;
      if (last) progress(last);
      if (run.status === "FAILED" || run.status === "CANCELLED") {
        throw new Error(run.error?.message || `TinyFish run ${run.status.toLowerCase()}`);
      }
      if (run.status === "COMPLETED") {
        // COMPLETED means the browser worked, not that the goal succeeded.
        const result = run.result as (T & { status?: string; reason?: string; loginRequired?: boolean }) | null;
        if (!result || result.status === "failure") throw new Error(result?.reason || "The agent could not complete the task");
        if (portalLogin && result.loginRequired && attempt === 0) break; // retry with a fresh login
        // Only a run that was meant to sign in can need the caregiver to sign in.
        if (portalLogin && result.loginRequired) throw signInHandoff();
        return result;
      }
      if (Date.now() - started > MAX_WAIT_MS) throw new Error("TinyFish run timed out");
    }
  }
  throw signInHandoff();
}
