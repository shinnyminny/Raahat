import { asSkin, fmtDateTime, inr } from "@/lib/portal/skin";
import { getState } from "@/lib/portal/store";
import { QUERY_STATUS_LABEL, STATUS_LABEL } from "@/lib/portal/types";

export default async function TrackPage({
  params,
  searchParams,
}: {
  params: Promise<{ skin: string }>;
  searchParams: Promise<{ claim?: string; policy?: string }>;
}) {
  const skin = asSkin((await params).skin)!;
  const sp = await searchParams;
  const claimNo = (sp.claim || "").trim().toUpperCase();
  const policy = (sp.policy || "").trim().toUpperCase();
  const state = claimNo ? await getState() : null;
  const claim = state?.claims.find((c) => c.id === claimNo && c.policyNo.toUpperCase() === policy);

  return (
    <>
      <section className="card">
        <h1>Track your claim</h1>
        <form method="get" action={`/p/${skin}/track`}>
          <p>
            <label htmlFor="claim">Claim number</label>
            <br />
            <input id="claim" name="claim" type="text" defaultValue={sp.claim || ""} required />
          </p>
          <p>
            <label htmlFor="policy">Policy number</label>
            <br />
            <input id="policy" name="policy" type="text" defaultValue={sp.policy || ""} required />
          </p>
          <button className="btn primary" type="submit">
            Track
          </button>
        </form>
      </section>
      {claimNo && !claim ? (
        <section className="card">
          <div className="notice err">No claim found for this claim number and policy number.</div>
        </section>
      ) : null}
      {claim ? (
        <section className="card" id="claim-status">
          <h2>Claim {claim.id}</h2>
          <dl className="kv">
            <dt>Claim status</dt>
            <dd>{STATUS_LABEL[claim.status]}</dd>
            <dt>Status code</dt>
            <dd>{claim.status}</dd>
            <dt>Patient</dt>
            <dd>{claim.patient}</dd>
            <dt>Amount claimed</dt>
            <dd>{inr(claim.claimedAmount)}</dd>
            {claim.approvedAmount ? (
              <>
                <dt>Amount approved</dt>
                <dd>{inr(claim.approvedAmount)}</dd>
              </>
            ) : null}
            {claim.utr ? (
              <>
                <dt>Payment reference (UTR)</dt>
                <dd>{claim.utr}</dd>
              </>
            ) : null}
          </dl>
          <h2 style={{ marginTop: 16 }}>Document queries</h2>
          <table className="grid">
            <thead>
              <tr>
                <th>Query</th>
                <th>Status</th>
                <th>Status code</th>
                <th>Last acknowledgement</th>
              </tr>
            </thead>
            <tbody>
              {claim.queries.map((q) => (
                <tr key={q.id}>
                  <td>{q.id}</td>
                  <td>{QUERY_STATUS_LABEL[q.status]}</td>
                  <td>{q.status}</td>
                  <td>{q.responses.at(-1)?.ackNo ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 12 }}>
            Last updated: {fmtDateTime(claim.history.at(-1)?.at ?? new Date().toISOString())}
          </p>
        </section>
      ) : null}
    </>
  );
}
