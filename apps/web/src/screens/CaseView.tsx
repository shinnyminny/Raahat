import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, docTypeLabel, type CaseDetail, type HospitalRequest } from "../api";
import { GuidanceCard } from "../GuidanceCard";
import { RunPanel } from "../RunPanel";
import { stages, stateLabel } from "../stateLabels";
import { Timeline } from "../Timeline";

export function CaseView({ id }: { id: string }) {
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => api.getCase(id).then(setDetail, (e) => setError(e.message)), [id]);
  useEffect(() => {
    reload();
  }, [reload]);

  // Runs an action, then refreshes the case. Errors are shown inline.
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // While TinyFish is working on this case, refresh every few seconds to show progress.
  const active =
    detail?.case.state === "SUBMITTING" ||
    detail?.runs.submit?.status === "RUNNING" ||
    detail?.runs.check_status?.status === "RUNNING";
  useEffect(() => {
    if (!active) return;
    const t = setInterval(reload, 2500);
    return () => clearInterval(t);
  }, [active, reload]);

  if (!detail) return error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>;
  const { case: c, documents, events, runs } = detail;
  const stageIndex = stages.findIndex((s) => s.states.includes(c.state));
  const matching = new Set(c.match_result?.matchingDocumentIds ?? []);

  return (
    <>
      <p><a href="#/">&larr; All cases</a></p>
      <div className="case-head">
        <div>
          <p className="eyebrow">Existing claim</p>
          <h1>{c.claim_id}</h1>
        </div>
        {c.portal_query_id && <span className="muted">Insurer query {c.portal_query_id}</span>}
      </div>
      <ol className="stages" aria-label="Progress">
        {stages.map((s, i) => (
          <li key={s.label} className={i < stageIndex ? "done" : i === stageIndex ? "current" : ""}>{s.label}</li>
        ))}
      </ol>
      <p className="chip chip-state">{stateLabel[c.state]}</p>

      {error && <p className="error" role="alert">{error}</p>}

      {c.state === "QUERY_REOPENED" && (
        <section className="card reopened">
          <h2>The insurer reopened this query</h2>
          {c.insurer_remark ? <blockquote>{c.insurer_remark}</blockquote> : <p>They did not accept the last response.</p>}
          <p className="muted">What you sent before won't count again. Add the document the insurer is asking for below, then review and submit a new response.</p>
        </section>
      )}

      <section className="card">
        <h2>What the insurer is asking</h2>
        <blockquote>{c.query_text}</blockquote>
        {c.understanding && (
          <>
            <h3>What this means</h3>
            <p>{c.understanding.plainLanguage}</p>
            {!!c.understanding.mustContain?.length && (
              <>
                <h3>The document must show</h3>
                <ul className="must-contain">
                  {c.understanding.mustContain.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </>
            )}
            {c.understanding.nextStep && <p className="next-step"><strong>Next step:</strong> {c.understanding.nextStep}</p>}
            <GuidanceCard requiredDocType={c.understanding.requiredDocType} />
          </>
        )}
      </section>

      <section className="card">
        <h2>Your documents</h2>
        {documents.length === 0 && <p className="muted">No documents added yet.</p>}
        <ul className="checklist">
          {documents.map((d) => {
            const ok = matching.has(d.id);
            const verdict = c.match_result?.verdicts?.find((v) => v.id === d.id);
            return (
              <li key={d.id} className={ok ? "ok" : ""}>
                <span className="mark" aria-hidden>{ok ? "✓" : "•"}</span>
                <span>
                  <a href={api.fileUrl(c.id, d.id)} target="_blank" rel="noreferrer">{d.original_name}</a>
                  <span className="muted"> · {docTypeLabel[d.doc_type ?? "other"]}</span>
                  {ok && <span className="tag">Answers the request</span>}
                  {d.classification?.source === "gemini" && <span className="doc-summary">{d.classification.summary}</span>}
                  {verdict && !verdict.satisfies && <span className="doc-verdict">{verdict.reason}</span>}
                </span>
              </li>
            );
          })}
          {c.understanding && c.match_result && !c.match_result.satisfied && (
            <li className="missing">
              <span className="mark" aria-hidden>✗</span>
              <span><strong>{docTypeLabel[c.understanding.requiredDocType]}</strong> still needed. None of your documents shows this; it has to come from the hospital.</span>
            </li>
          )}
        </ul>
        {["QUERY_UNDERSTOOD", "DOCS_MATCHED", "HOSPITAL_REQUEST_NEEDED", "QUERY_REOPENED", "AWAITING_APPROVAL"].includes(c.state) && (
          <AddDocuments busy={busy} onAdd={(files) => run(async () => {
            await api.uploadDocuments(c.id, files);
            await api.match(c.id);
          })} />
        )}
      </section>

      {(c.state === "HOSPITAL_REQUEST_NEEDED" || c.state === "QUERY_REOPENED") && (
        <HospitalRequestCard
          request={c.hospital_request}
          busy={busy}
          onDraft={() => run(() => api.hospitalRequest(c.id))}
        />
      )}

      {c.state === "DOCS_MATCHED" && (
        <PrepareResponse caseId={c.id} busy={busy} onPrepare={(text) => run(() => api.prepare(c.id, text))} />
      )}

      {c.state === "AWAITING_APPROVAL" && c.approved_documents && (
        <section className="card">
          <h2>Review your response</h2>
          <p className="muted">Nothing is sent until you approve. These exact files and words will be submitted.</p>
          <ul className="review-files">
            {c.approved_documents.map((d) => {
              const cls = documents.find((x) => x.id === d.id)?.classification;
              return (
                <li key={d.id}>
                  <a href={api.fileUrl(c.id, d.id)} target="_blank" rel="noreferrer">{d.name}</a>
                  <span className="muted">
                    {cls?.isHospitalIssued ? "Genuine hospital document" : docTypeLabel[cls?.docType ?? "other"]}
                    {cls?.hospitalName && ` · ${cls.hospitalName}`}
                  </span>
                  <code className="hash" title={d.sha256}>fingerprint {d.sha256.slice(0, 12)}</code>
                </li>
              );
            })}
          </ul>
          <h3>Your response</h3>
          <blockquote>{c.response_text}</blockquote>
          <ApproveForm busy={busy} onApprove={() => run(() => api.approve(c.id))} />
        </section>
      )}

      {(c.state === "APPROVED" || c.state === "SUBMITTING") && (
        <section className="card">
          <h2>Submit to the insurer</h2>
          {c.state === "APPROVED" && (
            <>
              <p className="muted">
                TinyFish opens the insurer's website, logs in, attaches exactly the files you approved, submits, and keeps the acknowledgement as evidence.
              </p>
              {runs.submit?.status === "FAILED" && <RunPanel run={runs.submit} title="Last attempt" />}
              <button type="button" disabled={busy} onClick={() => run(() => api.submitWithTinyFish(c.id))}>
                Submit with TinyFish &rarr;
              </button>
              <ManualSubmit busy={busy} onSubmit={(ack) => run(() => api.submit(c.id, ack))} />
            </>
          )}
          {c.state === "SUBMITTING" && runs.submit && <RunPanel run={runs.submit} title="Submitting on the insurer's website" />}
        </section>
      )}

      {c.ack_no && (
        <>
          <StatusBadges c={detail.case} />
          <section className="card">
            <h2>Check with the insurer</h2>
            <p className="muted">TinyFish opens your claim on the insurer's website and copies what it says. Only the insurer's own words can mark the query cleared.</p>
            {runs.check_status && (runs.check_status.status !== "COMPLETED" || active) && (
              <RunPanel run={runs.check_status} title="Checking the claim on the insurer's website" />
            )}
            <button type="button" disabled={busy || runs.check_status?.status === "RUNNING"} onClick={() => run(() => api.checkStatus(c.id))}>
              {runs.check_status?.status === "RUNNING" ? "Checking…" : "Check status now"}
            </button>
          </section>
          <InsurerStatusForm busy={busy} onSave={(s) => run(() => api.insurerStatus(c.id, s))} />
        </>
      )}

      <section className="card">
        <h2>What happened, and who did it</h2>
        <p className="muted">A permanent record of every step, newest first. The insurer is always quoted word for word.</p>
        <Timeline events={events} />
      </section>
    </>
  );
}

function AddDocuments({ busy, onAdd }: { busy: boolean; onAdd: (files: File[]) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (files.length) onAdd(files);
      }}
    >
      <label htmlFor="more-docs">Add a document (for example, the one the hospital sends you)</label>
      <input id="more-docs" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
      <button type="submit" disabled={busy || !files.length}>Add and check again</button>
    </form>
  );
}

function HospitalRequestCard({ request, busy, onDraft }: {
  request: HospitalRequest | null;
  busy: boolean;
  onDraft: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const full = request ? `Subject: ${request.subject}\n\n${request.body}` : "";
  const copy = async () => {
    await navigator.clipboard.writeText(full);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([full], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "request-to-hospital.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="card">
      <h2>Ask the hospital</h2>
      <p className="muted">Only the hospital can issue this document. Raahat drafts the request; you send it yourself, by email or at the billing desk.</p>
      {!request ? (
        <button type="button" onClick={onDraft} disabled={busy}>{busy ? "Drafting…" : "Draft request to hospital"}</button>
      ) : (
        <>
          <pre className="letter">{full}</pre>
          <div className="actions">
            <button type="button" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
            <button type="button" className="button-secondary" onClick={download}>Download .txt</button>
            <button type="button" className="button-secondary" onClick={onDraft} disabled={busy}>Redraft</button>
          </div>
          <p className="muted">When the hospital sends the document, add it under "Your documents" above.</p>
        </>
      )}
    </section>
  );
}

function PrepareResponse({ caseId, busy, onPrepare }: { caseId: string; busy: boolean; onPrepare: (text: string) => void }) {
  const [text, setText] = useState("");
  const [drafting, setDrafting] = useState(true);
  useEffect(() => {
    api.draftResponse(caseId)
      .then((d) => setText((t) => t || d.text))
      .catch(() => setText((t) => t || "Attached is the document requested."))
      .finally(() => setDrafting(false));
  }, [caseId]);
  return (
    <section className="card">
      <h2>Prepare your reply</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onPrepare(text); }}>
        <label htmlFor="reply">Reply to the insurer</label>
        <textarea id="reply" rows={3} maxLength={500} value={text} placeholder={drafting ? "Drafting a reply…" : ""} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy || !text.trim()}>Review next step &rarr;</button>
      </form>
    </section>
  );
}

function ApproveForm({ busy, onApprove }: { busy: boolean; onApprove: () => void }) {
  const [checked, setChecked] = useState(false);
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onApprove(); }}>
      <label className="checkbox">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        I approve this response and these exact files. You remain in control of submission.
      </label>
      <button type="submit" disabled={busy || !checked}>Approve response &rarr;</button>
    </form>
  );
}

function ManualSubmit({ busy, onSubmit }: { busy: boolean; onSubmit: (ack: string) => void }) {
  const [ack, setAck] = useState("");
  return (
    <details className="manual-submit">
      <summary>Submitted it yourself instead?</summary>
      <form className="form" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(ack); }}>
        <label htmlFor="ack">Acknowledgement number from the insurer</label>
        <input id="ack" value={ack} onChange={(e) => setAck(e.target.value)} placeholder="ACK-KHI-2026-…" required />
        <button type="submit" className="button-secondary" disabled={busy}>Record submission</button>
      </form>
    </details>
  );
}

function StatusBadges({ c }: { c: CaseDetail["case"] }) {
  const checked = c.insurer_checked_at ? new Date(c.insurer_checked_at).toLocaleString("en-IN") : null;
  const badges = [
    { label: "Response uploaded", value: c.ack_no, ok: true },
    { label: "Query cleared", value: c.insurer_query_status, ok: c.state === "QUERY_CLEARED" },
    { label: "Claim decision", value: c.claim_decision, ok: false },
    { label: "Payment", value: c.payment_status, ok: false },
  ];
  return (
    <section className="card">
      <h2>Where things stand</h2>
      <div className="badges">
        {badges.map((b) => (
          <div key={b.label} className={`badge ${b.ok ? "badge-ok" : b.value ? "badge-info" : ""}`}>
            <span className="badge-label">{b.label}</span>
            <span className="badge-value">{b.value ?? "Not yet"}</span>
          </div>
        ))}
      </div>
      <p className="muted">
        Insurer's own words, shown as they appear.{checked && ` Last checked ${checked}.`} Uploaded is not the same as cleared.
      </p>
      {c.ack_evidence && (
        <p className="evidence">
          Submitted by TinyFish on {new Date(c.ack_evidence.submittedAt).toLocaleString("en-IN")}.{" "}
          <a href={api.evidenceUrl(c.ack_evidence.screenshot)} target="_blank" rel="noreferrer">View the insurer's acknowledgement page</a>
        </p>
      )}
    </section>
  );
}

function InsurerStatusForm({ busy, onSave }: {
  busy: boolean;
  onSave: (s: { queryStatus: string; claimDecision?: string; paymentStatus?: string }) => void;
}) {
  const [queryStatus, setQueryStatus] = useState("");
  const [claimDecision, setClaimDecision] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  return (
    <details className="card">
      <summary>Record what the insurer's site shows</summary>
      <p className="muted">Automatic status checks come next. Copy the insurer's wording exactly.</p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSave({ queryStatus, claimDecision, paymentStatus }); }}>
        <label htmlFor="qs">Query status</label>
        <input id="qs" value={queryStatus} onChange={(e) => setQueryStatus(e.target.value)} placeholder="e.g. Resolved" required />
        <label htmlFor="cd">Claim decision (if shown)</label>
        <input id="cd" value={claimDecision} onChange={(e) => setClaimDecision(e.target.value)} />
        <label htmlFor="ps">Payment (if shown)</label>
        <input id="ps" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} />
        <button type="submit" disabled={busy}>Save insurer status</button>
      </form>
    </details>
  );
}
