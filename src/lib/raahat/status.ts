import type { StatusSnapshot } from "./types";

// Parses the public claim-tracking page (as markdown from TinyFish Fetch).
const CLAIM_CODES = "QUERY_RAISED|RESPONSE_RECEIVED|QUERY_CLEARED|UNDER_ASSESSMENT|APPROVED|PAID|REJECTED";

export function parseStatus(text: string): Omit<StatusSnapshot, "fetched_at"> {
  const flat = text.replace(/\r/g, "");
  const claimCode = flat.match(new RegExp(`Status code\\W+(${CLAIM_CODES})\\b`))?.[1] ?? "";
  const claimLabel = flat.match(/Claim status\W+([^\n|]+)/)?.[1]?.trim() ?? "";
  const queries: StatusSnapshot["queries"] = [];
  const rowRe = /(QRY-\d+)[\s\S]{0,160}?\b(OPEN|RESPONDED|CLEARED|SUPERSEDED)\b[\s\S]{0,80}?(ACK-\d{4}-\d+|–)/g;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(flat))) {
    if (!queries.some((q) => q.id === m![1])) queries.push({ id: m[1], status_code: m[2], ack: m[3].startsWith("ACK") ? m[3] : null });
  }
  return {
    claim_status_code: claimCode,
    claim_status_label: claimLabel,
    queries,
    approved_amount: flat.match(/Amount approved\W+(₹\s?[\d,]+)/)?.[1],
    utr: flat.match(/\(UTR\)\W+([A-Z0-9]{8,})/)?.[1],
    raw_excerpt: flat.slice(0, 600),
  };
}
