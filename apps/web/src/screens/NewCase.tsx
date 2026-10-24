import { useState, type FormEvent } from "react";
import { api } from "../api";
import { navigate } from "../router";

export function NewCase() {
  const [claimId, setClaimId] = useState("");
  const [queryText, setQueryText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const c = await api.createCase(claimId, queryText);
      if (files.length) await api.uploadDocuments(c.id, files);
      await api.understand(c.id);
      await api.match(c.id);
      navigate(`/cases/${c.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Start a case</h1>
      <p className="muted">Paste the insurer's request exactly as they wrote it, and add the documents you already have.</p>
      <form className="card form" onSubmit={onSubmit}>
        <label htmlFor="claimId">Claim number</label>
        <input id="claimId" value={claimId} onChange={(e) => setClaimId(e.target.value)} placeholder="e.g. CLM-DEMO-RH-001" required />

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
        <button type="submit" disabled={busy}>{busy ? "Reading your request…" : "Explain this request"}</button>
      </form>
    </>
  );
}
