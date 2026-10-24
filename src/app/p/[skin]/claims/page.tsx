import Link from "next/link";
import { redirect } from "next/navigation";
import { asSkin, fmtDate, inr } from "@/lib/portal/skin";
import { portalUser } from "@/lib/portal/session";
import { getState } from "@/lib/portal/store";
import { STATUS_LABEL } from "@/lib/portal/types";

export default async function ClaimsList({ params }: { params: Promise<{ skin: string }> }) {
  const skin = asSkin((await params).skin)!;
  const user = await portalUser(skin);
  if (!user) redirect(`/p/${skin}?error=${encodeURIComponent("Please log in to continue.")}`);
  const state = await getState();
  const claims = state.claims.filter((c) => c.mobile === user);
  const pending = claims.filter((c) => c.queries.some((q) => q.status === "OPEN"));

  return (
    <>
      <section className="card">
        <h1>My claims</h1>
        {pending.length ? (
          <div className="notice warn">
            {pending.length} claim{pending.length > 1 ? "s are" : " is"} pending for documents. Please respond before
            the due date to avoid closure of the claim.
          </div>
        ) : null}
        <div style={{ overflowX: "auto" }}>
          <table className="grid">
            <thead>
              <tr>
                <th>Claim no.</th>
                <th>Patient</th>
                <th>Hospital</th>
                <th>Date of admission</th>
                <th>Claimed</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/p/${skin}/claims/${c.id}`}>{c.id}</Link>
                  </td>
                  <td>
                    {c.patient} ({c.relation})
                  </td>
                  <td>{c.hospital}</td>
                  <td>{fmtDate(c.admittedOn)}</td>
                  <td>{inr(c.claimedAmount)}</td>
                  <td>
                    <span className={`pill ${c.status === "PAID" || c.status === "APPROVED" ? "ok" : ""}`}>
                      {STATUS_LABEL[c.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
