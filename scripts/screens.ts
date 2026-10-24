// Dev helper: screenshots pages through a local Chromium over CDP.
// Usage: npx tsx scripts/screens.ts <cdp-ws-url> <outdir> <url> [url...]
import { chromium } from "playwright-core";
const [cdp, out, ...urls] = process.argv.slice(2);
(async () => {
  const b = await chromium.connectOverCDP(cdp);
  const ctx = b.contexts()[0];
  const page = await ctx.newPage();
  for (const [i, u] of urls.entries()) {
    const [url, w] = u.split("@");
    await page.setViewportSize({ width: Number(w || 1280), height: 900 });
    await page.goto(url, { waitUntil: "networkidle" });
    await page.screenshot({ path: `${out}/s${i}.png`, fullPage: true });
  }
  await page.close();
  await b.close();
})();
