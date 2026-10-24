import { NextResponse } from "next/server";
import { asSkin, sessionCookie } from "@/lib/portal/skin";
import { SANDBOX_OTP } from "@/lib/portal/seed";
import { getState } from "@/lib/portal/store";

export async function POST(req: Request) {
  const form = await req.formData();
  const skin = asSkin(String(form.get("skin") || ""));
  const mobile = String(form.get("mobile") || "").replace(/\D/g, "").slice(-10);
  const otp = String(form.get("otp") || "").trim();
  if (!skin) return NextResponse.json({ error: "Unknown portal" }, { status: 400 });

  const back = (error: string) =>
    NextResponse.redirect(new URL(`/p/${skin}?mobile=${mobile}&error=${encodeURIComponent(error)}`, req.url), 303);

  if (otp !== SANDBOX_OTP) return back("The OTP you entered is incorrect. Please try again.");
  const state = await getState();
  if (!state.claims.some((c) => c.mobile === mobile)) {
    return back("This mobile number is not registered with any policy.");
  }
  const res = NextResponse.redirect(new URL(`/p/${skin}/claims`, req.url), 303);
  res.cookies.set(sessionCookie(skin), mobile, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  return res;
}
