// Spike: can a TinyFish remote browser, driven by Playwright over CDP, log in to the
// sandbox portal and upload a real file? Run: npm run spike -w apps/server -- <portal-url>
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const portalUrl = (process.argv[2] || process.env.PORTAL_URL || "").replace(/\/$/, "");
const apiKey = process.env.TINYFISH_API_KEY;
if (!portalUrl || !apiKey) {
  console.error("Usage: npm run spike -w apps/server -- <public portal url>  (TINYFISH_API_KEY must be set in apps/server/.env)");
  process.exit(1);
}

const fixture = path.resolve(import.meta.dirname, "../../../fixtures/itemised_final_bill.pdf");
const outDir = path.resolve(import.meta.dirname, "../tmp");
fs.mkdirSync(outDir, { recursive: true });

const log = (msg: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);

async function createSession() {
  const res = await fetch("https://api.browser.tinyfish.ai", {
    method: "POST",
    headers: { "X-API-Key": apiKey!, "Content-Type": "application/json" },
    body: JSON.stringify({ url: `${portalUrl}/login`, timeout_seconds: 300 }),
    signal: AbortSignal.timeout(90_000),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Create session failed (${res.status}): ${JSON.stringify(body)}`);
  return body as { session_id: string; cdp_url: string; base_url: string };
}

async function deleteSession(id: string) {
  const res = await fetch(`https://api.browser.tinyfish.ai/${id}`, { method: "DELETE", headers: { "X-API-Key": apiKey! } });
  log(`Session ${id} deleted (${res.status})`);
}

const started = Date.now();
log("Creating TinyFish browser session…");
const session = await createSession();
log(`Session ${session.session_id} ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);

try {
  const browser = await chromium.connectOverCDP(session.cdp_url);
  await new Promise((r) => setTimeout(r, 2000));
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = context.pages()[0] ?? (await context.newPage());

  log("Logging in…");
  await page.goto(`${portalUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#policyNo", process.env.PORTAL_POLICY_NO || "KHI-2026-448812");
  await page.fill("#password", process.env.PORTAL_PASSWORD || "sandbox-demo");
  await Promise.all([page.waitForURL(/\/dashboard/), page.click('[data-testid="login-submit"]')]);

  log("Opening respond form…");
  await page.goto(`${portalUrl}/claims/CLM-DEMO-RH-001/queries/Q-1/respond`, { waitUntil: "domcontentloaded" });

  const buffer = fs.readFileSync(fixture);
  log(`Attaching ${path.basename(fixture)} (${buffer.length} bytes) as an in-memory payload…`);
  await page.setInputFiles('[data-testid="documents"]', { name: "itemised_final_bill.pdf", mimeType: "application/pdf", buffer });
  await page.fill('[data-testid="remarks"]', "Attached is the itemised final hospital bill requested. (TinyFish spike)");
  await Promise.all([page.waitForURL(/\/ack\//), page.click('[data-testid="respond-submit"]')]);

  const ackNo = await page.textContent('[data-testid="ack-no"]');
  const filesReceived = await page.locator("ul li").allTextContents();
  const shot = path.join(outDir, "spike-ack.png");
  await page.screenshot({ path: shot, fullPage: true });

  const expectedKb = Math.ceil(buffer.length / 1024);
  const sizeOk = filesReceived.some((f) => f.includes("itemised_final_bill.pdf") && f.includes(`(${expectedKb} KB)`));
  log(`Acknowledgement: ${ackNo}`);
  log(`Files received: ${filesReceived.join("; ")}`);
  log(sizeOk ? `PASS: portal received the file at the expected size (${expectedKb} KB)` : `FAIL: expected ${expectedKb} KB`);
  log(`Screenshot saved to ${shot}`);
  await browser.close();
  if (!sizeOk) process.exitCode = 1;
} finally {
  await deleteSession(session.session_id);
}
