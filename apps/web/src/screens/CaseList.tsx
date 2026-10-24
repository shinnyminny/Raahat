import { useEffect, useState } from "react";
import { api, type Case } from "../api";
import { stateLabel } from "../stateLabels";

export function CaseList() {
  const [cases, setCases] = useState<Case[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listCases().then(setCases, (e) => setError(e.message));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!cases) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>Your claim queries</h1>
      {cases.length === 0 ? (
        <section className="card empty">
          <p>No cases yet. When your insurer asks for more documents, start a case and Raahat will help you answer it.</p>
          <a href="#/new" className="button">Start a case</a>
        </section>
      ) : (
        <ul className="case-list">
          {cases.map((c) => (
            <li key={c.id}>
              <a href={`#/cases/${c.id}`} className="card case-row">
                <span className="case-claim">{c.claim_id}</span>
                <span className="case-query">{c.query_text}</span>
                <span className="chip">{stateLabel[c.state]}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
