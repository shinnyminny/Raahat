import { useCallback, useEffect, useState } from "react";
import { api, type InsurerGuidance, type Run } from "./api";
import { RunPanel } from "./RunPanel";

// Words that tie a checklist item to the kind of document the query asks for.
const relevant: Record<string, RegExp> = {
  itemised_bill: /break[\s-]?up|itemi[sz]ed|detailed bill/i,
  bill_summary: /consolidated bill|final bill/i,
  payment_receipt: /receipt/i,
  discharge_summary: /discharge summary/i,
  investigation_report: /investigation|lab report|report/i,
  pharmacy_bill: /pharmacy|prescription/i,
  cancelled_cheque: /cheque/i,
};

// The insurer's public document checklist, read from their website by TinyFish. Shown as
// background only: the insurer's actual query decides what this case needs.
export function GuidanceCard({ requiredDocType }: { requiredDocType?: string }) {
  const [guidance, setGuidance] = useState<InsurerGuidance | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const g = await api.guidance();
    setGuidance(g.guidance);
    setRun(g.run);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  useEffect(() => {
    if (run?.status !== "RUNNING") return;
    const t = setInterval(() => load().catch(() => undefined), 3000);
    return () => clearInterval(t);
  }, [run?.status, load]);

  const lookUp = async () => {
    setError(null);
    try {
      await api.refreshGuidance();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const match = requiredDocType ? relevant[requiredDocType] : undefined;

  return (
    <details className="guidance" open={run?.status === "RUNNING"}>
      <summary>Niva Bupa's public claim checklist (for reference)</summary>
      {run?.status === "RUNNING" && <RunPanel run={run} title="TinyFish is reading nivabupa.com" />}
      {guidance ? (
        <>
          <ul>
            {guidance.documents.map((d) => (
              <li key={d} className={match?.test(d) ? "relevant" : ""}>{d}</li>
            ))}
          </ul>
          <p className="muted">
            Read from{" "}
            <a href={encodeURI(guidance.sourceUrl)} target="_blank" rel="noreferrer">{guidance.pageTitle}</a>{" "}
            by TinyFish on {new Date(guidance.fetchedAt).toLocaleDateString("en-IN")}. General guidance from a real insurer's website;
            your insurer's own request decides what your case needs.
          </p>
        </>
      ) : (
        run?.status !== "RUNNING" && (
          <button type="button" className="button-secondary" onClick={lookUp}>Look up the public checklist</button>
        )
      )}
      {run?.status === "FAILED" && !guidance && <p className="error">{run.error}</p>}
      {error && <p className="error">{error}</p>}
    </details>
  );
}
