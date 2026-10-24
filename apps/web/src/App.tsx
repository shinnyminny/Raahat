import { useHashRoute } from "./router";
import { CaseList } from "./screens/CaseList";
import { CaseView } from "./screens/CaseView";
import { NewCase } from "./screens/NewCase";

export function App() {
  const route = useHashRoute();
  const caseMatch = route.match(/^\/cases\/([\w-]+)$/);

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand" aria-label="Raahat, all cases">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="3" y="3" width="26" height="26" rx="7" fill="currentColor" />
            <path d="M10 16.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="brand-name">Raahat</span>
          <span className="brand-sub">claim paperwork, one step at a time</span>
        </a>
        {route !== "/new" && <a href="#/new" className="button button-small">New case</a>}
      </header>
      <main>
        {route === "/new" ? <NewCase /> : caseMatch ? <CaseView id={caseMatch[1]} /> : <CaseList />}
      </main>
    </div>
  );
}
