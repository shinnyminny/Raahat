// Fetches documents the insurer requires from the hospital's patient-records website (the
// Sunrise MyRecords sandbox). Scripted with Playwright in a TinyFish remote browser: it only
// downloads records of the claim's admission and, where a record is missing or the insurer
// rejected it, files a request at the records desk quoting the insurer's words. It never
// contacts the hospital any other way.
import { createBrowserSession, deleteBrowserSession } from "./client.js";
import { connect, hospitalConfig } from "./portal.js";
import type { Page } from "playwright-core";

export interface FetchItem {
  type: string;          // Raahat document type, the same keys the records site uses
  label: string;         // e.g. "Itemised final bill"
  requirement: string;   // the insurer's wording for what it needs
  rejectedRemark: string | null; // the insurer's remark when it rejected the copy already sent
}

export interface DownloadedFile {
  type: string;
  hospitalDocId: string;
  title: string;
  fileName: string;
  certified: boolean;
  requestNo: string | null;
  bytes: Buffer;
}

export interface FetchOutcome {
  type: string;
  label: string;
  outcome: string;            // what happened, in the records site's words where it gave any
  requestNo: string | null;
  documentIds: string[];      // Raahat document ids of what was downloaded
}

const slug = (ip: string) => ip.replace(/\//g, "-");

async function signIn(page: Page) {
  const { url, login, password } = hospitalConfig();
  await page.goto(`${url}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#mobile", login);
  await page.fill("#password", password);
  await Promise.all([page.waitForURL(/\/family/, { timeout: 30_000 }), page.click('[data-testid="login-submit"]')]);
}

async function openAdmission(page: Page, uhid: string, ip: string) {
  const { url } = hospitalConfig();
  const target = `${url}/patients/${encodeURIComponent(uhid)}/admissions/${encodeURIComponent(slug(ip))}`;
  await page.goto(target, { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).pathname.startsWith("/login")) {
    await signIn(page);
    await page.goto(target, { waitUntil: "domcontentloaded" });
  }
  if (!(await page.locator('[data-testid="documents"]').count())) throw new Error(`Admission ${ip} was not found on the hospital's records website`);
}

// Current (not replaced) records of a type, newest last.
async function currentRecords(page: Page, type: string) {
  return page.locator(`[data-testid="documents"] tbody tr[data-doc-type="${type}"][data-superseded="no"]`).evaluateAll((rows) =>
    rows.map((r) => ({
      id: r.getAttribute("data-doc-id") ?? "",
      title: r.getAttribute("data-doc-title") ?? "",
      certified: r.getAttribute("data-certified") === "yes",
    }))
  );
}

// Reads a record's bytes inside the signed-in page: browser downloads don't reliably cross CDP.
async function download(page: Page, id: string) {
  const got = await page.evaluate(async (docId) => {
    const r = await fetch(`/documents/${encodeURIComponent(docId)}`);
    if (!r.ok) return null;
    const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? `${docId}.pdf`;
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { name, base64: btoa(bin) };
  }, id);
  if (!got) throw new Error(`The hospital's website would not let Raahat download record ${id}`);
  return { fileName: got.name, bytes: Buffer.from(got.base64, "base64") };
}

// Files a records-desk request through the site's signed-in API (the desk isn't on the pages),
// then reloads the admission so any reissued record shows in the table.
async function requestFromDesk(page: Page, uhid: string, ip: string, type: string, reason: string) {
  const path = `/api/patients/${encodeURIComponent(uhid)}/admissions/${encodeURIComponent(slug(ip))}/request`;
  const r = await page.evaluate(async (a) => {
    const res = await fetch(a.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: a.type, reason: a.reason }) });
    return { ok: res.ok, body: (await res.json().catch(() => ({}))) as { no?: string; outcome?: string; error?: string } };
  }, { path, type, reason: reason.slice(0, 300) });
  if (!r.ok) throw new Error(`The records desk refused the request: ${r.body.error ?? "unknown error"}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  return { requestNo: r.body.no ?? null, outcome: r.body.outcome ?? "" };
}

export async function fetchHospitalDocuments(
  input: { claimId: string; uhid: string; ip: string; items: FetchItem[] },
  progress: (msg: string) => void,
  save: (file: DownloadedFile) => Promise<string | null> // null: the same file the insurer already rejected
): Promise<FetchOutcome[]> {
  const { url } = hospitalConfig();
  progress("Starting a secure TinyFish browser…");
  const session = await createBrowserSession(`${url}/login`);
  const outcomes: FetchOutcome[] = [];
  try {
    const { browser, page } = await connect(session.cdp_url);
    progress("Signing in to Sunrise MyRecords…");
    await signIn(page);
    progress(`Opening admission ${input.ip}…`);
    await openAdmission(page, input.uhid, input.ip);
    const total = await page.locator('[data-testid="documents"] tbody tr').count();
    progress(`Scanning ${total} records on this admission for: ${input.items.map((i) => i.label.toLowerCase()).join(", ")}…`);

    for (const item of input.items) {
      let records = await currentRecords(page, item.type);
      let requestNo: string | null = null;
      let outcome = "";
      progress(records.length
        ? `Found ${records.map((r) => `"${r.title}"`).join(", ")} for the ${item.label.toLowerCase()}`
        : `No ${item.label.toLowerCase()} among the records`);
      if (item.rejectedRemark || !records.length) {
        // Quote the insurer; the records desk decides what to issue.
        const reason = item.rejectedRemark
          ? `The insurer rejected the copy we sent for claim ${input.claimId}: "${item.rejectedRemark}"`
          : `Required by the insurer for claim ${input.claimId}: "${item.requirement}"`;
        progress(`Requesting the ${item.label.toLowerCase()} from the records desk…`);
        ({ requestNo, outcome } = await requestFromDesk(page, input.uhid, input.ip, item.type, reason));
        progress(`Records desk: ${outcome}`);
        records = await currentRecords(page, item.type);
        // Prefer a copy the desk certified for this request; otherwise take what it made available
        // (the server skips a file identical to one the insurer already rejected).
        if (item.rejectedRemark && records.some((r) => r.certified)) records = records.filter((r) => r.certified);
      }
      if (!records.length) {
        outcomes.push({ type: item.type, label: item.label, outcome: outcome || `No ${item.label.toLowerCase()} is on record.`, requestNo, documentIds: [] });
        continue;
      }
      const documentIds: string[] = [];
      let sameAsRejected = 0;
      for (const r of records) {
        progress(`Downloading "${r.title}"…`);
        const { fileName, bytes } = await download(page, r.id);
        const id = await save({ type: item.type, hospitalDocId: r.id, title: r.title, fileName, certified: r.certified, requestNo, bytes });
        if (id) documentIds.push(id);
        else sameAsRejected++;
      }
      const got = documentIds.length ? `Downloaded ${records.map((r) => `"${r.title}"`).join(", ")}.` : "";
      const skipped = sameAsRejected ? " The hospital's copy is the same file the insurer rejected, so it wasn't added; ask the hospital for a corrected one." : "";
      outcomes.push({ type: item.type, label: item.label, requestNo, documentIds, outcome: [outcome, got].filter(Boolean).join(" ") + skipped });
    }
    await browser.close().catch(() => undefined);
    return outcomes;
  } finally {
    await deleteBrowserSession(session.session_id);
  }
}
