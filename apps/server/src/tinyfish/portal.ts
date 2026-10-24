// Logging in to the insurer portal. Credentials stay on the server: Playwright types them
// into a TinyFish browser, and Agent runs reuse the saved login through a profile, so the
// password never appears in an AI prompt.
import { chromium, type Browser, type Page } from "playwright-core";
import { kvGet, kvSet } from "../db.js";
import { createProfile, listProfiles, saveProfile, startProfileSetup } from "./client.js";

const PROFILE_NAME = "kavach-sandbox";
const RELOGIN_AFTER_MS = 6 * 60 * 60 * 1000;

export function portalConfig() {
  const url = process.env.PORTAL_URL?.replace(/\/$/, "");
  const policyNo = process.env.PORTAL_POLICY_NO;
  const password = process.env.PORTAL_PASSWORD;
  if (!url || !policyNo || !password) throw new Error("PORTAL_URL, PORTAL_POLICY_NO and PORTAL_PASSWORD must be set");
  return { url, policyNo, password };
}

export async function connect(cdpUrl: string): Promise<{ browser: Browser; page: Page }> {
  const browser = await chromium.connectOverCDP(cdpUrl);
  await new Promise((r) => setTimeout(r, 1500)); // let the session's start-up navigation settle
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = context.pages()[0] ?? (await context.newPage());
  return { browser, page };
}

export async function login(page: Page) {
  const { url, policyNo, password } = portalConfig();
  await page.goto(`${url}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#policyNo", policyNo);
  await page.fill("#password", password);
  await Promise.all([page.waitForURL(/\/dashboard/, { timeout: 30_000 }), page.click('[data-testid="login-submit"]')]);
}

// Returns a profile id whose saved browser state is logged in to the portal, refreshing
// the login when it is old or when `force` is set (e.g. after a run hit the login page).
export async function ensurePortalProfile(force = false): Promise<string> {
  let profileId = kvGet("portal_profile_id");
  if (!profileId) {
    const existing = (await listProfiles()).profiles.find((p) => p.name === PROFILE_NAME);
    profileId = existing?.id ?? (await createProfile(PROFILE_NAME)).id;
    kvSet("portal_profile_id", profileId);
  }
  const loggedInAt = Number(kvGet("portal_profile_login_at") || 0);
  if (force || Date.now() - loggedInAt > RELOGIN_AFTER_MS) {
    const setup = await startProfileSetup(profileId, `${portalConfig().url}/login`);
    const { browser, page } = await connect(setup.cdp_url);
    try {
      await login(page);
    } finally {
      await browser.close().catch(() => undefined);
    }
    await saveProfile(profileId, setup.session_id);
    kvSet("portal_profile_login_at", String(Date.now()));
  }
  return profileId;
}
