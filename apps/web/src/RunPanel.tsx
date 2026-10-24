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

// Shows a TinyFish run: its live browser view when the agent provides one, and its progress.
// A run that stopped for a step only the caregiver can do (like an OTP) is shown as a handoff.
export function RunPanel({ run, title }: { run: Run; title: string }) {
  const portalUrl = usePortalUrl();
  const running = run.status === "RUNNING";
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

  return (
    <div className={`run run-${run.status.toLowerCase()}`}>
      <p className="run-title">
        {running && <span className="spinner" aria-hidden />}
        {title}
        <span className="run-status">{running ? "working…" : run.status === "COMPLETED" ? "done" : "failed"}</span>
      </p>
      {running && run.streaming_url && (
        <iframe className="live-view" src={run.streaming_url} title="Live view of the TinyFish browser" />
      )}
      {run.progress.length > 0 && (
        <ol className="run-progress">
          {run.progress.map((p, i) => <li key={i}>{p}</li>)}
        </ol>
      )}
      {run.error && <p className="error">{run.error}</p>}
    </div>
  );
}
