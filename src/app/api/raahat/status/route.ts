import { NextResponse } from "next/server";
import { fetchPage } from "@/lib/raahat/tinyfish";
import { parseStatus } from "@/lib/raahat/status";
import type { StatusSnapshot } from "@/lib/raahat/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  const { track_link } = (await req.json()) as { track_link?: string };
  if (!track_link || !/^https:\/\//.test(track_link)) {
    return NextResponse.json({ error: "Missing the public tracking link." }, { status: 400 });
  }
  try {
    const text = await fetchPage(track_link);
    const snap: StatusSnapshot = { ...parseStatus(text), fetched_at: new Date().toISOString() };
    if (!snap.claim_status_code) {
      return NextResponse.json({ error: "Could not find a claim status on the tracking page.", snap }, { status: 502 });
    }
    return NextResponse.json({ snap });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
