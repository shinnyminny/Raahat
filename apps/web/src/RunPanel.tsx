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

// Shows a TinyFish run: what it is doing right now in words, its live browser view when the agent
// provides one (expandable to full size), and the steps so far. A run that stopped for a step only
// the caregiver can do (like an OTP) is shown as a handoff.
export function RunPanel({ run, title }: { run: Run; title: string }) {
  const portalUrl = usePortalUrl();
  const running = run.status === "RUNNING";
  const elapsed = useElapsed(run.created_at, running);
  const [expanded, setExpanded] = useState(false);
  const handoff = run.error?.startsWith(HANDOFF) ? run.error.slice(HANDOFF.length).trim() : null;
  const current = run.progress.at(-1) ?? "Starting…";

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [expanded]);
  useEffect(() => {
    if (!running) setExpanded(false);
  }, [running]);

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

  const caption = (
    <div className="live-caption" aria-live="polite">
      <span className="live-dot" aria-hidden />
      <span className="live-label">Live</span>
      <span className="live-step">
        <span className="live-step-no">Step {Math.max(1, run.progress.length)}</span> {current}
      </span>
      <span className="live-time">{elapsed}s</span>
    </div>
  );

  return (
    <div className={`run run-${run.status.toLowerCase()}`}>
      <p className="run-title">
        {running && <span className="spinner" aria-hidden />}
        {title}
        <span className="run-status">{running ? "working…" : run.status === "COMPLETED" ? "done" : "failed"}</span>
      </p>
      {running && (
        <div className="live">
          {caption}
          {run.streaming_url ? (
            <div className="live-frame">
              {!expanded && <iframe src={run.streaming_url} title="Live view of the TinyFish browser" tabIndex={-1} />}
              <button type="button" className="live-expand" onClick={() => setExpanded(true)}>Watch full size</button>
            </div>
          ) : (
            <div className="live-placeholder">
              <span className="spinner" aria-hidden /> {run.progress.length ? "TinyFish is working in a secure browser" : "Starting a secure browser…"}
            </div>
          )}
        </div>
      )}
      {running && expanded && run.streaming_url && (
        <div className="live-overlay" role="dialog" aria-label="Live view of the TinyFish browser" onClick={() => setExpanded(false)}>
          <div className="live-overlay-inner" onClick={(e) => e.stopPropagation()}>
            <div className="live-overlay-head">
              {caption}
              <button type="button" className="button-small" onClick={() => setExpanded(false)}>Close</button>
            </div>
            <iframe src={run.streaming_url} title="Live view of the TinyFish browser, full size" />
          </div>
        </div>
      )}
      {run.progress.length > 0 && (
        running ? (
          <details className="run-steps">
            <summary>All steps so far ({run.progress.length})</summary>
            <ol className="run-progress">{run.progress.map((p, i) => <li key={i}>{p}</li>)}</ol>
          </details>
        ) : (
          <ol className="run-progress">{run.progress.map((p, i) => <li key={i}>{p}</li>)}</ol>
        )
      )}
      {run.error && <p className="error">{run.error}</p>}
    </div>
  );
}
