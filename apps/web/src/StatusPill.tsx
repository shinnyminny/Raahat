import type { CaseState } from "./api";
import { stateLabel, stateTurn, turnLabel } from "./stateLabels";

export function StatusPill({ state }: { state: CaseState }) {
  const turn = stateTurn[state];
  return (
    <span className={`pill pill-${turn}`}>
      <span className="pill-turn">{turnLabel[turn]}</span>
      {stateLabel[state]}
    </span>
  );
}

export function Journey({ index, compact = false }: { index: number; compact?: boolean }) {
  const labels = ["Understand", "Find document", "Review", "Respond", "Insurer outcome"];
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
