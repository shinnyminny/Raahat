import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  api, docTypeLabel,
  type Case, type CaseDetail, type Doc, type HospitalRequest, type RequirementVerdict, type Run,
} from "../api";
import { GuidanceCard } from "../GuidanceCard";
import { RunPanel } from "../RunPanel";
import { Stamps } from "../Stamps";
import { outcomeOf, stageIndexOf } from "../stateLabels";
import { Journey, StatusPill } from "../StatusPill";
import { Timeline } from "../Timeline";

const OPEN_FOR_DOCUMENTS = ["QUERY_UNDERSTOOD", "DOCS_MATCHED", "HOSPITAL_REQUEST_NEEDED", "QUERY_REOPENED", "AWAITING_APPROVAL"];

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
    Object.values(detail?.runs ?? {}).some((r) => r?.status === "RUNNING");
  useEffect(() => {
    if (!active) return;
    const t = setInterval(reload, 2500);
    return () => clearInterval(t);
  }, [active, reload]);

  if (!detail) return error ? <p className="error">{error}</p> : <p className="loading">Opening the case…</p>;
  const { case: c, documents, events, runs } = detail;
  const reqs = c.match_result?.requirements ?? [];
  const open = reqs.filter((r) => r.status === "missing" || r.status === "rejected");
  const hospitalLive = Boolean(c.hospital?.live);
  const canAdd = OPEN_FOR_DOCUMENTS.includes(c.state);
  const showMissing = open.length > 0 && (c.state === "HOSPITAL_REQUEST_NEEDED" || c.state === "QUERY_REOPENED");
  const required = c.understanding ? docTypeLabel[c.understanding.requiredDocType] : null;

  return (
    <>
      <a href="#/" className="back">&larr; All cases</a>
      <header className="case-head">
        <div>
          <p className="eyebrow">
            {c.insurer?.name ?? "Existing claim"}{c.portal_query_id && ` · query ${c.portal_query_id}`}
          </p>
          <h1 className="claim-id">{c.claim_id}</h1>
        </div>
        <StatusPill c={c} />
      </header>
      <PatientCard c={c} run={runs.read_patient} busy={busy} onRead={() => run(() => api.readPatient(c.id))} />
      <Journey index={stageIndexOf(c.state)} />

      {error && <p className="error" role="alert">{error}</p>}

      <div className="case-grid">
        <div className="case-main">
          <NextStep c={c} open={open} required={required} />
          {/* On small screens the stamps come straight after the next step once something has been
              sent; wide screens always show them in the side column. */}
          {c.ack_no && <div className="stamps-inline"><Stamps c={c} /></div>}

          <DocumentsPanel c={c} documents={documents} />

          <section className="panel" aria-labelledby="ask-title">
            <h2 id="ask-title">What the insurer requires</h2>
            {c.guidelines && (
              <p className="fetched">Read by TinyFish from {c.insurer?.name ?? "the insurer"}'s website at {new Date(c.guidelines.readAt).toLocaleString("en-IN")}. Quoted word for word.</p>
            )}
            <blockquote className="insurer-words">{c.query_text}</blockquote>
            {c.understanding && <p className="plain">{c.understanding.plainLanguage}</p>}
            {!!c.guidelines?.items.length && (
              <>
                <h3>The insurer's guidelines</h3>
                <ul className="pointers">{c.guidelines.items.map((g) => <li key={g}>{g}</li>)}</ul>
              </>
            )}
            {reqs.length > 0 && (
              <>
                <h3>Required documents</h3>
                <ul className="checklist" data-testid="checklist">
                  {reqs.map((r) => <RequirementRow key={r.id} r={r} documents={documents} />)}
                </ul>
              </>
            )}
            {!c.guidelines && c.understanding && <GuidanceCard requiredDocType={c.understanding.requiredDocType} />}
          </section>

          {showMissing && (
            <MissingPanel
              c={c}
              open={open}
              busy={busy}
              fetchRun={runs.fetch_hospital}
              onNotHeld={(reqId, v) => run(() => api.setNotHeld(c.id, reqId, v))}
              onFetch={() => run(() => api.fetchHospital(c.id))}
            />
          )}
          {showMissing && !hospitalLive && (
            <HospitalRequestCard request={c.hospital_request} busy={busy} onDraft={() => run(() => api.hospitalRequest(c.id))} />
          )}

          {canAdd && (
            <section className="panel" id="add-documents" aria-labelledby="add-title">
              <h2 id="add-title">Add more documents</h2>
              <AddDocuments busy={busy} onAdd={(files) => run(async () => {
                await api.uploadDocuments(c.id, files);
                await api.match(c.id);
              })} />
            </section>
          )}

          {c.state === "DOCS_MATCHED" && (
            <PrepareResponse caseId={c.id} busy={busy} onPrepare={(text) => run(() => api.prepare(c.id, text))} />
          )}

          {c.state === "AWAITING_APPROVAL" && c.approved_documents && (
            <section className="panel panel-focus" id="review" aria-labelledby="review-title">
              <h2 id="review-title">Review your response</h2>
              <p className="muted">Nothing is sent until you approve. These exact files and words will be submitted, each tagged with its document type.</p>
              <ul className="review-files">
                {c.approved_documents.map((d) => {
                  const doc = documents.find((x) => x.id === d.id);
                  const cls = doc?.classification;
                  return (
                    <li key={d.id}>
                      <a href={api.fileUrl(c.id, d.id)} target="_blank" rel="noreferrer">{d.name}</a>
                      <span className="muted">
                        {docTypeLabel[doc?.doc_type ?? "other"]}
                        {doc?.source ? ` · from ${doc.source.portal ?? doc.source.hospital}${doc.source.certified ? ", certified copy" : ""}` : cls?.hospitalName ? ` · ${cls.hospitalName}` : ""}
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
                    TinyFish opens the insurer's website, signs in, attaches exactly the files you approved, one per row with its type, submits, and keeps the acknowledgement as evidence.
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
              <p className="muted">TinyFish opens your claim on the insurer's website and copies what it says, including any file the insurer rejected. Only the insurer's own words can mark the query cleared.</p>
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

// Who the claim is for, as the hospital's records show it.
function PatientCard({ c, run, busy, onRead }: { c: Case; run: Run | null; busy: boolean; onRead: () => void }) {
  const p = c.patient?.hospital;
  const fromInsurer = c.patient?.fromInsurer;
  if (!p && !fromInsurer) return null;
  const reading = run?.status === "RUNNING";
  return (
    <section className="patient-card" aria-label="Patient">
      <div className="patient-main">
        <p className="eyebrow">Patient{p ? ` · from ${c.hospital?.portalName ?? c.hospital?.name}` : ""}</p>
        <p className="patient-name">{p?.name ?? fromInsurer?.name}</p>
        <p className="muted">
          {p ? [p.ageSex, p.uhid && `UHID ${p.uhid}`, p.bloodGroup && `Blood group ${p.bloodGroup}`].filter(Boolean).join(" · ") : fromInsurer?.hospital}
        </p>
      </div>
      {p?.admission ? (
        <dl className="patient-facts">
          <div><dt>Admission</dt><dd className="mono">{p.admission.ipNumber}</dd></div>
          <div><dt>Stay</dt><dd>{p.admission.admitted} to {p.admission.discharged}</dd></div>
          {p.admission.consultant && <div><dt>Consultant</dt><dd>{p.admission.consultant}</dd></div>}
          {p.admission.diagnosis && <div><dt>Diagnosis</dt><dd>{p.admission.diagnosis}</dd></div>}
        </dl>
      ) : reading ? (
        <div className="patient-loading"><RunPanel run={run!} title={`TinyFish is reading the patient's record on ${c.hospital?.portalName ?? "the hospital's website"}`} /></div>
      ) : c.hospital?.live ? (
        <div className="patient-facts">
          {c.patient?.notFound && <p className="muted">The hospital's records didn't show this admission.</p>}
          {run?.status === "FAILED" && <p className="error">{run.error?.replace(/^HANDOFF:\s*/, "")}</p>}
          <button type="button" className="button-secondary button-small" disabled={busy} onClick={onRead}>Read from {c.hospital.portalName}</button>
        </div>
      ) : (
        <p className="muted patient-facts">{fromInsurer?.admittedOn && `Admitted ${fromInsurer.admittedOn}`}{fromInsurer?.dischargedOn && `, discharged ${fromInsurer.dischargedOn}`}</p>
      )}
    </section>
  );
}

const MARK: Record<RequirementVerdict["status"], string> = { accepted: "✓", ready: "✓", rejected: "!", missing: "✕" };
const STATUS_TEXT: Record<RequirementVerdict["status"], string> = {
  accepted: "Accepted by the insurer",
  ready: "Ready to send",
  rejected: "Rejected by the insurer",
  missing: "Missing",
};

function RequirementRow({ r, documents }: { r: RequirementVerdict; documents: Doc[] }) {
  const names = r.documentIds.map((id) => documents.find((d) => d.id === id)?.original_name).filter(Boolean);
  return (
    <li className={`req req-${r.status}`} data-status={r.status}>
      <span className="req-mark" aria-hidden>{MARK[r.status]}</span>
      <div>
        <p className="req-name">{r.document} <span className="req-status">{STATUS_TEXT[r.status]}</span></p>
        <p className="req-text">{r.text}</p>
        {names.length > 0 && <p className="req-files mono">{names.join(", ")}</p>}
        {r.insurerRemark && <p className="req-remark">Insurer's remark: “{r.insurerRemark}”</p>}
        {r.warning && <p className="req-warning">{r.warning}</p>}
      </div>
    </li>
  );
}

// What's still missing: upload it, or say you don't have it and let TinyFish get it from the hospital.
function MissingPanel({ c, open, busy, fetchRun, onNotHeld, onFetch }: {
  c: Case;
  open: RequirementVerdict[];
  busy: boolean;
  fetchRun: Run | null;
  onNotHeld: (reqId: string, notHeld: boolean) => void;
  onFetch: () => void;
}) {
  const live = Boolean(c.hospital?.live);
  const fetching = fetchRun?.status === "RUNNING";
  const toFetch = open.filter((r) => r.status === "rejected" || c.not_held.includes(r.id));
  const portal = c.hospital?.portalName ?? c.hospital?.name ?? "the hospital";
  const patientReady = Boolean(c.patient?.hospital?.admission);
  return (
    <section className="panel panel-focus" id="missing" aria-labelledby="missing-title">
      <h2 id="missing-title">{open.some((r) => r.status === "rejected") ? "Documents to replace" : "Missing documents"}</h2>
      <p className="muted">
        Upload each one if you have it.{live ? ` If you don't, tick "I don't have this" and TinyFish gets it from ${portal}.` : ""}
      </p>
      <ul className="missing-list">
        {open.map((r) => (
          <li key={r.id}>
            <div>
              <p className="req-name">{r.document}</p>
              {r.status === "rejected" ? (
                <p className="req-remark">The insurer rejected the copy sent: “{r.insurerRemark}”. Raahat asks the hospital for a corrected copy, quoting this.</p>
              ) : (
                <p className="req-text">{r.text}</p>
              )}
            </div>
            <div className="missing-actions">
              <button type="button" className="button-quiet button-small" onClick={() => {
                document.getElementById("add-documents")?.scrollIntoView({ behavior: "smooth" });
                document.getElementById("more-docs")?.focus({ preventScroll: true });
              }}>Upload it</button>
              {r.status === "missing" && (
                <label className="checkbox">
                  <input type="checkbox" checked={c.not_held.includes(r.id)} disabled={busy || fetching} onChange={(e) => onNotHeld(r.id, e.target.checked)} />
                  <span>I don't have this</span>
                </label>
              )}
            </div>
          </li>
        ))}
      </ul>
      {live && (
        <>
          {fetchRun && (fetching || fetchRun.status === "FAILED") && <RunPanel run={fetchRun} title={`TinyFish is getting documents from ${portal}`} />}
          {fetchRun?.status === "COMPLETED" && (fetchRun.result as { label: string; outcome: string; documentIds: string[] }[] | null)
            ?.filter((o) => !o.documentIds.length)
            .map((o) => (
              <p key={o.label} className="req-warning" role="status">
                Last try at {portal}, {o.label.toLowerCase()}: nothing new came back. The hospital said: “{o.outcome}”
              </p>
            ))}
          <button type="button" disabled={busy || fetching || !toFetch.length || !patientReady} onClick={onFetch}>
            {fetching ? "Getting documents…" : `Get ${toFetch.length > 1 ? "them" : "it"} from ${portal}`}
          </button>
          {!patientReady && <p className="fine">Waiting for the patient's hospital record to be read.</p>}
          <p className="fine">TinyFish only downloads this admission's records and, if one is missing or was rejected, asks the records desk on {portal} in the insurer's words. It never contacts the hospital any other way.</p>
        </>
      )}
    </section>
  );
}

// Every document the family has, sorted into what the insurer needs and what it doesn't.
function DocumentsPanel({ c, documents }: { c: Case; documents: Doc[] }) {
  const verdicts = new Map((c.match_result?.documents ?? []).map((v) => [v.id, v]));
  const reqName = new Map((c.match_result?.requirements ?? []).map((r) => [r.id, r.document]));
  const needed = documents.filter((d) => verdicts.get(d.id)?.needed);
  const notNeeded = documents.filter((d) => !verdicts.get(d.id)?.needed);
  const item = (d: Doc) => {
    const v = verdicts.get(d.id);
    return (
      <li key={d.id} className={`doc${v?.needed ? " doc-ok" : ""}`}>
        <span className="doc-mark" aria-hidden>{v?.needed ? "✓" : ""}</span>
        <div>
          <p className="doc-name">
            <a href={api.fileUrl(c.id, d.id)} target="_blank" rel="noreferrer">{d.original_name}</a>
            <span className="doc-type">{docTypeLabel[d.doc_type ?? "other"]}</span>
            {d.source && <span className="doc-source">From {d.source.portal ?? d.source.hospital}{d.source.certified ? " · certified copy" : ""}</span>}
          </p>
          {d.classification?.source === "gemini" && <p className="doc-summary">{d.classification.summary}</p>}
          {v && <p className={v.needed ? "doc-verdict-ok" : "doc-verdict"}>{v.needed && v.requirementId ? `${reqName.get(v.requirementId)}: ` : ""}{v.reason}</p>}
        </div>
      </li>
    );
  };
  return (
    <section className="panel" id="documents" aria-labelledby="docs-title">
      <h2 id="docs-title">Your documents: needed or not</h2>
      {documents.length === 0 && <p className="muted">No documents yet. Add every bill, receipt, summary and prescription you have.</p>}
      {needed.length > 0 && (
        <>
          <h3>Needed by the insurer ({needed.length})</h3>
          <ul className="doc-list">{needed.map(item)}</ul>
        </>
      )}
      {notNeeded.length > 0 && (
        <>
          <h3>Not needed for this claim ({notNeeded.length})</h3>
          <ul className="doc-list doc-list-quiet">{notNeeded.map(item)}</ul>
        </>
      )}
    </section>
  );
}

// The one thing to do now, in plain words, with a button that jumps to where it's done.
function NextStep({ c, open, required }: { c: Case; open: RequirementVerdict[]; required: string | null }) {
  const live = Boolean(c.hospital?.live);
  const portal = c.hospital?.portalName ?? "the hospital";
  const missingNames = open.map((r) => r.document.toLowerCase()).join(", ") || required?.toLowerCase() || "document";
  const rejected = open.filter((r) => r.status === "rejected");
  const sending = c.match_result?.matchingDocumentIds.length ?? 0;
  const steps: Partial<Record<Case["state"], { title: string; body?: string; to?: string; cta?: string; tone?: string; eyebrow?: string }>> = {
    QUERY_RECEIVED: { title: "Raahat is reading the insurer's request" },
    QUERY_UNDERSTOOD: { title: "Add every document you have", body: "Raahat sorts each one into needed or not needed for this claim.", to: "add-documents", cta: "Add documents" },
    HOSPITAL_REQUEST_NEEDED: live
      ? {
        title: `Still missing: ${missingNames}`,
        body: `Upload ${open.length > 1 ? "them" : "it"} if you have ${open.length > 1 ? "them" : "it"}. If not, tick "I don't have this" and TinyFish gets ${open.length > 1 ? "them" : "it"} from ${portal}.`,
        to: "missing",
        cta: "See what's missing",
      }
      : {
        title: `Ask the hospital for the ${missingNames}`,
        body: "Only the hospital can issue it. Raahat drafts the request; you send it. When it arrives, add it to your documents.",
        to: "hospital",
        cta: "Open the request",
      },
    DOCS_MATCHED: {
      title: "Everything the insurer asked for is ready",
      body: `${sending} file${sending === 1 ? "" : "s"} will be sent. Raahat has drafted a short reply to go with ${sending === 1 ? "it" : "them"}.`,
      to: "reply",
      cta: "Check the reply",
    },
    AWAITING_APPROVAL: { title: "Approve exactly what will be sent", body: "Look at the files and the words once more. Nothing goes to the insurer until you approve.", to: "review", cta: "Review and approve" },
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
      title: rejected.length ? `The insurer rejected ${rejected.map((r) => r.document.toLowerCase()).join(", ")}` : "The insurer reopened this query",
      body: rejected.length
        ? `They said: “${rejected.map((r) => r.insurerRemark).filter(Boolean).join(" ")}”${live ? ` TinyFish can ask ${portal} for a corrected copy, quoting this.` : ""}`
        : c.insurer_remark ? `They said: “${c.insurer_remark}” What you sent before won't count again.` : "They did not accept the last response. What you sent before won't count again.",
      to: live && open.length ? "missing" : "hospital",
      cta: live && rejected.length ? "Get corrected copies" : "Get the right document",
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
      <label htmlFor="more-docs">Bills, receipts, summaries, prescriptions or reports. Raahat sorts each one.</label>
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
      <p className="muted">Raahat can't reach this hospital's records online. Send this to the billing desk by email, or show it at the counter. Raahat never contacts the hospital for you.</p>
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
      .catch(() => setText((t) => t || "Attached are the documents requested."))
      .finally(() => setDrafting(false));
  }, [caseId]);
  return (
    <section className="panel panel-focus" id="reply" aria-labelledby="reply-title">
      <h2 id="reply-title">Your reply to the insurer</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onPrepare(text); }}>
        <label htmlFor="reply-text">This goes with the documents. Edit it if you like.</label>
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
