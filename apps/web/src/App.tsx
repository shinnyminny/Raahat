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
        <a href="#/" className="brand">
          Raahat <span className="brand-sub">means relief</span>
        </a>
        <a href="#/new" className="button button-small">New case</a>
      </header>
      <main>
        {route === "/new" ? <NewCase /> : caseMatch ? <CaseView id={caseMatch[1]} /> : <CaseList />}
      </main>
    </div>
  );
}
