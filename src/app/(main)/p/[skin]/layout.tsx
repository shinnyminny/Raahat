import Link from "next/link";
import { notFound } from "next/navigation";
import "../portal.css";
import { getState } from "@/lib/portal/store";
import { asSkin, SKIN, VARIANT } from "@/lib/portal/skin";
import { portalUser } from "@/lib/portal/session";
import CookieBanner from "./CookieBanner";

export default async function PortalLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ skin: string }>;
}) {
  const { skin: raw } = await params;
  const skin = asSkin(raw);
  if (!skin) notFound();
  const cfg = SKIN[skin];
  const state = await getState();
  const v = VARIANT[state.layout];
  const user = await portalUser(skin);

  const links = (
    <>
      <Link href={`/p/${skin}`}>Home</Link>
      <Link href={`/p/${skin}/claims`}>My claims</Link>
      <Link href={`/p/${skin}/track`}>Track claim</Link>
      <a href="#" aria-disabled="true">Network hospitals</a>
      <a href="#" aria-disabled="true">Contact us</a>
      {user ? <a href={`/api/portal/logout?skin=${skin}`}>Logout</a> : null}
    </>
  );

  return (
    <div className={`pt pt-${skin} layout-${state.layout}`}>
      <div className="sandbox-strip">
        Sandbox portal for demonstration. {cfg.name} is a fictional company. No real policies or claims.
      </div>
      <header className="top">
        <div className="wrap">
          <Link href={`/p/${skin}`} className="brand" style={{ textDecoration: "none" }}>
            {cfg.name}
            <small>{cfg.kind}</small>
          </Link>
          <div style={{ fontSize: 12, textAlign: "right" }}>
            {user ? <>Logged in: +91 {user.replace(/^(\d{2})\d{6}/, "$1XXXXXX")}</> : <>Helpline {cfg.helpline}</>}
          </div>
        </div>
      </header>
      <nav className="menu" aria-label="Main">
        <div className="wrap">{links}</div>
      </nav>
      <div className="wrap shell">
        {state.layout === "C" ? (
          <nav className="side" aria-label="Sections">
            {links}
          </nav>
        ) : null}
        <main className={skin === "medilink" ? "" : ""}>{children}</main>
      </div>
      <footer>
        <div className="wrap">
          © 2026 {cfg.name} (sandbox). Grievances: write to the grievance officer or the IRDAI Bima Bharosa portal.
        </div>
      </footer>
      {v.cookieBanner ? <CookieBanner /> : null}
    </div>
  );
}
