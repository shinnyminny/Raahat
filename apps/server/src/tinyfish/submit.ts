// Submits the caregiver-approved response on the insurer portal. Scripted with Playwright in
// a TinyFish remote browser rather than an AI agent: it is irreversible, so it does exactly the
// approved steps with the exact approved files, and verifies the acknowledgement.
import fs from "node:fs";
import path from "node:path";
import { uploadsDir } from "../db.js";
import { createBrowserSession, deleteBrowserSession } from "./client.js";
import { connect, login, portalConfig } from "./portal.js";

export interface SubmitInput {
  claimId: string;
  queryId: string;
  responseText: string;
  files: { name: string; mimeType: string; storedAs: string }[];
}

export interface SubmitResult {
  ackNo: string;
  filesListed: string[];
  screenshot: string; // file name in uploadsDir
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
    await page.goto(`${url}/claims/${encodeURIComponent(input.claimId)}/queries/${encodeURIComponent(input.queryId)}/respond`, {
      waitUntil: "domcontentloaded",
    });
    const fileInput = page.locator('[data-testid="documents"]');
    if (!(await fileInput.count())) throw new Error("The insurer's response form was not found on the page");

    progress(`Attaching ${input.files.length} approved file(s)…`);
    await fileInput.setInputFiles(
      input.files.map((f) => ({ name: f.name, mimeType: f.mimeType, buffer: fs.readFileSync(path.join(uploadsDir, f.storedAs)) }))
    );
    await page.fill('[data-testid="remarks"]', input.responseText);

    progress("Submitting the approved response…");
    await Promise.all([page.waitForURL(/\/ack\//, { timeout: 60_000 }), page.click('[data-testid="respond-submit"]')]);

    const ackNo = (await page.textContent('[data-testid="ack-no"]'))?.trim();
    if (!ackNo) throw new Error("No acknowledgement number on the insurer's page");
    const filesListed = await page.locator("ul li").allTextContents();
    const missing = input.files.filter((f) => !filesListed.some((l) => l.includes(f.name)));
    if (missing.length) throw new Error(`The insurer's acknowledgement does not list: ${missing.map((f) => f.name).join(", ")}`);

    progress(`Acknowledgement ${ackNo} received; saving evidence…`);
    const screenshot = `evidence-${ackNo}.png`;
    await page.screenshot({ path: path.join(uploadsDir, screenshot), fullPage: true });
    await browser.close().catch(() => undefined);
    return { ackNo, filesListed, screenshot, submittedAt: new Date().toISOString() };
  } finally {
    await deleteBrowserSession(session.session_id);
  }
}
