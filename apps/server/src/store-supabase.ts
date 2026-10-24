// Hosted store: Supabase, as JSON rows in the sandboxes' locked-down kavach_state table (id, data,
// updated_at), keyed "raahat:<kind>:<id>". Only the server's secret key can read or write it.
import { createClient } from "@supabase/supabase-js";
import type { CaseRow, DocumentRow, EventRow, RunKind, RunRow, Store } from "./store.js";

const TABLE = "kavach_state";

export function createSupabaseStore(): Store {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set for the hosted store");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  const check = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
    if (error) throw new Error(`Supabase: ${error.message}`);
    return data;
  };
  const put = async (id: string, data: object) => {
    check(await sb.from(TABLE).upsert({ id, data, updated_at: new Date().toISOString() }));
  };
  const get = async <T>(id: string): Promise<T | undefined> =>
    (check(await sb.from(TABLE).select("data").eq("id", id).maybeSingle()) as { data: T } | null)?.data;
  const list = async <T>(prefix: string, filters: Record<string, string> = {}): Promise<T[]> => {
    let q = sb.from(TABLE).select("data").like("id", `${prefix}%`);
    for (const [k, v] of Object.entries(filters)) q = q.eq(`data->>${k}`, v);
    return (check(await q.limit(5000)) as { data: T }[]).map((r) => r.data);
  };
  const patch = async <T extends object>(id: string, fields: Partial<T>) => {
    const cur = await get<T>(id);
    if (cur) await put(id, { ...cur, ...fields });
  };

  const caseKey = (id: string) => `raahat:case:${id}`;
  const docKey = (id: string) => `raahat:doc:${id}`;
  const runKey = (id: string) => `raahat:run:${id}`;
  const byCreated = (a: { created_at: string }, b: { created_at: string }) => a.created_at.localeCompare(b.created_at);

  return {
    insertCase: (row) => put(caseKey(row.id), row),
    getCase: (id) => get<CaseRow>(caseKey(id)),
    listCases: async () => (await list<CaseRow>("raahat:case:")).sort(byCreated).reverse(),
    updateCase: (id, fields) => patch<CaseRow>(caseKey(id), fields),
    insertDocument: (row) => put(docKey(row.id), row),
    getDocument: (id) => get<DocumentRow>(docKey(id)),
    listDocuments: async (caseId) => (await list<DocumentRow>("raahat:doc:", { case_id: caseId })).sort(byCreated),
    async insertEvent(row) {
      // Time-ordered numeric id, unique enough for one family's evidence log.
      const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
      await put(`raahat:event:${row.case_id}:${id}`, { ...row, id });
    },
    listEvents: async (caseId) => (await list<EventRow>(`raahat:event:${caseId}:`)).sort((a, b) => a.id - b.id),
    insertRun: (row) => put(runKey(row.id), row),
    getRun: (id) => get<RunRow>(runKey(id)),
    updateRun: (id, fields) => patch<RunRow>(runKey(id), fields),
    latestRun: async (caseId: string, kind: RunKind) =>
      (await list<RunRow>("raahat:run:", { case_id: caseId, kind })).sort(byCreated).at(-1),
    kvGet: async (k) => (await get<{ value: string }>(`raahat:kv:${k}`))?.value ?? null,
    kvSet: (k, value) => put(`raahat:kv:${k}`, { value }),
  };
}
