import Link from "next/link";
import { isAdmin } from "@/lib/portal/session";
import { getState, storageMode } from "@/lib/portal/store";
import { fmtDateTime, inr } from "@/lib/portal/skin";
import { QUERY_STATUS_LABEL, STATUS_LABEL } from "@/lib/portal/types";
import AutoRefresh from "./AutoRefresh";

export const metadata = { title: "Claims reviewer – sandbox" };

const btn = "rounded-md px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const sp = await searchParams;
  if (!(await isAdmin())) {
    return (
      <div className="min-h-screen bg-slate-100 p-6 text-slate-900">
        <form method="post" action="/api/portal/admin" className="mx-auto mt-16 max-w-sm rounded-lg bg-white p-6 shadow">
          <h1 className="text-lg font-bold">Claims reviewer desk</h1>
          <p className="mt-1 text-sm text-slate-600">Sandbox insurer back office. Enter the reviewer PIN.</p>
          {sp.msg ? <p className="mt-3 text-sm text-red-700">{sp.msg}</p> : null}
          <input type="hidden" name="action" value="login" />
          <label className="mt-4 block text-sm font-medium" htmlFor="pin">
            Reviewer PIN
          </label>
          <input id="pin" name="pin" type="password" inputMode="numeric" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" />
          <button className={`${btn} mt-4 w-full bg-slate-900 text-white`}>Open reviewer desk</button>
        </form>
      </div>
    );
  }

  const state = await getState();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <AutoRefresh />
      <header className="bg-slate-900 text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="font-bold">Claims reviewer desk</p>
            <p className="text-xs text-slate-300">
              Back office for the sandbox portals. Storage: {storageMode}. Layout variant: {state.layout}.
            </p>
          </div>
          <nav className="flex gap-4 text-sm">
            <Link className="underline" href="/p/medilink" target="_blank">
              MediLink portal
            </Link>
            <Link className="underline" href="/p/carewell" target="_blank">
              Carewell portal
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        {sp.msg ? (
          <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
            {sp.msg}
          </p>
        ) : null}

        {state.claims.map((c) => {
          const q = c.queries.at(-1)!;
          const r = q.responses.at(-1);
          return (
            <section key={c.id} className="rounded-lg bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="text-lg font-bold">
                  {c.id} · {c.patient}
                </h1>
                <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold">{STATUS_LABEL[c.status]}</span>
              </div>
              <p className="text-sm text-slate-600">
                {c.hospital} · {c.diagnosis} · claimed {inr(c.claimedAmount)}
              </p>

              <div className="mt-4 rounded-md border border-slate-200 p-4">
                <p className="font-semibold">
                  {q.id}: {QUERY_STATUS_LABEL[q.status]}
                </p>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {q.items.map((it) => (
                    <li key={it.code}>
                      <span className="font-mono text-xs">{it.code}</span> {it.label}
                    </li>
                  ))}
                </ul>
                {r ? (
                  <div className="mt-3 text-sm">
                    <p className="font-semibold">
                      Latest response {r.ackNo} · {fmtDateTime(r.at)}
                    </p>
                    {r.remarks ? <p className="mt-1 italic text-slate-700">“{r.remarks}”</p> : null}
                    <ul className="mt-2 space-y-1">
                      {r.files.map((f) => (
                        <li key={f.id}>
                          <span className="font-mono text-xs">{f.itemCode}</span>{" "}
                          {f.stored ? (
                            <a className="text-blue-700 underline" href={`/api/portal/file/${f.id}`} target="_blank">
                              {f.name}
                            </a>
                          ) : (
                            <span>{f.name} (too large to keep in sandbox)</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">No documents received yet.</p>
                )}
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <form method="post" action="/api/portal/admin" className="rounded-md border border-emerald-200 bg-emerald-50 p-4">
                  <input type="hidden" name="action" value="clear" />
                  <input type="hidden" name="claim" value={c.id} />
                  <p className="font-semibold">Documents are sufficient</p>
                  <input
                    name="note"
                    placeholder="Optional note to customer"
                    className="mt-2 w-full rounded border border-emerald-300 bg-white px-3 py-2 text-sm"
                  />
                  <button className={`${btn} mt-3 bg-emerald-700 text-white`} disabled={q.status === "CLEARED"}>
                    Clear query
                  </button>
                </form>

                <form method="post" action="/api/portal/admin" className="rounded-md border border-amber-200 bg-amber-50 p-4">
                  <input type="hidden" name="action" value="requery" />
                  <input type="hidden" name="claim" value={c.id} />
                  <p className="font-semibold">Something is still missing</p>
                  <fieldset className="mt-2 space-y-1 text-sm">
                    <legend className="sr-only">Follow-up requirements</legend>
                    <label className="flex gap-2">
                      <input type="checkbox" name="items" value="RX2207" defaultChecked /> Prescription for bill PH-2207
                    </label>
                    <label className="flex gap-2">
                      <input type="checkbox" name="items" value="ICP" /> Indoor case papers
                    </label>
                    <label className="flex gap-2">
                      <input type="checkbox" name="items" value="ICPF" /> Nursing chart pages missing
                    </label>
                    <label className="flex gap-2">
                      <input type="checkbox" name="items" value="LAB" /> Investigation reports
                    </label>
                  </fieldset>
                  <input
                    name="custom"
                    placeholder="Or type a custom requirement"
                    className="mt-2 w-full rounded border border-amber-300 bg-white px-3 py-2 text-sm"
                  />
                  <button className={`${btn} mt-3 bg-amber-600 text-white`}>Raise follow-up query</button>
                </form>
              </div>

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <form method="post" action="/api/portal/admin" className="flex items-end gap-2">
                  <input type="hidden" name="action" value="approve" />
                  <input type="hidden" name="claim" value={c.id} />
                  <label className="text-sm">
                    Approve amount
                    <input
                      name="amount"
                      defaultValue={c.claimedAmount - 3450}
                      className="ml-2 w-28 rounded border border-slate-300 px-2 py-2"
                    />
                  </label>
                  <button className={`${btn} bg-blue-700 text-white`}>Approve claim</button>
                </form>
                <form method="post" action="/api/portal/admin">
                  <input type="hidden" name="action" value="pay" />
                  <input type="hidden" name="claim" value={c.id} />
                  <button className={`${btn} bg-slate-800 text-white`} disabled={c.status !== "APPROVED"}>
                    Release payment
                  </button>
                </form>
              </div>
            </section>
          );
        })}

        <section className="rounded-lg bg-white p-5 shadow-sm">
          <h2 className="font-bold">Demo controls</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {(["A", "B", "C"] as const).map((l) => (
              <form key={l} method="post" action="/api/portal/admin">
                <input type="hidden" name="action" value="layout" />
                <input type="hidden" name="layout" value={l} />
                <button
                  className={`${btn} border ${state.layout === l ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}
                >
                  Layout {l}
                </button>
              </form>
            ))}
            <form method="post" action="/api/portal/admin">
              <input type="hidden" name="action" value="reset" />
              <button className={`${btn} border border-red-300 bg-red-50 text-red-800`}>Reset demo claim</button>
            </form>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Layouts reorder requirements, rename buttons, move navigation to a sidebar and add a cookie banner. Reset
            puts the claim back to its first query with a fresh upload link.
          </p>
        </section>
      </main>
    </div>
  );
}
