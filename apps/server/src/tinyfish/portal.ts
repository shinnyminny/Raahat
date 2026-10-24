// Signing in to the insurer portal. Credentials stay on the server: the scripted submit
// types them with Playwright, and agent runs start from a short-lived signed link, so the
// password never appears in an AI agent's instructions. Raahat never reads or enters an OTP:
// if the portal asks for one, it stops and hands the step to the caregiver.
import crypto from "node:crypto";
import { chromium, type Browser, type Page } from "playwright-core";

const AGENT_LINK_TTL_MS = 4 * 60 * 1000;

// Errors whose message starts with this tell the UI to hand the step to the caregiver.
export const HANDOFF = "HANDOFF:";

export class HandoffRequired extends Error {
  constructor(reason: string) {
    super(`${HANDOFF} ${reason}`);
  }
}

// Which sandbox website an agent signs in to. Both accept the same signed link.
export type Site = "insurer" | "hospital";

export function hospitalConfig() {
  const url = process.env.HOSPITAL_URL?.replace(/\/$/, "");
  const login = process.env.HOSPITAL_LOGIN;
  const password = process.env.HOSPITAL_PASSWORD;
  if (!url || !login || !password) throw new Error("HOSPITAL_URL, HOSPITAL_LOGIN and HOSPITAL_PASSWORD must be set");
  return { url, login, password };
}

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
  await Promise.all([page.waitForURL(/\/(dashboard|login\/otp)/, { timeout: 30_000 }), page.click('[data-testid="login-submit"]')]);
  if (page.url().includes("/login/otp")) {
    throw new HandoffRequired("The insurer's website sent a one-time password (OTP) to your registered mobile. Raahat never reads or enters OTPs.");
  }
}

// Opens a portal page, signing in again once if the session has expired.
export async function gotoSignedIn(page: Page, path: string) {
  const { url } = portalConfig();
  await page.goto(`${url}${path}`, { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).pathname.startsWith("/login")) {
    await login(page);
    await page.goto(`${url}${path}`, { waitUntil: "domcontentloaded" });
  }
}

// A sandbox-portal link that signs the agent in and lands on `next`, valid for a few minutes.
// TinyFish's saved browser profiles kept the portal cookie but agent runs still started logged
// out, so agents get this link instead (see /auth/agent in the mock portal).
export function agentSignInUrl(next: string, site: Site = "insurer"): string {
  const secret = process.env.AGENT_LOGIN_SECRET;
  if (!secret) throw new Error("AGENT_LOGIN_SECRET must be set to let the agent sign in to the portal");
  const exp = Date.now() + AGENT_LINK_TTL_MS;
  const sig = crypto.createHmac("sha256", secret).update(`agent-login:${exp}`).digest("hex");
  const params = new URLSearchParams({ exp: String(exp), sig, next });
  return `${site === "hospital" ? hospitalConfig().url : portalConfig().url}/auth/agent?${params}`;
}
