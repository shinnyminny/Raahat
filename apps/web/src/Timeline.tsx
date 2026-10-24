import type { Event } from "./api";
import { docTypeLabel } from "./api";
import { stateLabel } from "./stateLabels";

type Detail = Record<string, any> | null;

// Turns an evidence-log entry into a plain sentence, saying who did it and quoting the
// insurer verbatim where it applies.
function describe(e: Event, d: Detail): { who: string; text: string; extra?: string } {
  switch (e.type) {
    case "case_created":
      return {
        who: "You",
        text: `Started a case for claim ${d?.claimId ?? ""}`,
        extra: d?.querySource?.kind === "tinyfish"
          ? `Query${d?.requirements ? `, ${d.requirements} required documents and the guidelines` : " text"} read from the insurer's website by TinyFish`
          : "Query text pasted",
      };
    case "patient_read":
      return d?.found
        ? { who: "TinyFish", text: `Read the patient's record from the hospital's website`, extra: [d.uhid && `UHID ${d.uhid}`, d.ipNumber && `admission ${d.ipNumber}`, `${d.documents} records listed`].filter(Boolean).join(" · ") }
        : { who: "TinyFish", text: "Couldn't find this admission on the hospital's website" };
    case "not_held_changed":
      return { who: "You", text: d?.notHeld ? "Said you don't have a required document" : "Took back \"I don't have this\"" };
    case "hospital_fetch_started":
      return {
        who: "You",
        text: `Asked TinyFish to get documents from ${d?.hospital ?? "the hospital"}`,
        extra: (d?.items ?? []).map((i: any) => `${docTypeLabel[i.type] ?? i.type}${i.rejectedRemark ? " (corrected copy)" : ""}`).join(", "),
      };
    case "hospital_fetch_done":
      return {
        who: "TinyFish",
        text: "Got documents from the hospital's website",
        extra: (d?.outcomes ?? []).map((o: any) => `${o.label}: ${o.outcome}${o.requestNo ? ` (request ${o.requestNo})` : ""}`).join(" · "),
      };
    case "document_added":
      return {
        who: d?.from?.kind === "hospital" ? "TinyFish" : "You",
        text: `Added ${d?.name ?? "a document"}${d?.from?.kind === "hospital" ? ` from ${d.from.portal ?? d.from.hospital}` : ""}`,
        extra: [d?.docType && docTypeLabel[d.docType], d?.classifiedBy && `read by ${d.classifiedBy}`, d?.sha256 && `SHA-256 ${String(d.sha256).slice(0, 12)}…`]
          .filter(Boolean)
          .join(" · "),
      };
    case "hospital_request_drafted":
      return { who: "Raahat", text: "Drafted a request to the hospital", extra: d?.subject };
    case "insurer_status_observed":
      return {
        who: d?.source === "tinyfish" ? "TinyFish" : "You",
        text: `Insurer's website says the query is "${d?.insurer_query_status ?? "?"}"`,
        extra: [d?.insurer_remark && `Remark: "${d.insurer_remark}"`, d?.claim_decision && `Decision: "${d.claim_decision}"`, d?.payment_status && `Payment: "${d.payment_status}"`]
          .filter(Boolean)
          .join(" · ") || undefined,
      };
    case "state_changed": {
      const to = stateLabel[e.to_state as keyof typeof stateLabel] ?? e.to_state;
      if (e.to_state === "RESPONSE_UPLOADED") {
        return { who: d?.method === "tinyfish" ? "TinyFish" : "You", text: `Response uploaded: acknowledgement ${d?.ackNo ?? ""}`, extra: "Uploaded is not the same as cleared" };
      }
      if (e.to_state === "APPROVED" && e.from_state === "AWAITING_APPROVAL") {
        return { who: "You", text: "Approved the response and its exact files" };
      }
      if (e.to_state === "APPROVED" && d?.error) return { who: "TinyFish", text: "Submission stopped; nothing was sent", extra: String(d.error).replace(/^HANDOFF:\s*/, "") };
      if (e.to_state === "SUBMITTING") return { who: d?.method === "tinyfish" ? "TinyFish" : "You", text: "Started submitting on the insurer's website" };
      if (e.to_state === "QUERY_UNDERSTOOD") return { who: "Gemini", text: "Explained the query", extra: d?.plainLanguage };
      if (e.to_state === "QUERY_CLEARED") return { who: "Insurer", text: "Query cleared", extra: `Insurer's words: "${d?.queryStatus ?? ""}"` };
      if (e.to_state === "QUERY_REOPENED") {
        const rej = (d?.rejectedDocuments ?? []) as { fileName: string; remark: string }[];
        return {
          who: "Insurer",
          text: rej.length ? `Rejected ${rej.map((r) => r.fileName).join(", ")}` : "Query reopened",
          extra: rej.length ? rej.map((r) => `"${r.remark}"`).join(" ") : `Insurer's words: "${d?.queryStatus ?? ""}"`,
        };
      }
      return { who: "Raahat", text: to ?? "Updated", extra: d?.reason };
    }
    default:
      return { who: "Raahat", text: e.type.replace(/_/g, " ") };
  }
}

export function Timeline({ events }: { events: Event[] }) {
  return (
    <ol className="timeline">
      {events
        .slice()
        .reverse()
        .map((e) => {
          const d: Detail = e.detail ? JSON.parse(e.detail) : null;
          const { who, text, extra } = describe(e, d);
          return (
            <li key={e.id} className={`tl-${who.toLowerCase()}`}>
              <span className="tl-who">{who}</span>
              <div>
                <p className="tl-text">{text}</p>
                {extra && <p className="tl-extra">{extra}</p>}
                <time>{new Date(e.created_at).toLocaleString("en-IN")}</time>
              </div>
            </li>
          );
        })}
    </ol>
  );
}
