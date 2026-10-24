import { NextResponse } from "next/server";
import { asSkin, sessionCookie } from "@/lib/portal/skin";

export async function GET(req: Request) {
  const skin = asSkin(new URL(req.url).searchParams.get("skin") || "") ?? "medilink";
  const res = NextResponse.redirect(new URL(`/p/${skin}`, req.url), 303);
  res.cookies.delete(sessionCookie(skin));
  return res;
}
