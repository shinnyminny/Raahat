import type { Case } from "./api";
import { outcomeLabel, outcomeOf, stateLabel, stateTurn, turnLabel, type Turn } from "./stateLabels";

type PillCase = Pick<Case, "state" | "claim_decision" | "payment_status">;

export function StatusPill({ c }: { c: PillCase }) {
  const outcome = outcomeOf(c);
  // Cleared with a decision but no payment yet: the next move is the insurer's.
  const turn: Turn = outcome === "decided" ? "insurer" : stateTurn[c.state];
  return (
    <span className={`pill pill-${turn}`}>
      <span className="pill-turn">{turnLabel[turn]}</span>
      {outcome ? outcomeLabel[outcome] : stateLabel[c.state]}
    </span>
  );
}

export function Journey({ index, compact = false }: { index: number; compact?: boolean }) {
  const labels = ["Understand", "Find documents", "Review", "Respond", "Insurer outcome"];
  return (
    <ol className={`journey${compact ? " journey-compact" : ""}`} aria-label="Progress">
      {labels.map((l, i) => (
        <li key={l} className={i < index ? "done" : i === index ? "current" : ""} aria-current={i === index ? "step" : undefined}>
          <span>{l}</span>
        </li>
      ))}
    </ol>
  );
}
