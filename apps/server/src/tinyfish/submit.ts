// Submits the caregiver-approved response on the insurer portal. Scripted with Playwright in
// a TinyFish remote browser rather than an AI agent: it is irreversible, so it does exactly the
// approved steps with the exact approved files, and verifies the acknowledgement.
import { readFile, saveFile } from "../files.js";
import { createBrowserSession, deleteBrowserSession } from "./client.js";
import { connect, gotoSignedIn, login, portalConfig } from "./portal.js";

export interface SubmitInput {
  claimId: string;
  queryId: string;
  responseText: string;
  // Each approved file with its Raahat document type; one row of the insurer's form per file.
  files: { name: string; mimeType: string; storedAs: string; docType: string }[];
}

// The portal's "Document type" options for Raahat's document types.
const PORTAL_DOC_TYPE: Record<string, string> = {
  itemised_bill: "itemised_bill",
  discharge_summary: "discharge_summary",
  payment_receipt: "payment_receipt",
  bill_summary: "bill_summary",
  investigation_report: "investigation_report",
  pharmacy_bill: "pharmacy_bill",
  clinical_notes: "clinical_notes",
  cancelled_cheque: "cancelled_cheque",
};

export interface SubmitResult {
  ackNo: string;
  filesListed: string[];
  screenshot: string | null; // stored file name (see files.ts), null if it couldn't be taken
  submittedAt: string;
}

export async function submitResponse(input: SubmitInput, progress: (msg: string) => void): Promise<SubmitResult> {
  const { url } = portalConfig();
  progress("Starting a secure TinyFish browser…");
  const session = await createBrowserSession(`${url}/login`);
  try {
    const { browser, page } = await connect(session.cdp_url);
    progress("Logging in to the insurer portal…");
    await login(page);

    progress(`Opening the response form for query ${input.queryId}…`);
    await gotoSignedIn(page, `/claims/${encodeURIComponent(input.claimId)}/queries/${encodeURIComponent(input.queryId)}/respond`);
    // Decline optional cookies if the site asks, so the banner can't cover the form. (Done here,
    // not on the dashboard, where a welcome modal can sit on top of the banner.)
    const necessaryOnly = page.locator('[data-testid="cookies-necessary"]');
    if (await necessaryOnly.isVisible().catch(() => false)) {
      progress("Declining optional cookies…");
      await necessaryOnly.click();
      await necessaryOnly.waitFor({ state: "detached" }); // the page reloads without the banner
    }
    const rows = await page.locator('[data-testid="file-rows"] tbody tr').count();
    if (!rows) throw new Error("The insurer's response form was not found on the page");
    if (input.files.length > rows) throw new Error(`The insurer's form takes ${rows} files; ${input.files.length} were approved`);

    progress(`Attaching ${input.files.length} approved file(s), one per row…`);
    for (const [i, f] of input.files.entries()) {
      await page.setInputFiles(`[data-testid="file-${i}"]`, { name: f.name, mimeType: f.mimeType, buffer: await readFile(f.storedAs) });
      await page.selectOption(`[data-testid="doc-type-${i}"]`, PORTAL_DOC_TYPE[f.docType] ?? "other");
    }
    await page.fill('[data-testid="remarks"]', input.responseText);
    // The caregiver approved these exact files as genuine hospital documents in Raahat.
    await page.check('[data-testid="declaration"]');

    progress("Submitting the approved response…");
    // Wait for the acknowledgement's content, not every stylesheet and font on the page.
    await Promise.all([page.waitForURL(/\/ack\//, { timeout: 90_000, waitUntil: "domcontentloaded" }), page.click('[data-testid="respond-submit"]')]);

    const ackNo = (await page.textContent('[data-testid="ack-no"]'))?.trim();
    if (!ackNo) throw new Error("No acknowledgement number on the insurer's page");
    const filesListed = await page.locator('[data-testid="files-received"] li').allTextContents();
    const missing = input.files.filter((f) => !filesListed.some((l) => l.includes(f.name)));
    if (missing.length) throw new Error(`The insurer's acknowledgement does not list: ${missing.map((f) => f.name).join(", ")}`);

    progress(`Acknowledgement ${ackNo} received; saving evidence…`);
    const screenshot = `evidence-${ackNo}.png`;
    // The acknowledgement is already verified; the screenshot is extra evidence and must never fail the submit.
    let screenshotFile: string | null = screenshot;
    try {
      await saveFile(screenshot, await page.screenshot({ fullPage: true, timeout: 15_000 }), "image/png");
    } catch (err) {
      progress("Couldn't save a screenshot of the acknowledgement; the acknowledgement number is recorded.");
      screenshotFile = null;
    }
    await browser.close().catch(() => undefined);
    return { ackNo, filesListed, screenshot: screenshotFile, submittedAt: new Date().toISOString() };
  } finally {
    await deleteBrowserSession(session.session_id);
  }
}
