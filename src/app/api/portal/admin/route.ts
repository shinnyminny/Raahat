import { NextResponse } from "next/server";
import { ADMIN_COOKIE, adminPin, isAdmin } from "@/lib/portal/session";
import { newToken } from "@/lib/portal/seed";
import { resetState, updateState } from "@/lib/portal/store";
import type { LayoutVariant, QueryItem } from "@/lib/portal/types";

const FOLLOW_UPS: Record<string, QueryItem> = {
  RX2207: { code: "RX2207", label: "Prescription for pharmacy bill no. PH-2207 dated 09-Oct-2026 (not received)" },
  ICP: { code: "ICP", label: "Complete indoor case papers (ICP) including doctor's progress notes and nursing / treatment chart" },
  ICPF: { code: "ICPF", label: "Nursing / treatment chart pages missing from the indoor case papers submitted" },
  LAB: { code: "LAB", label: "Investigation reports correlating with the diagnosis (stool / blood reports)" },
};

export async function POST(req: Request) {
  const form = await req.formData();
  const action = String(form.get("action") || "");
  const back = (msg?: string) =>
    NextResponse.redirect(new URL(`/admin${msg ? `?msg=${encodeURIComponent(msg)}` : ""}`, req.url), 303);

  if (action === "login") {
    if (String(form.get("pin") || "") !== adminPin()) return back("Wrong PIN");
    const res = back();
    res.cookies.set(ADMIN_COOKIE, adminPin(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
    return res;
  }
  if (!(await isAdmin())) return back("Please enter the reviewer PIN");

  const claimId = String(form.get("claim") || "");
  const now = new Date().toISOString();

  if (action === "reset") {
    await resetState();
    return back("Demo reset: claim is back to its original query");
  }
  if (action === "layout") {
    const layout = String(form.get("layout") || "A") as LayoutVariant;
    await updateState((s) => {
      s.layout = ["A", "B", "C"].includes(layout) ? layout : "A";
    });
    return back(`Portal layout switched to variant ${layout}`);
  }

  let msg = "";
  await updateState((s) => {
    const c = s.claims.find((x) => x.id === claimId);
    if (!c) {
      msg = "Claim not found";
      return;
    }
    const q = c.queries.at(-1)!;
    switch (action) {
      case "clear":
        q.status = "CLEARED";
        q.reviewerNote = String(form.get("note") || "") || undefined;
        c.status = "QUERY_CLEARED";
        c.history.push({ at: now, text: `${q.id} cleared by claims team. Claim moved to assessment.` });
        msg = `${q.id} cleared`;
        break;
      case "requery": {
        const picks = form.getAll("items").map(String).filter((k) => FOLLOW_UPS[k]);
        const custom = String(form.get("custom") || "").trim();
        const items: QueryItem[] = picks.map((k) => FOLLOW_UPS[k]);
        if (custom) items.push({ code: "OTH", label: custom });
        if (!items.length) {
          msg = "Pick at least one requirement for the follow-up query";
          return;
        }
        q.status = "SUPERSEDED";
        const id = `QRY-${c.queries.length + 1}`;
        const due = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
        c.queries.push({
          id,
          raisedAt: now,
          respondBy: due,
          status: "OPEN",
          uploadToken: newToken(),
          responses: [],
          items,
          text:
            "Dear Customer, on scrutiny of the documents submitted against the earlier query, the following requirements are still pending. " +
            "Kindly submit the same within 15 days, failing which the claim shall be closed as per policy terms and conditions.",
        });
        c.status = "QUERY_RAISED";
        c.history.push({ at: now, text: `Documents reviewed. Follow-up query ${id} raised.` });
        msg = `Follow-up query ${id} raised`;
        break;
      }
      case "approve": {
        const amt = Number(form.get("amount") || c.claimedAmount);
        c.approvedAmount = Math.max(0, Math.round(amt));
        c.status = "APPROVED";
        c.history.push({ at: now, text: `Claim approved for ₹${c.approvedAmount.toLocaleString("en-IN")}` });
        msg = "Claim approved";
        break;
      }
      case "pay":
        c.utr = `SBIN${Math.floor(1e9 + Math.random() * 9e9)}`;
        c.status = "PAID";
        c.history.push({ at: now, text: `Payment released by NEFT. UTR ${c.utr}` });
        msg = "Payment marked as released";
        break;
      default:
        msg = "Unknown action";
    }
  });
  return back(msg);
}
