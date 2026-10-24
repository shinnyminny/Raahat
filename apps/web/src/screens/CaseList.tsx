import { useEffect, useState } from "react";
import { api, type Case } from "../api";
import { outcomeOf, stageIndexOf, stateTurn } from "../stateLabels";
import { Journey, StatusPill } from "../StatusPill";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function CaseList() {
  const [cases, setCases] = useState<Case[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listCases().then(setCases, (e) => setError(e.message));
  }, []);

  if (error) return <p className="error">Couldn't load your cases: {error}</p>;
  if (!cases) return <p className="loading">Loading your cases…</p>;

  if (cases.length === 0) {
    return (
      <section className="welcome">
        <p className="eyebrow">When the insurer asks for more</p>
        <h1>Answer the insurer's document request, one step at a time</h1>
        <p className="lede">
          Raahat reads the insurer's request, explains it in plain words, checks your documents, drafts what to ask the hospital,
          and submits only what you approve. It tells you honestly where things stand: uploaded is not cleared, and cleared is not paid.
        </p>
        <a href="#/new" className="button">Start with your claim number</a>
      </section>
    );
  }

  // Waiting on you first, then in progress, then waiting on the insurer, then complete.
  const rank = (c: Case) => (outcomeOf(c) === "paid" ? 4 : outcomeOf(c) === "decided" ? 2 : { you: 0, raahat: 1, insurer: 2, done: 3 }[stateTurn[c.state]]);
  const sorted = [...cases].sort((a, b) => rank(a) - rank(b) || b.updated_at.localeCompare(a.updated_at));
  const waiting = cases.filter((c) => stateTurn[c.state] === "you").length;

  return (
    <>
      <div className="list-head">
        <h1>Your cases</h1>
        <p className="muted">{waiting ? `${waiting} waiting for you` : "Nothing waiting for you right now"}</p>
      </div>
      <ul className="case-cards">
        {sorted.map((c) => (
          <li key={c.id}>
            <a href={`#/cases/${c.id}`} className={`case-card turn-${stateTurn[c.state]}${outcomeOf(c) === "paid" ? " complete" : ""}`}>
              <div className="case-card-top">
                <span className="claim-id claim-id-sm">{c.claim_id}</span>
                <StatusPill c={c} />
              </div>
              <p className="case-card-query">{c.understanding?.plainLanguage ?? c.query_text}</p>
              <Journey index={stageIndexOf(c.state)} compact />
              <p className="fine">Updated {when(c.updated_at)}</p>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
