// Signing in to the insurer portal. Credentials stay on the server: the scripted submit
// types them with Playwright, and agent runs start from a short-lived signed link, so the
// password never appears in an AI agent's instructions.
import crypto from "node:crypto";
import { chromium, type Browser, type Page } from "playwright-core";

const AGENT_LINK_TTL_MS = 4 * 60 * 1000;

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

// A sandbox-portal link that signs the agent in and lands on `next`, valid for a few minutes.
// TinyFish's saved browser profiles kept the portal cookie but agent runs still started logged
// out, so agents get this link instead (see /auth/agent in the mock portal).
export function agentSignInUrl(next: string): string {
  const secret = process.env.AGENT_LOGIN_SECRET;
  if (!secret) throw new Error("AGENT_LOGIN_SECRET must be set to let the agent sign in to the portal");
  const exp = Date.now() + AGENT_LINK_TTL_MS;
  const sig = crypto.createHmac("sha256", secret).update(`agent-login:${exp}`).digest("hex");
  const params = new URLSearchParams({ exp: String(exp), sig, next });
  return `${portalConfig().url}/auth/agent?${params}`;
}
