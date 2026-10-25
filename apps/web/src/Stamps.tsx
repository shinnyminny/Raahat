import { api, type Case } from "./api";

// The four separate outcomes, each "inked" only when the insurer's own words exist for it.
// Uploaded is not cleared, cleared is not approved, approved is not paid.
export function Stamps({ c }: { c: Case }) {
  const stamps = [
    { label: "Response uploaded", words: c.ack_no, inked: Boolean(c.ack_no) },
    {
      label: "Query cleared",
      words: c.state === "QUERY_CLEARED" || c.state === "QUERY_REOPENED" ? c.insurer_query_status : null,
      inked: c.state === "QUERY_CLEARED",
    },
    { label: "Claim decision", words: c.claim_decision, inked: Boolean(c.claim_decision) },
    { label: "Payment", words: c.payment_status, inked: Boolean(c.payment_status) },
  ];
  const checked = c.insurer_checked_at ? new Date(c.insurer_checked_at).toLocaleString("en-IN") : null;
  return (
    <section className="panel stamps-panel">
      <h2>Where things stand</h2>
      <div className="stamps">
        {stamps.map((s) => (
          <div key={s.label} className={`stamp${s.inked ? " inked" : ""}${!s.inked && s.words ? " noted" : ""}`}>
            <span className="stamp-label">{s.label}</span>
            <span className="stamp-words">{s.words ?? "Not yet"}</span>
          </div>
        ))}
      </div>
      <p className="fine">
        Stamped only with the insurer's own words.{checked && ` Last checked ${checked}.`}
      </p>
      {c.ack_evidence?.screenshot && (
        <p className="fine">
          <a href={api.evidenceUrl(c.ack_evidence.screenshot)} target="_blank" rel="noreferrer">See the insurer's acknowledgement page</a>
        </p>
      )}
    </section>
  );
}
