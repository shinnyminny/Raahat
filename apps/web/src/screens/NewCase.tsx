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
    <>
      <h1>Start a case</h1>
      <p className="muted">Enter the claim number. Raahat can read the insurer's request from their website, or you can paste it exactly as written.</p>
      <form className="card form" onSubmit={onSubmit}>
        <label htmlFor="claimId">Claim number</label>
        <div className="inline-row">
          <input id="claimId" value={claimId} onChange={(e) => setClaimId(e.target.value)} placeholder="e.g. CLM-DEMO-RH-001" required />
          <button type="button" className="button-secondary" disabled={!claimId.trim() || fetching} onClick={fetchFromInsurer}>
            {fetching ? "Reading…" : "Fetch from insurer"}
          </button>
        </div>

        {fetchRun && fetchRun.status !== "COMPLETED" && <RunPanel run={fetchRun} title="TinyFish is reading your claim on the insurer's website" />}
        {fetched && (
          <p className="fetched">
            Read from the insurer's website: query {fetched.query.queryId}, status "{fetched.query.queryStatus}"
            {fetched.query.dueBy && <>, respond by {fetched.query.dueBy}</>}.
          </p>
        )}

        <label htmlFor="queryText">Insurer's request</label>
        <textarea
          id="queryText"
          rows={5}
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Please submit the itemised final hospital bill…"
          required
        />

        <label htmlFor="documents">Documents you have (bills, receipts, discharge summary)</label>
        <input id="documents" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        {files.length > 0 && (
          <ul className="file-list">
            {files.map((f) => <li key={f.name}>{f.name}</li>)}
          </ul>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy || fetching}>{busy ? "Reading your request and documents…" : "Explain this request"}</button>
      </form>
    </>
  );
}
