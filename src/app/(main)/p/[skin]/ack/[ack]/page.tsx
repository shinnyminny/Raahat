import Link from "next/link";
import { notFound } from "next/navigation";
import { asSkin, fmtDateTime } from "@/lib/portal/skin";
import { getState } from "@/lib/portal/store";

export default async function AckPage({ params }: { params: Promise<{ skin: string; ack: string }> }) {
  const p = await params;
  const skin = asSkin(p.skin)!;
  const state = await getState();
  for (const c of state.claims) {
    for (const q of c.queries) {
      const r = q.responses.find((x) => x.ackNo === p.ack);
      if (!r) continue;
      return (
        <section className="card">
          <h1>Documents received</h1>
          <div className="notice ok" id="acknowledgement">
            Thank you. Your response to query {q.id} for claim {c.id} has been received.
            <br />
            Acknowledgement number: <strong data-field="ack-no">{r.ackNo}</strong>
            <br />
            Received on: {fmtDateTime(r.at)}
          </div>
          <p>
            Our claims team will review the documents. Receiving documents does not mean the query is cleared. You will
            be informed by SMS once the review is complete.
          </p>
          <table className="grid">
            <thead>
              <tr>
                <th>Requirement code</th>
                <th>File</th>
                <th>Size</th>
              </tr>
            </thead>
            <tbody>
              {r.files.map((f) => (
                <tr key={f.id}>
                  <td>
                    <span className="code">{f.itemCode}</span>
                  </td>
                  <td>{f.name}</td>
                  <td>{Math.max(1, Math.round(f.size / 1024))} KB</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ marginTop: 14 }}>
            <Link className="btn secondary" href={`/p/${skin}/track?claim=${c.id}&policy=${encodeURIComponent(c.policyNo)}`}>
              Track this claim
            </Link>
          </p>
        </section>
      );
    }
  }
  notFound();
}
