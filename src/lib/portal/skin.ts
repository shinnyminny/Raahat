import type { LayoutVariant, Skin } from "./types";
import { SKINS } from "./types";

export interface SkinConfig {
  name: string;
  short: string;
  kind: string;
  helpline: string;
}

export const SKIN: Record<Skin, SkinConfig> = {
  medilink: {
    name: "MediLink Health TPA",
    short: "MediLink",
    kind: "Third Party Administrator – Reimbursement Services",
    helpline: "1800 000 1111 (sandbox)",
  },
  carewell: {
    name: "Carewell Health Insurance",
    short: "Carewell",
    kind: "Customer self-help portal",
    helpline: "1800 000 2222 (sandbox)",
  },
};

export function asSkin(s: string): Skin | null {
  return (SKINS as string[]).includes(s) ? (s as Skin) : null;
}

// Wording and ordering change per layout variant so the demo can show that
// Raahat does not depend on one fixed page layout.
export interface VariantText {
  submit: string;
  itemPrefix: string;
  respondCta: string;
  remarksLabel: string;
  otherLabel: string;
  order: (n: number) => number[];
  cookieBanner: boolean;
}

export const VARIANT: Record<LayoutVariant, VariantText> = {
  A: {
    submit: "Submit response",
    itemPrefix: "Upload for",
    respondCta: "Respond to query",
    remarksLabel: "Remarks (optional)",
    otherLabel: "Any other supporting document",
    order: (n) => Array.from({ length: n }, (_, i) => i),
    cookieBanner: false,
  },
  B: {
    submit: "Send documents",
    itemPrefix: "Attach document –",
    respondCta: "Upload pending documents",
    remarksLabel: "Message to claims team",
    otherLabel: "Additional document",
    order: (n) => Array.from({ length: n }, (_, i) => n - 1 - i),
    cookieBanner: false,
  },
  C: {
    submit: "Upload & submit",
    itemPrefix: "Document required:",
    respondCta: "Reply with documents",
    remarksLabel: "Your comments",
    otherLabel: "Other attachment",
    order: (n) => {
      const all = Array.from({ length: n }, (_, i) => i);
      return [...all.filter((i) => i % 2 === 1), ...all.filter((i) => i % 2 === 0)];
    },
    cookieBanner: true,
  },
};

export function inr(n: number) {
  return "₹" + n.toLocaleString("en-IN");
}

export function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function fmtDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function ackNumber() {
  const n = Math.floor(100000 + Math.random() * 899999);
  return `ACK-${new Date().getFullYear()}-${n}`;
}

export function sessionCookie(skin: Skin) {
  return `pt_${skin}`;
}
