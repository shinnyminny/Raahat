import { chromium, type Browser, type Locator, type Page } from "playwright-core";
import { closeBrowserSession, createBrowserSession } from "./tinyfish";
import type { RunEvent } from "./types";

// Submits approved documents on the insurer's upload page.
// TinyFish's goal-based Agent cannot attach files to a file input, so this
// step drives a TinyFish remote browser (Browser API) with Playwright over CDP.
// Selectors are semantic (labels, roles) rather than tied to one layout.

export interface UploadItem {
  code: string;
  label: string;
  files: { name: string; mime: string; buffer: Buffer }[];
}

export interface UploadResult {
  ack: string | null;
  page_text: string;
  attached: { code: string; files: string[] }[];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function shot(page: Page, label: string, emit: (e: RunEvent) => void) {
  try {
    const buf = await page.screenshot({ type: "jpeg", quality: 55 });
    emit({ type: "shot", label, jpeg: buf.toString("base64") });
  } catch {
    /* screenshots are best effort */
  }
}

async function first(cands: Locator[]): Promise<Locator | null> {
  for (const c of cands) {
    try {
      if ((await c.count()) > 0) return c.first();
    } catch {
      /* try next */
    }
  }
  return null;
}

export async function runUpload(
  uploadLink: string,
  items: UploadItem[],
  remarks: string,
  emit: (e: RunEvent) => void,
  opts: { cdpUrl?: string } = {},
): Promise<UploadResult> {
  let sessionId: string | null = null;
  let browser: Browser | null = null;
  try {
    let cdp = opts.cdpUrl;
    if (!cdp) {
      emit({ type: "step", text: "Starting a TinyFish remote browser" });
      const s = await createBrowserSession(uploadLink);
      sessionId = s.session_id;
      cdp = s.cdp_url;
    }
    browser = await chromium.connectOverCDP(cdp, { timeout: 60_000 });
    const ctx = browser.contexts()[0] ?? (await browser.newContext());
    // A TinyFish session opens on the upload link; a local browser gets its own tab.
    const page = opts.cdpUrl ? await ctx.newPage() : (ctx.pages()[0] ?? (await ctx.newPage()));
    await page.setViewportSize({ width: 1100, height: 820 }).catch(() => {});
    await page.waitForTimeout(1500);
    if (!page.url().startsWith(uploadLink.split("?")[0])) {
      await page.goto(uploadLink, { waitUntil: "domcontentloaded", timeout: 45_000 });
    }
    await page.waitForLoadState("domcontentloaded");
    emit({ type: "step", text: "Opened the insurer's upload page" });

    // Dismiss cookie or notice banners if present
    const banner = await first([page.getByRole("button", { name: /accept|agree|got it|^ok$|continue/i })]);
    if (banner && (await banner.isVisible().catch(() => false))) {
      await banner.click({ timeout: 3000 }).catch(() => {});
      emit({ type: "step", text: "Dismissed a cookie banner" });
    }
    await shot(page, "Upload page", emit);

    const form = page.locator("form").filter({ has: page.locator('input[type="file"]') }).first();
    if ((await form.count()) === 0) {
      const text = (await page.locator("body").innerText()).slice(0, 400);
      throw new Error(`No upload form on this page. The portal says: ${text.replace(/\s+/g, " ").trim()}`);
    }

    const attached: UploadResult["attached"] = [];
    for (const it of items) {
      if (!it.files.length) continue;
      const labelStart = esc(it.label.slice(0, 40));
      const input = await first([
        form.getByLabel(new RegExp(labelStart, "i")),
        form.locator(`input[type="file"][name="file_${it.code}"]`),
        form.locator(`[data-item-code="${it.code}"] input[type="file"]`),
        form.getByLabel(new RegExp(`\\b${esc(it.code)}\\b`)),
      ]);
      if (!input) throw new Error(`Could not find the upload field for "${it.label}"`);
      await input.setInputFiles(it.files.map((f) => ({ name: f.name, mimeType: f.mime, buffer: f.buffer })));
      attached.push({ code: it.code, files: it.files.map((f) => f.name) });
      emit({ type: "step", text: `Attached ${it.files.length} file${it.files.length > 1 ? "s" : ""} for ${it.code}` });
    }

    if (remarks) {
      const box = await first([form.getByRole("textbox", { name: /remark|comment|message/i }), form.locator("textarea")]);
      if (box) await box.fill(remarks);
    }
    const decl = await first([form.getByRole("checkbox", { name: /declare|true cop|authori[sz]ed/i }), form.getByRole("checkbox")]);
    if (decl) {
      await decl.check();
      emit({ type: "step", text: "Ticked the claimant declaration" });
    }
    await shot(page, "Documents attached", emit);

    // Note: file inputs also have the "button" role, so match real buttons only.
    const submit = await first([
      form.locator('button[type="submit"], input[type="submit"]').filter({ hasText: /submit|send|upload/i }),
      form.locator("button").filter({ hasText: /submit|send|upload/i }),
      form.locator('button[type="submit"], input[type="submit"]'),
    ]);
    if (!submit) throw new Error("Could not find the submit button");
    emit({ type: "step", text: "Submitting the response" });
    await Promise.all([page.waitForLoadState("domcontentloaded").catch(() => {}), submit.click()]);
    await page.waitForTimeout(1500);

    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
    const ack = text.match(/\b(ACK|ACKN?|REF)[-\s]?\d{4}[-\s]?\d{4,}\b/i)?.[0] ?? text.match(/acknowledg\w*\s*(?:no\.?|number)?\s*:?\s*([A-Z0-9-]{6,})/i)?.[1] ?? null;
    await shot(page, ack ? "Acknowledgement" : "After submitting", emit);
    if (ack) emit({ type: "step", text: `Insurer acknowledged the response: ${ack}` });
    else emit({ type: "step", text: "Submitted, but no acknowledgement number was found on the page" });
    return { ack, page_text: text.slice(0, 1200), attached };
  } finally {
    if (opts.cdpUrl) {
      for (const p of browser?.contexts()[0]?.pages() ?? []) if (p.url().includes("/respond/") || p.url().includes("/ack/")) await p.close().catch(() => {});
    }
    await browser?.close().catch(() => {});
    if (sessionId) await closeBrowserSession(sessionId);
  }
}
