// Local UI walkthrough with a local Chromium (no TinyFish). Dev helper.
import { chromium } from "playwright-core";
const [cdp, out] = process.argv.slice(2);
(async () => {
  const b = await chromium.connectOverCDP(cdp);
  const page = await b.contexts()[0].newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "use the offline fallback" }).click();
  await page.getByText("What the insurer wrote").waitFor();
  await page.getByRole("button", { name: "Load the sample claim packet" }).click();
  await page.getByText("cancelled_cheque.png").first().waitFor();
  await page.getByRole("button", { name: /Check my papers/ }).click();
  await page.getByText("Request to the hospital").waitFor({ timeout: 30000 });
  await page.locator("#check").screenshot({ path: `${out}/check.png` });
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  await page.getByRole("button", { name: "Send the approved response" }).click();
  await page.getByText(/Insurer acknowledgement/).waitFor({ timeout: 60000 });
  await page.locator("#approve").screenshot({ path: `${out}/approve.png` });
  console.log(await page.getByText(/Insurer acknowledgement/).innerText());
  await page.close(); await b.close();
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
