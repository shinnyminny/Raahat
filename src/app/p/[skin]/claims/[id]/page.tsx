import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asSkin, fmtDate, fmtDateTime, inr, VARIANT } from "@/lib/portal/skin";
import { portalUser } from "@/lib/portal/session";
import { getState } from "@/lib/portal/store";
import { origin } from "@/lib/portal/origin";
import { QUERY_STATUS_LABEL, STATUS_LABEL } from "@/lib/portal/types";

export default async function ClaimDetail({ params }: { params: Promise<{ skin: string; id: string }> }) {
  const p = await params;
  const skin = asSkin(p.skin)!;
  const user = await portalUser(skin);
  if (!user) redirect(`/p/${skin}?error=${encodeURIComponent("Please log in to continue.")}`);
  const state = await getState();
  const claim = state.claims.find((c) => c.id === p.id && c.mobile === user);
  if (!claim) notFound();
  const v = VARIANT[state.layout];
  const base = await origin();
  const trackUrl = `${base}/p/${skin}/track?claim=${claim.id}&policy=${encodeURIComponent(claim.policyNo)}`;
  const queries = [...claim.queries].reverse();

  return (
    <>
      <section className="card">
        <h1>Claim {claim.id}</h1>
        <dl className="kv">
          <dt>Claim status</dt>
          <dd data-field="claim-status">{STATUS_LABEL[claim.status]}</dd>
          <dt>Policy no.</dt>
          <dd>{claim.policyNo}</dd>
          <dt>Proposer</dt>
          <dd>{claim.proposer}</dd>
          <dt>Patient</dt>
          <dd>
            {claim.patient} ({claim.relation})
          </dd>
          <dt>Hospital</dt>
          <dd>{claim.hospital}</dd>
          <dt>Admission / discharge</dt>
          <dd>
            {fmtDate(claim.admittedOn)} to {fmtDate(claim.dischargedOn)}
          </dd>
          <dt>Diagnosis</dt>
          <dd>{claim.diagnosis}</dd>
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
              <dt>Payment UTR</dt>
              <dd>{claim.utr}</dd>
            </>
          ) : null}
        </dl>
      </section>

      {queries.map((q) => {
        const order = v.order(q.items.length);
        return (
          <section className="card" key={q.id} data-query-id={q.id}>
            <h2>
              Document query {q.id} – {QUERY_STATUS_LABEL[q.status]}
            </h2>
            <p className="muted">
              Raised on {fmtDateTime(q.raisedAt)}. Respond by {fmtDate(q.respondBy)}.
            </p>
            <p>{q.text}</p>
            <table className="grid">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Requirement</th>
                </tr>
              </thead>
              <tbody>
                {order.map((i) => (
                  <tr key={q.items[i].code}>
                    <td>
                      <span className="code">{q.items[i].code}</span>
                    </td>
                    <td>{q.items[i].label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {q.reviewerNote ? <div className="notice info">Note from claims team: {q.reviewerNote}</div> : null}
            {q.status === "OPEN" ? (
              <>
                <p style={{ marginTop: 14 }}>
                  <Link className="btn primary" href={`/p/${skin}/respond/${q.uploadToken}`}>
                    {v.respondCta}
                  </Link>
                </p>
                <p className="muted" style={{ fontSize: 12 }}>
                  A secure upload link has also been sent by SMS and email:{" "}
                  <span data-field="upload-link">{`${base}/p/${skin}/respond/${q.uploadToken}`}</span>
                </p>
              </>
            ) : null}
            {q.responses.length ? (
              <>
                <h2>Responses submitted</h2>
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Acknowledgement</th>
                      <th>Received on</th>
                      <th>Documents</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.responses.map((r) => (
                      <tr key={r.ackNo}>
                        <td>{r.ackNo}</td>
                        <td>{fmtDateTime(r.at)}</td>
                        <td>
                          {r.files.map((f) => (
                            <div key={f.id}>
                              <span className="code">{f.itemCode}</span> {f.name}
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : null}
          </section>
        );
      })}

      <section className="card">
        <h2>Claim history</h2>
        <table className="grid">
          <tbody>
            {[...claim.history].reverse().map((h, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: "nowrap" }}>{fmtDateTime(h.at)}</td>
                <td>{h.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 12 }}>
          Public tracking link: <span data-field="track-link">{trackUrl}</span>
        </p>
      </section>
    </>
  );
}
