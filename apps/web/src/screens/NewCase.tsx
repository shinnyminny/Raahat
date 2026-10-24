import { useEffect, useState, type FormEvent } from "react";
import { api, type PortalQuery, type Run } from "../api";
import { RunPanel } from "../RunPanel";
import { navigate } from "../router";

export function NewCase() {
  const [claimId, setClaimId] = useState("");
  const [queryText, setQueryText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchRun, setFetchRun] = useState<Run<PortalQuery> | null>(null);
  const [fetched, setFetched] = useState<{ runId: string; query: PortalQuery } | null>(null);

  // Poll the TinyFish run that reads the query from the insurer portal.
  useEffect(() => {
    if (!fetchRun || fetchRun.status !== "RUNNING") return;
    const t = setInterval(async () => {
      try {
        const r = await api.getRun<PortalQuery>(fetchRun.id);
        setFetchRun(r);
        if (r.status === "COMPLETED" && r.result) {
          setFetched({ runId: r.id, query: r.result });
          setQueryText(r.result.queryText);
        }
      } catch (err) {
        setError((err as Error).message);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [fetchRun]);

  async function fetchFromInsurer() {
    setError(null);
    setFetched(null);
    try {
      const { runId } = await api.fetchQuery(claimId);
      setFetchRun(await api.getRun<PortalQuery>(runId));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const c = await api.createCase(claimId, queryText, fetched?.query.queryId, fetched?.runId);
      if (files.length) await api.uploadDocuments(c.id, files);
      await api.understand(c.id);
      await api.match(c.id);
      navigate(`/cases/${c.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const fetching = fetchRun?.status === "RUNNING";

  return (
    <div className="narrow">
      <a href="#/" className="back">&larr; All cases</a>
      <h1>Start a case</h1>
      <p className="lede">Three things, and Raahat takes it from there.</p>
      <form onSubmit={onSubmit} className="steps-form">
        <section className="panel form-step">
          <h2 id="step-claim"><span className="step-no" aria-hidden>1</span> Your claim number</h2>
          <p id="claim-hint" className="hint">As shown on the insurer's letter or website</p>
          <div className="inline-row">
            <input id="claimId" aria-labelledby="step-claim" aria-describedby="claim-hint" className="mono" value={claimId} onChange={(e) => setClaimId(e.target.value)} placeholder="CLM-DEMO-RH-001" required />
            <button type="button" className="button-secondary" disabled={!claimId.trim() || fetching} onClick={fetchFromInsurer}>
              {fetching ? "Reading…" : "Read it from the insurer's website"}
            </button>
          </div>
          {fetchRun && fetchRun.status !== "COMPLETED" && <RunPanel run={fetchRun} title="TinyFish is reading your claim on the insurer's website" />}
        </section>

        <section className="panel form-step">
          <h2 id="step-query"><span className="step-no" aria-hidden>2</span> What the insurer is asking for</h2>
          {fetched ? (
            <p className="fetched">
              Read word for word from the insurer's website: query <span className="mono">{fetched.query.queryId}</span>, "{fetched.query.queryStatus}"
              {fetched.query.dueBy && <>, respond by {fetched.query.dueBy}</>}.
            </p>
          ) : (
            <p id="query-hint" className="hint">Paste the request exactly as written, or read it from the website above</p>
          )}
          <textarea
            id="queryText"
            aria-labelledby="step-query"
            aria-describedby="query-hint"
            rows={5}
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Please submit the itemised final hospital bill…"
            required
          />
        </section>

        <section className="panel form-step">
          <h2 id="step-docs"><span className="step-no" aria-hidden>3</span> Documents you already have</h2>
          <p id="docs-hint" className="hint">Bills, receipts, discharge summary. PDF or photos. You can add more later.</p>
          <input id="documents" aria-labelledby="step-docs" aria-describedby="docs-hint" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
          {files.length > 0 && (
            <ul className="chosen-files">
              {files.map((f) => <li key={f.name}>{f.name}</li>)}
            </ul>
          )}
        </section>

        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="button-large" disabled={busy || fetching || !claimId.trim() || !queryText.trim()}>
          {busy ? "Reading your request and documents…" : "Explain this request"}
        </button>
      </form>
    </div>
  );
}
