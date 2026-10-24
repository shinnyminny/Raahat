import { useEffect, useState, type FormEvent } from "react";
import { api, type CatalogEntry, type PortalRequirements, type Run } from "../api";
import { RunPanel } from "../RunPanel";
import { navigate } from "../router";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function NewCase() {
  const [catalog, setCatalog] = useState<{ insurers: CatalogEntry[]; hospitals: CatalogEntry[] } | null>(null);
  const [insurerId, setInsurerId] = useState("");
  const [hospitalId, setHospitalId] = useState("");
  const [claimId, setClaimId] = useState("");
  const [queryText, setQueryText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readRun, setReadRun] = useState<Run<PortalRequirements> | null>(null);
  const [read, setRead] = useState<{ runId: string; at: string; r: PortalRequirements } | null>(null);

  useEffect(() => {
    api.catalog().then(setCatalog, (e) => setError(e.message));
  }, []);

  // Poll the TinyFish run that reads the claim's requirements from the insurer's website.
  useEffect(() => {
    if (!readRun || readRun.status !== "RUNNING") return;
    const t = setInterval(async () => {
      try {
        const r = await api.getRun<PortalRequirements>(readRun.id);
        setReadRun(r);
        if (r.status === "COMPLETED" && r.result) setRead({ runId: r.id, at: new Date().toISOString(), r: r.result });
      } catch (err) {
        setError((err as Error).message);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [readRun]);

  const insurer = catalog?.insurers.find((i) => i.id === insurerId);
  const hospital = catalog?.hospitals.find((h) => h.id === hospitalId);
  const reading = readRun?.status === "RUNNING";

  async function readRequirements() {
    setError(null);
    setRead(null);
    try {
      const { runId } = await api.readRequirements(claimId.trim(), insurerId);
      setReadRun(await api.getRun<PortalRequirements>(runId));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const c = await api.createCase(read
        ? { claimId: claimId.trim(), fetchRunId: read.runId, insurerId, hospitalId }
        : { claimId: claimId.trim(), queryText, insurerId, hospitalId });
      if (files.length) await api.uploadDocuments(c.id, files);
      await api.understand(c.id);
      await api.match(c.id);
      navigate(`/cases/${c.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const ready = Boolean(claimId.trim() && insurerId && hospitalId) && (read ? read.r.claimNumber.toUpperCase() === claimId.trim().toUpperCase() : !insurer?.live && queryText.trim());

  return (
    <div className="narrow">
      <a href="#/" className="back">&larr; All cases</a>
      <h1>Start a case</h1>
      <p className="lede">Tell Raahat who's involved. TinyFish reads what the insurer needs; you add what you have.</p>
      <form onSubmit={onSubmit} className="steps-form">
        <section className="panel form-step">
          <h2 id="step-claim"><span className="step-no" aria-hidden>1</span> Your claim</h2>
          <div className="pick-grid">
            <div>
              <label htmlFor="insurer">Insurer</label>
              <select id="insurer" required value={insurerId} onChange={(e) => { setInsurerId(e.target.value); setRead(null); setReadRun(null); }}>
                <option value="" disabled>Insurance company</option>
                {catalog?.insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="hospital">Hospital</label>
              <select id="hospital" required value={hospitalId} onChange={(e) => setHospitalId(e.target.value)}>
                <option value="" disabled>Hospital</option>
                {catalog?.hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}{h.city ? `, ${h.city}` : ""}</option>)}
              </select>
            </div>
          </div>
          {hospital && !hospital.live && (
            <p className="hint">Raahat can't reach {hospital.name}'s records online. If something is missing, it drafts a request for you to send.</p>
          )}
          <label htmlFor="claimId">Claim number</label>
          <p id="claim-hint" className="hint">As shown on the insurer's letter or website</p>
          <div className="inline-row">
            <input id="claimId" aria-describedby="claim-hint" className="mono" value={claimId} onChange={(e) => setClaimId(e.target.value)} placeholder="CLM-DEMO-RH-001" required />
            {insurer?.live && (
              <button type="button" className="button-secondary" disabled={!claimId.trim() || reading} onClick={readRequirements}>
                {reading ? "Reading…" : `Read requirements from ${insurer.name.split(" ")[0]}`}
              </button>
            )}
          </div>
          {readRun && readRun.status !== "COMPLETED" && <RunPanel run={readRun} title={`TinyFish is reading claim ${claimId.trim()} on ${insurer?.name ?? "the insurer"}'s website`} />}
        </section>

        <section className="panel form-step" aria-labelledby="step-query">
          <h2 id="step-query"><span className="step-no" aria-hidden>2</span> What the insurer is asking for</h2>
          {read ? (
            <div className="read-only" data-testid="requirements-read">
              <p className="fetched">
                Read by TinyFish from {insurer?.name} at {when(read.at)}. These are the insurer's words; you can't edit them.
              </p>
              <h3>Query {read.r.queryId} <span className="muted">({read.r.queryStatus})</span></h3>
              <blockquote className="insurer-words">{read.r.queryText}</blockquote>
              <h3>Documents required for this claim</h3>
              <ul className="req-list">
                {read.r.requirements.map((q) => (
                  <li key={q.document}><strong>{q.document}</strong><span>{q.details}</span></li>
                ))}
              </ul>
              {read.r.guidelines.length > 0 && (
                <>
                  <h3>The insurer's guidelines</h3>
                  <ul className="pointers">{read.r.guidelines.map((g) => <li key={g}>{g}</li>)}</ul>
                </>
              )}
              <p className="fine">Claim for {read.r.patientName} at {read.r.hospitalName}{read.r.admittedOn && `, admitted ${read.r.admittedOn}`}.</p>
            </div>
          ) : !insurer ? (
            <p className="hint empty-read">Choose the insurance company and enter the claim number. TinyFish reads what the insurer needs from its website, word for word.</p>
          ) : insurer.live ? (
            <p className="hint empty-read">Enter the claim number and choose "Read requirements". TinyFish fills this in from {insurer.name}'s website, word for word.</p>
          ) : (
            <>
              <p id="query-hint" className="hint">Raahat can't read {insurer?.name ?? "this insurer"}'s website. Paste the request exactly as written.</p>
              <textarea id="queryText" aria-labelledby="step-query" aria-describedby="query-hint" rows={5} value={queryText}
                onChange={(e) => setQueryText(e.target.value)} placeholder="Please submit the itemised final hospital bill…" />
            </>
          )}
        </section>

        <section className="panel form-step">
          <h2 id="step-docs"><span className="step-no" aria-hidden>3</span> Every document you have</h2>
          <p id="docs-hint" className="hint">
            Upload every document the hospital gave you: bills, receipts, discharge summary, prescriptions, reports. Raahat sorts out
            which ones the insurer needs.
          </p>
          <input id="documents" aria-labelledby="step-docs" aria-describedby="docs-hint" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
          {files.length > 0 && (
            <ul className="chosen-files">
              {files.map((f) => <li key={f.name}>{f.name}</li>)}
            </ul>
          )}
        </section>

        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="button-large" disabled={busy || reading || !ready}>
          {busy ? "Sorting your documents…" : "Check my documents"}
        </button>
      </form>
    </div>
  );
}
