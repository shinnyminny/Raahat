import { useEffect, useState } from "react";
import type { Run } from "./api";

const HANDOFF = "HANDOFF:";

let portalUrlPromise: Promise<string | null> | null = null;
function usePortalUrl() {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    portalUrlPromise ??= fetch("/api/config").then((r) => r.json()).then((c) => c.portalUrl).catch(() => null);
    portalUrlPromise.then(setUrl);
  }, []);
  return url;
}

// Seconds since the run started, ticking while it runs.
function useElapsed(since: string, running: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return Math.max(0, Math.round((now - new Date(since).getTime()) / 1000));
}

// Shows a TinyFish run as a small status line: TinyFish works in the background, and the
// caregiver sees what it is doing now and for how long. A run that stopped for a step only
// the caregiver can do (like an OTP) is shown as a handoff.
export function RunPanel({ run, title }: { run: Run; title: string }) {
  const portalUrl = usePortalUrl();
  const running = run.status === "RUNNING";
  const elapsed = useElapsed(run.created_at, running);
  const handoff = run.error?.startsWith(HANDOFF) ? run.error.slice(HANDOFF.length).trim() : null;

  if (handoff) {
    return (
      <div className="run run-handoff">
        <p className="run-title">Your turn: Raahat stopped before signing in</p>
        <p>{handoff}</p>
        <p className="muted">
          Open the insurer's website, sign in with the OTP on your phone, and do this step there. Then come back and record
          what the insurer shows.
        </p>
        {portalUrl && (
          <a className="button" href={portalUrl} target="_blank" rel="noreferrer">Open the insurer's website</a>
        )}
      </div>
    );
  }

  if (running) {
    return (
      <div className="run run-running" role="status" aria-live="polite">
        <span className="spinner" aria-hidden />
        <div className="run-now">
          <p className="run-title">{title}</p>
          <p className="run-step">{run.progress.at(-1) ?? "Starting TinyFish…"}</p>
        </div>
        <span className="run-time">{elapsed}s</span>
      </div>
    );
  }

  return (
    <div className={`run run-${run.status.toLowerCase()}`}>
      <p className="run-title">
        {title}
        <span className="run-status">{run.status === "COMPLETED" ? "done" : "failed"}</span>
      </p>
      {run.error && <p className="error">{run.error}</p>}
    </div>
  );
}
