import { NextResponse } from "next/server";
import { getState } from "@/lib/portal/store";
import { asSkin, fmtDate } from "@/lib/portal/skin";
import { STATUS_LABEL } from "@/lib/portal/types";
import type { PortalQuery } from "@/lib/raahat/types";

// Offline fallback for the demo: reads the sandbox portal's open query
// directly from its store instead of through the TinyFish agent. Only works
// when Raahat and the sandbox portal run in the same deployment.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const skin = asSkin(u.searchParams.get("skin") || "") ?? "medilink";
  const state = await getState();
  const c = state.claims[0];
  const q = c.queries.find((x) => x.status === "OPEN");
  if (!q) return NextResponse.json({ error: "No open query on the sandbox claim. Reset it from the reviewer desk." }, { status: 404 });
  const base = `${u.protocol}//${u.host}`;
  const query: PortalQuery = {
    claim_number: c.id,
    claim_status: STATUS_LABEL[c.status],
    patient_name: c.patient,
    hospital: c.hospital,
    admission_dates: `${fmtDate(c.admittedOn)} to ${fmtDate(c.dischargedOn)}`,
    query_id: q.id,
    raised_on: fmtDate(q.raisedAt),
    respond_by: fmtDate(q.respondBy),
    query_text: q.text,
    items: q.items,
    upload_link: `${base}/p/${skin}/respond/${q.uploadToken}`,
    track_link: `${base}/p/${skin}/track?claim=${c.id}&policy=${encodeURIComponent(c.policyNo)}`,
  };
  return NextResponse.json({ query });
}
