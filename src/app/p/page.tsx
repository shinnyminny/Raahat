import Link from "next/link";

export const metadata = { title: "Sandbox insurer portals" };

export default function PortalIndex() {
  return (
    <main className="mx-auto max-w-xl p-8 font-sans text-slate-900">
      <h1 className="text-xl font-bold">Sandbox insurer portals</h1>
      <p className="mt-2 text-slate-600">
        Two fictional portals with different layouts that serve the same demo claim. Raahat works on either.
      </p>
      <ul className="mt-6 space-y-3">
        <li>
          <Link className="text-blue-700 underline" href="/p/medilink">
            MediLink Health TPA
          </Link>{" "}
          – dense, table-heavy TPA portal
        </li>
        <li>
          <Link className="text-blue-700 underline" href="/p/carewell">
            Carewell Health Insurance
          </Link>{" "}
          – card-style insurer self-help portal
        </li>
        <li>
          <Link className="text-blue-700 underline" href="/admin">
            Claims reviewer desk
          </Link>{" "}
          – clear the query or raise a follow-up
        </li>
      </ul>
    </main>
  );
}
