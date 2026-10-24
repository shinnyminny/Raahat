import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, docTypeLabel, type Case, type CaseDetail, type HospitalRequest } from "../api";
import { GuidanceCard } from "../GuidanceCard";
import { RunPanel } from "../RunPanel";
import { Stamps } from "../Stamps";
import { outcomeOf, stageIndexOf } from "../stateLabels";
import { Journey, StatusPill } from "../StatusPill";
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

  if (!detail) return error ? <p className="error">{error}</p> : <p className="loading">Opening the case…</p>;
  const { case: c, documents, events, runs } = detail;
  const matching = new Set(c.match_result?.matchingDocumentIds ?? []);
  const required = c.understanding ? docTypeLabel[c.understanding.requiredDocType] : null;

  return (
    <>
      <a href="#/" className="back">&larr; All cases</a>
      <header className="case-head">
        <div>
          <p className="eyebrow">Existing claim{c.portal_query_id && ` · insurer query ${c.portal_query_id}`}</p>
          <h1 className="claim-id">{c.claim_id}</h1>
        </div>
        <StatusPill c={c} />
      </header>
      <Journey index={stageIndexOf(c.state)} />

      {error && <p className="error" role="alert">{error}</p>}

      <div className="case-grid">
        <div className="case-main">
          <NextStep c={c} required={required} />
          {/* On small screens the stamps come straight after the next step once something has been
              sent; wide screens always show them in the side column. */}
          {c.ack_no && <div className="stamps-inline"><Stamps c={c} /></div>}

          <section className="panel" aria-labelledby="ask-title">
            <h2 id="ask-title">What the insurer is asking</h2>
            <blockquote className="insurer-words">{c.query_text}</blockquote>
            {c.understanding && (
              <>
                <h3>What this means</h3>
                <p className="plain">{c.understanding.plainLanguage}</p>
                {!!c.understanding.mustContain?.length && (
                  <>
                    <h3>The document must show</h3>
                    <ul className="must-contain">
                      {c.understanding.mustContain.map((m) => <li key={m}>{m}</li>)}
                    </ul>
                  </>
                )}
                <GuidanceCard requiredDocType={c.understanding.requiredDocType} />
              </>
            )}
          </section>

          <section className="panel" id="documents" aria-labelledby="docs-title">
            <h2 id="docs-title">Your documents</h2>
            {documents.length === 0 && <p className="muted">No documents yet. Add the bills, receipts or summaries you already have.</p>}
            <ul className="doc-list">
              {documents.map((d) => {
                const ok = matching.has(d.id);
                const verdict = c.match_result?.verdicts?.find((v) => v.id === d.id);
                return (
                  <li key={d.id} className={`doc${ok ? " doc-ok" : ""}`}>
                    <span className="doc-mark" aria-hidden>{ok ? "✓" : ""}</span>
                    <div>
                      <p className="doc-name">
                        <a href={api.fileUrl(c.id, d.id)} target="_blank" rel="noreferrer">{d.original_name}</a>
                        <span className="doc-type">{docTypeLabel[d.doc_type ?? "other"]}</span>
                      </p>
                      {d.classification?.source === "gemini" && <p className="doc-summary">{d.classification.summary}</p>}
                      {ok && <p className="doc-verdict-ok">Answers the insurer's request</p>}
                      {verdict && !verdict.satisfies && <p className="doc-verdict">{verdict.reason}</p>}
                    </div>
                  </li>
                );
              })}
              {required && c.match_result && !c.match_result.satisfied && (
                <li className="doc doc-missing">
                  <span className="doc-mark" aria-hidden>!</span>
                  <div>
                    <p className="doc-name">{required} still needed</p>
                    <p className="doc-summary">None of your documents shows this. Only the hospital can issue it.</p>
                  </div>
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
            <HospitalRequestCard request={c.hospital_request} busy={busy} onDraft={() => run(() => api.hospitalRequest(c.id))} />
          )}

          {c.state === "DOCS_MATCHED" && (
            <PrepareResponse caseId={c.id} busy={busy} onPrepare={(text) => run(() => api.prepare(c.id, text))} />
          )}

          {c.state === "AWAITING_APPROVAL" && c.approved_documents && (
            <section className="panel panel-focus" id="review" aria-labelledby="review-title">
              <h2 id="review-title">Review your response</h2>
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
                      <code className="mono-fine" title={d.sha256}>fingerprint {d.sha256.slice(0, 16)}</code>
                    </li>
                  );
                })}
              </ul>
              <h3>Your response</h3>
              <blockquote className="your-words">{c.response_text}</blockquote>
              <ApproveForm busy={busy} onApprove={() => run(() => api.approve(c.id))} />
            </section>
          )}

          {(c.state === "APPROVED" || c.state === "SUBMITTING") && (
            <section className="panel panel-focus" id="submit" aria-labelledby="submit-title">
              <h2 id="submit-title">Submit to the insurer</h2>
              {c.state === "APPROVED" && (
                <>
                  <p className="muted">
                    TinyFish opens the insurer's website, signs in, attaches exactly the files you approved, submits, and keeps the acknowledgement as evidence.
                  </p>
                  {runs.submit?.status === "FAILED" && <RunPanel run={runs.submit} title="Last attempt" />}
                  <button type="button" disabled={busy} onClick={() => run(() => api.submitWithTinyFish(c.id))}>
                    Submit with TinyFish
                  </button>
                  <ManualSubmit busy={busy} onSubmit={(ack) => run(() => api.submit(c.id, ack))} />
                </>
              )}
              {c.state === "SUBMITTING" && runs.submit && <RunPanel run={runs.submit} title="Submitting on the insurer's website" />}
            </section>
          )}

          {c.ack_no && outcomeOf(c) !== "paid" && (
            <section className="panel" id="check" aria-labelledby="check-title">
              <h2 id="check-title">Check with the insurer</h2>
              <p className="muted">TinyFish opens your claim on the insurer's website and copies what it says. Only the insurer's own words can mark the query cleared.</p>
              {runs.check_status && (runs.check_status.status !== "COMPLETED" || active) && (
                <RunPanel run={runs.check_status} title="Checking the claim on the insurer's website" />
              )}
              <button type="button" disabled={busy || runs.check_status?.status === "RUNNING"} onClick={() => run(() => api.checkStatus(c.id))}>
                {runs.check_status?.status === "RUNNING" ? "Checking…" : "Check status now"}
              </button>
              <InsurerStatusForm busy={busy} onSave={(s) => run(() => api.insurerStatus(c.id, s))} />
            </section>
          )}
        </div>

        <aside className="case-side">
          <div className="stamps-side"><Stamps c={c} /></div>
          <section className="panel" aria-labelledby="timeline-title">
            <h2 id="timeline-title">What happened</h2>
            <p className="fine">Every step and who took it, newest first.</p>
            <Timeline events={events} />
          </section>
        </aside>
      </div>
    </>
  );
}

// The one thing to do now, in plain words, with a button that jumps to where it's done.
function NextStep({ c, required }: { c: Case; required: string | null }) {
  const doc = required?.toLowerCase() ?? "document";
  const steps: Partial<Record<Case["state"], { title: string; body?: string; to?: string; cta?: string; tone?: string; eyebrow?: string }>> = {
    QUERY_RECEIVED: { title: "Raahat is reading the insurer's request" },
    QUERY_UNDERSTOOD: { title: "Add the documents you already have", body: "Raahat checks each one against what the insurer asked for.", to: "documents", cta: "Add documents" },
    HOSPITAL_REQUEST_NEEDED: {
      title: `Ask the hospital for the ${doc}`,
      body: "Only the hospital can issue it. Raahat drafts the request; you send it. When it arrives, add it to your documents.",
      to: "hospital",
      cta: "Open the request",
    },
    DOCS_MATCHED: { title: "Check the reply to the insurer", body: `Your ${doc} answers the request. Raahat has drafted a short reply to go with it.`, to: "reply", cta: "Check the reply" },
    AWAITING_APPROVAL: { title: "Approve exactly what will be sent", body: "Look at the file and the words once more. Nothing goes to the insurer until you approve.", to: "review", cta: "Review and approve" },
    APPROVED: { title: "Submit it to the insurer", body: "TinyFish does it on the insurer's website and keeps the acknowledgement.", to: "submit", cta: "Go to submit" },
    SUBMITTING: { title: "TinyFish is submitting on the insurer's website", body: "This takes about a minute. You can stay on this page." },
    RESPONSE_UPLOADED: {
      title: "Wait for the insurer to review it",
      body: `Uploaded (${c.ack_no}) is not the same as cleared. Check the insurer's website any time.`,
      to: "check",
      cta: "Check status",
    },
    QUERY_CLEARED: { title: "The insurer cleared this query", body: "Nothing more to send for it. Check back for the claim decision and payment; they appear only once the insurer states them.", to: "check", cta: "Check status", tone: "done" },
    QUERY_REOPENED: {
      title: "The insurer reopened this query",
      body: c.insurer_remark ? `They said: “${c.insurer_remark}” What you sent before won't count again.` : "They did not accept the last response. What you sent before won't count again.",
      to: "hospital",
      cta: "Get the right document",
      tone: "alert",
    },
  };
  // Once the query is cleared, what's left is the insurer's decision and payment, quoted as they wrote them.
  const outcome = outcomeOf(c);
  if (outcome === "paid") {
    steps.QUERY_CLEARED = {
      eyebrow: "All done",
      title: "This case is complete",
      body: `The insurer reports: “${c.payment_status}”. Check that the amount has reached your bank account; if it hasn't in a few days, contact the insurer quoting this line.`,
      tone: "done",
    };
  } else if (outcome === "decided") {
    steps.QUERY_CLEARED = {
      title: "The insurer has made a decision",
      body: `They say: “${c.claim_decision}”. Payment usually follows; check again in a few days.`,
      to: "check",
      cta: "Check for payment",
      tone: "done",
    };
  }
  const s = steps[c.state];
  if (!s) return null;
  return (
    <section className={`next-step-card ${s.tone ?? ""}`} aria-labelledby="next-title">
      <p className="eyebrow">{s.eyebrow ?? "Next step"}</p>
      <h2 id="next-title">{s.title}</h2>
      {s.body && <p>{s.body}</p>}
      {s.to && s.cta && (
        <button type="button" onClick={() => {
          const target = document.getElementById(s.to!);
          target?.scrollIntoView({ behavior: "smooth", block: "start" });
          target?.querySelector<HTMLElement>("button, textarea, input")?.focus({ preventScroll: true });
        }}>
          {s.cta}
        </button>
      )}
    </section>
  );
}

function AddDocuments({ busy, onAdd }: { busy: boolean; onAdd: (files: File[]) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  return (
    <form
      className="add-docs"
      onSubmit={(e) => {
        e.preventDefault();
        if (files.length) onAdd(files);
      }}
    >
      <label htmlFor="more-docs">Add a document, for example the one the hospital sends you</label>
      <div className="inline-row">
        <input id="more-docs" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        <button type="submit" disabled={busy || !files.length}>{busy ? "Checking…" : "Add and check"}</button>
      </div>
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
    <section className="panel" id="hospital" aria-labelledby="hospital-title">
      <h2 id="hospital-title">Ask the hospital</h2>
      <p className="muted">Send this to the hospital's billing desk by email, or show it at the counter. Raahat never contacts the hospital for you.</p>
      {!request ? (
        <button type="button" onClick={onDraft} disabled={busy}>{busy ? "Drafting…" : "Draft the request"}</button>
      ) : (
        <>
          <pre className="letter">{full}</pre>
          <div className="actions">
            <button type="button" onClick={copy}>{copied ? "Copied" : "Copy the request"}</button>
            <button type="button" className="button-secondary" onClick={download}>Download as text</button>
            <button type="button" className="button-quiet" onClick={onDraft} disabled={busy}>Redraft</button>
          </div>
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
    <section className="panel panel-focus" id="reply" aria-labelledby="reply-title">
      <h2 id="reply-title">Your reply to the insurer</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onPrepare(text); }}>
        <label htmlFor="reply-text">This goes with the document. Edit it if you like.</label>
        <textarea id="reply-text" rows={3} maxLength={500} value={text} placeholder={drafting ? "Drafting a reply…" : ""} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy || !text.trim()}>Review before sending</button>
      </form>
    </section>
  );
}

function ApproveForm({ busy, onApprove }: { busy: boolean; onApprove: () => void }) {
  const [checked, setChecked] = useState(false);
  return (
    <form className="form approve" onSubmit={(e) => { e.preventDefault(); onApprove(); }}>
      <label className="checkbox">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>I approve this response and these exact files. I remain in control of submission.</span>
      </label>
      <button type="submit" disabled={busy || !checked}>Approve response</button>
    </form>
  );
}

function ManualSubmit({ busy, onSubmit }: { busy: boolean; onSubmit: (ack: string) => void }) {
  const [ack, setAck] = useState("");
  return (
    <details className="disclosure">
      <summary>Submitted it yourself instead?</summary>
      <form className="form" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(ack); }}>
        <label htmlFor="ack">Acknowledgement number from the insurer</label>
        <input id="ack" className="mono" value={ack} onChange={(e) => setAck(e.target.value)} placeholder="ACK-KHI-2026-…" required />
        <button type="submit" className="button-secondary" disabled={busy}>Record submission</button>
      </form>
    </details>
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
    <details className="disclosure">
      <summary>Checked the insurer's website yourself?</summary>
      <p className="fine">Copy the insurer's wording exactly as shown.</p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSave({ queryStatus, claimDecision, paymentStatus }); }}>
        <label htmlFor="qs">Query status</label>
        <input id="qs" value={queryStatus} onChange={(e) => setQueryStatus(e.target.value)} placeholder="e.g. Resolved" required />
        <label htmlFor="cd">Claim decision, if shown</label>
        <input id="cd" value={claimDecision} onChange={(e) => setClaimDecision(e.target.value)} />
        <label htmlFor="ps">Payment, if shown</label>
        <input id="ps" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} />
        <button type="submit" className="button-secondary" disabled={busy}>Save what the insurer shows</button>
      </form>
    </details>
  );
}
