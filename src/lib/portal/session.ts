import { cookies } from "next/headers";
import { sessionCookie } from "./skin";
import type { Skin } from "./types";

export async function portalUser(skin: Skin): Promise<string | null> {
  const c = await cookies();
  return c.get(sessionCookie(skin))?.value ?? null;
}

export const ADMIN_COOKIE = "pt_admin";

export function adminPin() {
  return process.env.ADMIN_PIN || "2468";
}

export async function isAdmin(): Promise<boolean> {
  const c = await cookies();
  return c.get(ADMIN_COOKIE)?.value === adminPin();
}
