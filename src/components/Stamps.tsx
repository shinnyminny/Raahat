"use client";

import { useEffect, useRef, useState } from "react";
import type { FourState } from "@/lib/raahat/types";

const STATES: { key: FourState; label: string; color: string }[] = [
  { key: "uploaded", label: "Response uploaded", color: "var(--ink)" },
  { key: "cleared", label: "Query cleared", color: "var(--cleared)" },
  { key: "approved", label: "Claim approved", color: "var(--cleared)" },
  { key: "paid", label: "Money received", color: "var(--cleared)" },
];

// The four claim states stay separate on purpose: uploading a document is not
// the same as the insurer clearing the query, approving or paying the claim.
export default function Stamps({ done, compact = false }: { done: Record<FourState, boolean>; compact?: boolean }) {
  const prev = useRef(done);
  const [landed, setLanded] = useState<FourState | null>(null);
  useEffect(() => {
    const k = STATES.find((s) => done[s.key] && !prev.current[s.key])?.key ?? null;
    prev.current = done;
    if (k) {
      setLanded(k);
      const t = setTimeout(() => setLanded(null), 900);
      return () => clearTimeout(t);
    }
  }, [done]);

  return (
    <ol className={`flex flex-wrap items-center ${compact ? "gap-2" : "gap-3"}`} aria-label="Claim progress">
      {STATES.map((s) => (
        <li key={s.key}>
          <span
            className={`stamp ${done[s.key] ? "" : "off"} ${landed === s.key ? "just-landed" : ""}`}
            style={done[s.key] ? { color: s.color } : undefined}
          >
            {done[s.key] ? (
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 6.5 5 9.5 10 2.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            ) : null}
            {s.label}
            <span className="sr-only">{done[s.key] ? " – done" : " – not yet"}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
