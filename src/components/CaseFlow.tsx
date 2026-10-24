"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis, FourState, PortalQuery, RunEvent, StatusSnapshot } from "@/lib/raahat/types";
import LiveRun, { emptyRun, type RunView } from "./LiveRun";
import Stamps from "./Stamps";
import { readRun } from "./ndjson";

const PACKET = [
  ["discharge_summary.pdf", "application/pdf"],
  ["final_hospital_bill.pdf", "application/pdf"],
  ["pharmacy_bills.pdf", "application/pdf"],
  ["prescriptions.pdf", "application/pdf"],
  ["lab_reports.pdf", "application/pdf"],
  ["opd_consultation_07oct.jpg", "image/jpeg"],
  ["cancelled_cheque.png", "image/png"],
] as const;
const FROM_HOSPITAL = [
  ["indoor_case_papers.pdf", "application/pdf"],
  ["prescription_PH-2207.pdf", "application/pdf"],
] as const;

const STATUS_STYLE = {
  matched: { text: "Covered", cls: "text-cleared border-cleared" },
  partial: { text: "Incomplete", cls: "text-pending border-pending" },
  missing: { text: "Missing", cls: "text-missing border-missing" },
} as const;

async function loadSamples(dir: string, list: readonly (readonly [string, string])[]) {
  return Promise.all(
    list.map(async ([name, type]) => {
      const blob = await (await fetch(`/samples/${dir}/${name}`)).blob();
      return new File([blob], name, { type });
    }),
  );
}

function kb(n: number) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function Step({ n, title, children, active, id }: { n: number; title: string; children: React.ReactNode; active: boolean; id: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`relative grid gap-x-6 md:grid-cols-[3.5rem_1fr] ${active ? "" : "opacity-55"}`}>
      <div className="hidden md:block">
        <span
          className={`grid h-11 w-11 place-items-center rounded-full border-2 font-display text-lg font-bold ${
            active ? "border-action bg-action text-white" : "border-rule bg-sheet text-text-2"
          }`}
          aria-hidden="true"
        >
          {n}
        </span>
      </div>
      <div className="rounded-xl border border-rule bg-sheet p-5 md:p-7">
        <h2 id={`${id}-h`} className="font-display text-xl font-bold text-ink md:text-2xl">
          <span className="md:hidden">{n}. </span>
          {title}
        </h2>
        <div className="mt-3">{children}</div>
      </div>
    </section>
  );
}

const btn =
  "inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${btn} bg-action text-white hover:bg-[#065f49]`;
const secondary = `${btn} border border-ink/30 bg-sheet text-ink hover:bg-ink/5`;
const field = "mt-1 w-full rounded-lg border border-[#b9c0c8] bg-white px-3 py-2.5 text-base";

export default function CaseFlow() {
  const [origin, setOrigin] = useState("");
  const [portalUrl, setPortalUrl] = useState("");
  const [mobile, setMobile] = useState("9000000001");
  const [claimNo, setClaimNo] = useState("CLM-2610-48213");

  const [query, setQuery] = useState<PortalQuery | null>(null);
  const [readRunView, setReadRun] = useState<RunView>(emptyRun);

  const [files, setFiles] = useState<File[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysisNote, setAnalysisNote] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [copied, setCopied] = useState(false);

  const [include, setInclude] = useState<Record<string, Set<number>>>({});
  const [remarks, setRemarks] = useState("");
  const [approved, setApproved] = useState(false);
  const [submitRun, setSubmitRun] = useState<RunView>(emptyRun);
  const [ack, setAck] = useState<{ ack: string; query_id: string } | null>(null);

  const [snap, setSnap] = useState<StatusSnapshot | null>(null);
  const [checking, setChecking] = useState(false);
  const [statusError, setStatusError] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const o = window.location.origin;
    setOrigin(o);
    setPortalUrl(o.startsWith("https://") ? `${o}/p/medilink` : "");
    // "Explore the demo" on the landing page opens /app?demo=1
    if (new URLSearchParams(window.location.search).get("demo") === "1") {
      setTimeout(() => document.getElementById("portal")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    }
  }, []);

  // ---------- Step 1: read the query on the portal ----------
  const readQuery = async () => {
    setReadRun({ running: true, steps: [], shots: [] });
    setQuery(null);
    try {
      const res = await fetch("/api/raahat/read-query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ portal_url: portalUrl, mobile, claim_no: claimNo }),
      });
      await readRun(res, (e: RunEvent) => {
        setReadRun((r) => {
          if (e.type === "step") return { ...r, steps: [...r.steps, e.text] };
          if (e.type === "live") return { ...r, live: e.url };
          if (e.type === "error") return { ...r, error: e.message };
          return r;
        });
        if (e.type === "result") onQuery(e.data as PortalQuery);
      });
    } catch (err) {
      setReadRun((r) => ({ ...r, error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setReadRun((r) => ({ ...r, running: false }));
    }
  };

  const fallbackQuery = async () => {
    const skin = portalUrl.includes("carewell") ? "carewell" : "medilink";
    const res = await fetch(`/api/raahat/demo-query?skin=${skin}`);
    const data = await res.json();
    if (data.query) {
      setReadRun({ running: false, steps: ["Offline fallback: read the sandbox query directly, without TinyFish"], shots: [] });
      onQuery(data.query);
    } else setReadRun({ running: false, steps: [], shots: [], error: data.error });
  };

  const onQuery = (q: PortalQuery) => {
    setQuery(q);
    setAnalysis(null);
    setAck(null);
    setApproved(false);
    setSubmitRun(emptyRun);
    setTimeout(() => document.getElementById("papers")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  };

  // ---------- Step 2: papers ----------
  const addFiles = (list: File[]) => {
    setFiles((prev) => {
      const names = new Set(prev.map((f) => f.name));
      return [...prev, ...list.filter((f) => !names.has(f.name))];
    });
    setAnalysis(null);
  };

  const analyze = async () => {
    if (!query) return;
    setAnalyzing(true);
    setAnalyzeError("");
    try {
      const fd = new FormData();
      fd.append("query", JSON.stringify(query));
      files.forEach((f) => fd.append("files", f));
      const res = await fetch("/api/raahat/analyze", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      const a = data.analysis as Analysis;
      setAnalysis(a);
      setAnalysisNote(data.note || "");
      const inc: Record<string, Set<number>> = {};
      for (const r of a.requirements) {
        inc[r.item_code] = new Set(r.matched_files.map((m) => files.findIndex((f) => f.name === m.file)).filter((i) => i >= 0));
      }
      setInclude(inc);
      const pending = a.requirements.filter((r) => r.status !== "matched");
      setRemarks(
        pending.length
          ? `Submitting available documents. ${pending.map((r) => r.item_code).join(", ")} requested from the hospital and will be submitted on receipt.`
          : "All documents requested in the query are attached.",
      );
      setApproved(false);
      setTimeout(() => document.getElementById("check")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  // ---------- Step 4: submit ----------
  const plan = useMemo(() => {
    if (!query || !analysis) return [];
    return query.items
      .map((it) => ({ code: it.code, label: it.label, files: [...(include[it.code] ?? new Set<number>())] }))
      .filter((p) => p.files.length);
  }, [query, analysis, include]);

  const submit = async () => {
    if (!query || !approved || !plan.length) return;
    setSubmitRun({ running: true, steps: [], shots: [] });
    try {
      const fd = new FormData();
      fd.append("upload_link", query.upload_link);
      fd.append("plan", JSON.stringify(plan));
      fd.append("remarks", remarks);
      fd.append("approved", "yes");
      files.forEach((f) => fd.append("files", f));
      const res = await fetch("/api/raahat/submit", { method: "POST", body: fd });
      await readRun(res, (e) => {
        setSubmitRun((r) => {
          if (e.type === "step") return { ...r, steps: [...r.steps, e.text] };
          if (e.type === "shot") return { ...r, shots: [...r.shots, { label: e.label, jpeg: e.jpeg }] };
          if (e.type === "error") return { ...r, error: e.message };
          return r;
        });
        if (e.type === "result") {
          const d = e.data as { ack: string | null };
          if (d.ack) setAck({ ack: d.ack, query_id: query.query_id });
        }
      });
    } catch (err) {
      setSubmitRun((r) => ({ ...r, error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setSubmitRun((r) => ({ ...r, running: false }));
    }
  };

  // ---------- Step 5: follow until cleared ----------
  const checkStatus = useCallback(async () => {
    if (!query) return;
    setChecking(true);
    setStatusError("");
    try {
      const res = await fetch("/api/raahat/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ track_link: query.track_link }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setSnap(data.snap);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  }, [query]);

  const done: Record<FourState, boolean> = useMemo(() => {
    const code = snap?.claim_status_code ?? "";
    const qSnap = snap?.queries.find((q) => q.id === (ack?.query_id ?? query?.query_id));
    return {
      uploaded: Boolean(ack) || Boolean(qSnap?.ack),
      cleared: qSnap?.status_code === "CLEARED" || ["QUERY_CLEARED", "UNDER_ASSESSMENT", "APPROVED", "PAID"].includes(code),
      approved: ["APPROVED", "PAID"].includes(code),
      paid: code === "PAID",
    };
  }, [snap, ack, query]);

  const followUp = useMemo(() => {
    if (!snap || !ack) return null;
    return snap.queries.find((q) => q.status_code === "OPEN" && q.id !== ack.query_id) ?? null;
  }, [snap, ack]);

  useEffect(() => {
    if (!ack || done.paid || followUp) {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    checkStatus();
    pollRef.current = setInterval(checkStatus, 15000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [ack, done.paid, followUp, checkStatus]);

  const restartForFollowUp = () => {
    setQuery(null);
    setAnalysis(null);
    setAck(null);
    setSnap(null);
    setSubmitRun(emptyRun);
    setReadRun(emptyRun);
    document.getElementById("portal")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const hospitalMsg = analysis?.hospital_request;
  const pendingCount = analysis?.requirements.filter((r) => r.status !== "matched").length ?? 0;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-baseline gap-3">
            <a href="/" className="font-display text-2xl font-extrabold tracking-tight text-ink">Raahat</a>
            <span className="hidden text-sm text-text-2 sm:inline">Clear the paperwork blocking your claim</span>
          </div>
          <div className="hidden md:block">
            <Stamps done={done} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-24">
        <div className="max-w-3xl py-10 md:py-14">
          <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-ink md:text-6xl">
            Treatment is over.
            <br />
            The insurer wants more papers.
          </h1>
          <p className="mt-5 max-w-[62ch] text-lg leading-relaxed text-text-2">
            Raahat reads the insurer&apos;s query on their website, tells you in plain words what it is asking for, checks
            the hospital papers you already have, and sends the response you approve. Then it keeps watching until the
            insurer clears the query.
          </p>
          <p className="mt-3 max-w-[62ch] text-sm text-text-2">
            It cannot overturn an exclusion, create a medical record or promise that the claim will be paid.
          </p>
        </div>

        <div className="space-y-6">
          {/* STEP 1 */}
          <Step n={1} id="portal" title="Read the insurer's query" active>
            <p className="max-w-[65ch] text-text-2">
              TinyFish logs into the insurer&apos;s portal the way you would, opens the claim and reads the open query.
              It only reads. Nothing is uploaded at this step.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <label className="md:col-span-3">
                <span className="text-sm font-semibold">Insurer portal address</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  <input className={`${field} mt-0 min-w-0 basis-full sm:basis-0 sm:flex-1`} value={portalUrl} onChange={(e) => setPortalUrl(e.target.value)} placeholder="https://…" />
                  {origin ? (
                    <div className="flex gap-2" role="group" aria-label="Sandbox portals">
                      <button type="button" className={secondary} onClick={() => setPortalUrl(`${origin}/p/medilink`)}>
                        MediLink TPA
                      </button>
                      <button type="button" className={secondary} onClick={() => setPortalUrl(`${origin}/p/carewell`)}>
                        Carewell
                      </button>
                    </div>
                  ) : null}
                </div>
              </label>
              <label>
                <span className="text-sm font-semibold">Registered mobile</span>
                <input className={field} value={mobile} onChange={(e) => setMobile(e.target.value)} inputMode="numeric" />
              </label>
              <label>
                <span className="text-sm font-semibold">Claim number</span>
                <input className={field} value={claimNo} onChange={(e) => setClaimNo(e.target.value)} />
              </label>
              <div className="flex items-end">
                <button type="button" className={`${primary} w-full`} onClick={readQuery} disabled={readRunView.running || !portalUrl}>
                  {readRunView.running ? "Reading the query…" : "Read the query"}
                </button>
              </div>
            </div>
            {!portalUrl.startsWith("https://") && origin ? (
              <p className="mt-3 text-sm text-pending">
                TinyFish needs a public https address, so deploy Raahat first (see README). For a local walkthrough,{" "}
                <button type="button" className="underline" onClick={fallbackQuery}>
                  use the offline fallback
                </button>
                .
              </p>
            ) : null}
            <LiveRun run={readRunView} title="TinyFish web agent – reading the portal" />
            {readRunView.error ? (
              <p className="mt-3 text-sm">
                <button type="button" className="text-ink underline" onClick={fallbackQuery}>
                  Use the offline fallback for the sandbox claim
                </button>
              </p>
            ) : null}

            {query ? (
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <div className="rounded-lg border border-dashed border-[#b9c0c8] bg-paper p-4">
                  <p className="text-sm font-semibold text-text-2">What the insurer wrote · {query.query_id}</p>
                  <p className="mt-2 text-sm leading-relaxed">{query.query_text}</p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {query.items.map((i) => (
                      <li key={i.code} className="flex gap-2">
                        <code className="shrink-0 rounded bg-white px-1.5 py-0.5 text-xs">{i.code}</code>
                        <span>{i.label}</span>
                      </li>
                    ))}
                  </ul>
                  {query.respond_by ? <p className="mt-3 text-sm font-semibold text-missing">Respond by {query.respond_by}</p> : null}
                </div>
                <dl className="grid content-start gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
                  <dt className="text-text-2">Claim</dt>
                  <dd className="font-semibold">{query.claim_number}</dd>
                  {query.patient_name ? (
                    <>
                      <dt className="text-text-2">Patient</dt>
                      <dd className="font-semibold">{query.patient_name}</dd>
                    </>
                  ) : null}
                  {query.hospital ? (
                    <>
                      <dt className="text-text-2">Hospital</dt>
                      <dd className="font-semibold">{query.hospital}</dd>
                    </>
                  ) : null}
                  <dt className="text-text-2">Status on portal</dt>
                  <dd className="font-semibold">{query.claim_status}</dd>
                  <dt className="text-text-2">Upload link found</dt>
                  <dd className="break-all text-xs">{query.upload_link}</dd>
                </dl>
              </div>
            ) : null}
          </Step>

          {/* STEP 2 */}
          <Step n={2} id="papers" title="Add the papers you have" active={Boolean(query)}>
            <p className="max-w-[65ch] text-text-2">
              Add everything from the hospital file: discharge summary, bills, prescriptions, reports, photos of slips.
              Raahat checks which papers answer the query.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className={secondary} onClick={() => fileInput.current?.click()} disabled={!query}>
                Choose files
              </button>
              <button type="button" className={secondary} onClick={async () => addFiles(await loadSamples("packet", PACKET))} disabled={!query}>
                Load the sample claim packet
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png"
                className="sr-only"
                onChange={(e) => {
                  addFiles([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </div>
            {files.length ? (
              <ul className="mt-4 divide-y divide-rule rounded-lg border border-rule text-sm">
                {files.map((f, i) => (
                  <li key={f.name} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="truncate">{f.name}</span>
                    <span className="flex shrink-0 items-center gap-3 text-text-2">
                      {kb(f.size)}
                      <button
                        type="button"
                        className="text-missing underline"
                        onClick={() => {
                          setFiles((p) => p.filter((_, j) => j !== i));
                          setAnalysis(null);
                        }}
                        aria-label={`Remove ${f.name}`}
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-4">
              <button type="button" className={primary} onClick={analyze} disabled={!query || !files.length || analyzing}>
                {analyzing ? "Reading your papers…" : "Check my papers against the query"}
              </button>
              {analyzeError ? <p className="mt-2 text-sm text-missing">{analyzeError}</p> : null}
            </div>
          </Step>

          {/* STEP 3 */}
          <Step n={3} id="check" title="What's covered and what's missing" active={Boolean(analysis)}>
            {analysis ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="max-w-[62ch] text-lg leading-relaxed">{lang === "hi" && analysis.summary_hi ? analysis.summary_hi : analysis.summary}</p>
                  {analysis.summary_hi ? (
                    <div className="flex overflow-hidden rounded-lg border border-rule text-sm" role="group" aria-label="Language">
                      <button type="button" onClick={() => setLang("en")} className={`px-3 py-1.5 ${lang === "en" ? "bg-action text-white" : ""}`} aria-pressed={lang === "en"}>
                        English
                      </button>
                      <button type="button" onClick={() => setLang("hi")} className={`px-3 py-1.5 ${lang === "hi" ? "bg-action text-white" : ""}`} aria-pressed={lang === "hi"}>
                        हिंदी
                      </button>
                    </div>
                  ) : null}
                </div>
                {analysisNote ? <p className="mt-2 text-sm text-pending">{analysisNote}</p> : null}

                <ul className="mt-5 space-y-3">
                  {analysis.requirements.map((r) => {
                    const st = STATUS_STYLE[r.status];
                    const ref = analysis.references?.find((x) => x.item_code === r.item_code);
                    return (
                      <li key={r.item_code} className="rounded-lg border border-rule p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="max-w-[60ch]">
                            <p className="font-semibold">
                              <code className="mr-2 rounded bg-paper px-1.5 py-0.5 text-xs">{r.item_code}</code>
                              {r.plain_meaning}
                            </p>
                            <p className="mt-1 text-sm text-text-2">Insurer wording: {r.item_label}</p>
                          </div>
                          <span className={`rounded-md border-2 px-2.5 py-1 font-display text-sm font-bold ${st.cls}`}>{st.text}</span>
                        </div>
                        {r.matched_files.length ? (
                          <ul className="mt-3 space-y-1 text-sm">
                            {r.matched_files.map((m) => (
                              <li key={m.file}>
                                <span className="font-semibold">{m.file}</span> <span className="text-text-2">– {m.why}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {r.gap ? <p className="mt-2 text-sm text-missing">{r.gap}</p> : null}
                        <p className="mt-2 text-sm text-text-2">
                          Issued by: {r.who_issues}
                          {ref ? (
                            <>
                              {" "}
                              ·{" "}
                              <a className="text-ink underline" href={ref.url} target="_blank" rel="noreferrer">
                                Read more: {ref.title}
                              </a>
                            </>
                          ) : null}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                {analysis.cannot_fix.length ? (
                  <div className="mt-4 rounded-lg border border-missing/40 bg-missing/5 p-4 text-sm">
                    <p className="font-semibold text-missing">Paperwork alone will not solve this</p>
                    <ul className="mt-1 list-disc pl-5">
                      {analysis.cannot_fix.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {hospitalMsg ? (
                  <div className="mt-6 rounded-lg border border-rule bg-paper p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-display text-lg font-bold text-ink">Request to the hospital, ready to send</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={secondary}
                          onClick={async () => {
                            await navigator.clipboard.writeText(`${hospitalMsg.subject}\n\n${hospitalMsg.message}`);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1800);
                          }}
                        >
                          {copied ? "Copied" : "Copy"}
                        </button>
                        <a className={secondary} href={`https://wa.me/?text=${encodeURIComponent(hospitalMsg.message)}`} target="_blank" rel="noreferrer">
                          Send on WhatsApp
                        </a>
                      </div>
                    </div>
                    <p className="mt-2 text-sm text-text-2">
                      To: {hospitalMsg.to} · Subject: {hospitalMsg.subject}
                    </p>
                    <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed">{hospitalMsg.message}</pre>
                    <p className="mt-3 text-sm text-text-2">
                      Got the papers from the hospital? Add them and check again.{" "}
                      <button
                        type="button"
                        className="text-ink underline"
                        onClick={async () => addFiles(await loadSamples("from-hospital", FROM_HOSPITAL))}
                      >
                        Add the sample papers from the hospital
                      </button>
                    </p>
                  </div>
                ) : null}

                {analysis.unused_files.length ? (
                  <details className="mt-4 text-sm">
                    <summary className="cursor-pointer text-text-2">Not needed for this query ({analysis.unused_files.length})</summary>
                    <ul className="mt-2 space-y-1">
                      {analysis.unused_files.map((u) => (
                        <li key={u.file}>
                          <span className="font-semibold">{u.file}</span> – {u.note}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </>
            ) : (
              <p className="text-text-2">Your plain-language checklist appears here.</p>
            )}
          </Step>

          {/* STEP 4 */}
          <Step n={4} id="approve" title="Approve and send the response" active={Boolean(analysis)}>
            {analysis && query ? (
              <>
                <p className="max-w-[65ch] text-text-2">
                  This is exactly what will be uploaded against each requirement. Untick anything you don&apos;t want to
                  send. Nothing goes to the insurer until you approve.
                </p>
                <ul className="mt-4 space-y-3">
                  {query.items.map((it) => (
                    <li key={it.code} className="rounded-lg border border-rule p-3">
                      <p className="text-sm font-semibold">
                        <code className="mr-2 rounded bg-paper px-1.5 py-0.5 text-xs">{it.code}</code>
                        {it.label}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                        {files.map((f, i) => {
                          const on = include[it.code]?.has(i) ?? false;
                          const suggested = analysis.requirements.find((r) => r.item_code === it.code)?.matched_files.some((m) => m.file === f.name);
                          if (!on && !suggested) return null;
                          return (
                            <label key={f.name} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={(e) => {
                                  setApproved(false);
                                  setInclude((prev) => {
                                    const s = new Set(prev[it.code] ?? []);
                                    if (e.target.checked) s.add(i);
                                    else s.delete(i);
                                    return { ...prev, [it.code]: s };
                                  });
                                }}
                              />
                              {f.name}
                            </label>
                          );
                        })}
                        {!(include[it.code]?.size) ? <span className="text-sm text-missing">Nothing to send yet</span> : null}
                      </div>
                    </li>
                  ))}
                </ul>
                <label className="mt-4 block">
                  <span className="text-sm font-semibold">Note to the insurer</span>
                  <textarea className={field} rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </label>
                {pendingCount ? (
                  <p className="mt-3 text-sm text-pending">
                    {pendingCount} requirement{pendingCount > 1 ? "s are" : " is"} not fully covered. You can send what you have now – the
                    insurer may raise a follow-up query, and Raahat will catch it.
                  </p>
                ) : null}
                <label className="mt-4 flex items-start gap-3 rounded-lg bg-paper p-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
                  <span>
                    I have checked these documents. They are genuine copies, and I approve sending them to the insurer for
                    claim {query.claim_number}.
                  </span>
                </label>
                <div className="mt-4">
                  <button type="button" className={primary} disabled={!approved || !plan.length || submitRun.running || Boolean(ack)} onClick={submit}>
                    {submitRun.running ? "Submitting…" : ack ? "Response submitted" : "Send the approved response"}
                  </button>
                </div>
                <LiveRun run={submitRun} title="TinyFish browser – uploading on the insurer's site" />
                {ack ? (
                  <p className="mt-4 rounded-lg border border-ink/30 bg-ink/5 p-3 text-sm">
                    Insurer acknowledgement <strong>{ack.ack}</strong>. This only means the documents reached the insurer.
                    Raahat now watches for the query to be cleared.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-text-2">You will review the exact response here before anything is sent.</p>
            )}
          </Step>

          {/* STEP 5 */}
          <Step n={5} id="follow" title="Follow it until the query is cleared" active={Boolean(ack)}>
            <p className="max-w-[65ch] text-text-2">
              Every 15 seconds TinyFish reads the insurer&apos;s public claim tracker. Each stamp below changes only when
              the insurer&apos;s own page says so.
            </p>
            <div className="mt-5">
              <Stamps done={done} />
            </div>
            {followUp ? (
              <div className="mt-5 rounded-lg border-2 border-pending bg-pending/5 p-4">
                <p className="font-display text-lg font-bold text-pending">The insurer raised a follow-up query ({followUp.id})</p>
                <p className="mt-1 text-sm">Your earlier response was reviewed and something is still pending. Read the new query to see what.</p>
                <button type="button" className={`${primary} mt-3`} onClick={restartForFollowUp}>
                  Read the new query
                </button>
              </div>
            ) : null}
            {ack ? (
              <div className="mt-5 flex flex-wrap items-center gap-4 text-sm text-text-2">
                <button type="button" className={secondary} onClick={checkStatus} disabled={checking}>
                  {checking ? "Checking…" : "Check now"}
                </button>
                {snap ? (
                  <span>
                    Portal says: <strong className="text-text">{snap.claim_status_label || snap.claim_status_code}</strong>
                    {snap.approved_amount ? <> · approved {snap.approved_amount}</> : null}
                    {snap.utr ? <> · UTR {snap.utr}</> : null} · checked {new Date(snap.fetched_at).toLocaleTimeString("en-IN")}
                  </span>
                ) : null}
                {statusError ? <span className="text-missing">{statusError}</span> : null}
              </div>
            ) : null}
          </Step>
        </div>

        <footer className="mt-16 border-t border-rule pt-6 text-sm text-text-2">
          <p>
            Raahat by team MUVOLT, HackIIITD 2026. Built on TinyFish (Agent, Browser, Fetch and Search APIs). The insurer
            portals in this demo are fictional sandboxes.{" "}
            <a className="underline" href="/admin" target="_blank">
              Claims reviewer desk
            </a>
          </p>
        </footer>
      </main>
    </div>
  );
}
