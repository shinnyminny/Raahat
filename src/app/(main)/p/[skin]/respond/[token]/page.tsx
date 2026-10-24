import { asSkin, fmtDate, VARIANT } from "@/lib/portal/skin";
import { getState } from "@/lib/portal/store";

export default async function RespondPage({
  params,
  searchParams,
}: {
  params: Promise<{ skin: string; token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const p = await params;
  const sp = await searchParams;
  const skin = asSkin(p.skin)!;
  const state = await getState();
  const v = VARIANT[state.layout];
  const claim = state.claims.find((c) => c.queries.some((q) => q.uploadToken === p.token));
  const query = claim?.queries.find((q) => q.uploadToken === p.token);

  if (!claim || !query || query.status !== "OPEN") {
    return (
      <section className="card">
        <h1>Upload documents</h1>
        <div className="notice err">
          This upload link is no longer active. Either a response has already been received for this query or the link
          has expired. Please log in to see the latest status of your claim.
        </div>
      </section>
    );
  }

  const order = v.order(query.items.length);

  return (
    <section className="card">
      <h1>Upload documents for claim {claim.id}</h1>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Query</dt>
        <dd>{query.id}</dd>
        <dt>Patient</dt>
        <dd>{claim.patient}</dd>
        <dt>Respond by</dt>
        <dd>{fmtDate(query.respondBy)}</dd>
      </dl>
      {sp.error ? <div className="notice err">{sp.error}</div> : null}
      <div className="notice warn">
        Accepted formats: PDF, JPG, PNG. Maximum 5 MB per file. Upload legible, complete copies. Documents once submitted
        cannot be withdrawn.
      </div>
      <form method="post" action="/api/portal/respond" encType="multipart/form-data" id="query-response-form">
        <input type="hidden" name="token" value={query.uploadToken} />
        <input type="hidden" name="skin" value={skin} />
        <fieldset>
          <legend>Pending requirements</legend>
          {order.map((i) => {
            const it = query.items[i];
            const id = `file_${it.code}`;
            return (
              <div className="req-row" key={it.code} data-item-code={it.code}>
                <label htmlFor={id}>
                  {v.itemPrefix} {it.label} <span className="code">{it.code}</span>
                </label>
                <input id={id} name={id} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" />
              </div>
            );
          })}
          <div className="req-row" data-item-code="OTHER">
            <label htmlFor="file_OTHER">{v.otherLabel}</label>
            <input id="file_OTHER" name="file_OTHER" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" />
          </div>
        </fieldset>
        <p>
          <label htmlFor="remarks">{v.remarksLabel}</label>
          <br />
          <textarea id="remarks" name="remarks" rows={3} cols={60} maxLength={1000} />
        </p>
        <p>
          <label>
            <input type="checkbox" name="declaration" value="yes" required /> I declare that the documents uploaded are
            true copies of the originals and I am the claimant or authorised by the claimant.
          </label>
        </p>
        <p>
          <button className="btn primary" type="submit">
            {v.submit}
          </button>
        </p>
      </form>
    </section>
  );
}
