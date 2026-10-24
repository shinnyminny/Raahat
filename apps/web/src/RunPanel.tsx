import type { Run } from "./api";

// Shows a TinyFish run: its live browser view when the agent provides one, and its progress.
export function RunPanel({ run, title }: { run: Run; title: string }) {
  const running = run.status === "RUNNING";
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
