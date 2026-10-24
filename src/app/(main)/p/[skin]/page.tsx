import Link from "next/link";
import { redirect } from "next/navigation";
import { asSkin, SKIN } from "@/lib/portal/skin";
import { portalUser } from "@/lib/portal/session";
import { SANDBOX_OTP } from "@/lib/portal/seed";

export default async function PortalLogin({
  params,
  searchParams,
}: {
  params: Promise<{ skin: string }>;
  searchParams: Promise<{ mobile?: string; error?: string }>;
}) {
  const skin = asSkin((await params).skin)!;
  const sp = await searchParams;
  if (await portalUser(skin)) redirect(`/p/${skin}/claims`);
  const mobile = (sp.mobile || "").replace(/\D/g, "").slice(-10);
  const otpStep = mobile.length === 10;

  return (
    <section className="card" style={{ maxWidth: 520 }}>
      <h1>Customer login</h1>
      <p className="muted">
        Log in with your registered mobile number to view claim status, respond to document queries and download
        letters.
      </p>
      {sp.error ? <div className="notice err">{sp.error}</div> : null}

      {!otpStep ? (
        <form method="get" action={`/p/${skin}`}>
          <fieldset>
            <legend>Step 1 of 2</legend>
            <label htmlFor="mobile">Registered mobile number</label>
            <br />
            <input id="mobile" name="mobile" type="tel" inputMode="numeric" placeholder="10-digit mobile" required />
            <p style={{ marginTop: 12 }}>
              <button className="btn primary" type="submit">
                Get OTP
              </button>
            </p>
          </fieldset>
        </form>
      ) : (
        <form method="post" action="/api/portal/login">
          <input type="hidden" name="skin" value={skin} />
          <input type="hidden" name="mobile" value={mobile} />
          <div className="notice info">
            Sandbox: SMS delivery is switched off. Your one-time password is <strong>{SANDBOX_OTP}</strong>.
          </div>
          <fieldset>
            <legend>Step 2 of 2</legend>
            <p>
              OTP sent to +91 {mobile.slice(0, 2)}XXXXXX{mobile.slice(-2)}.{" "}
              <Link href={`/p/${skin}`}>Change number</Link>
            </p>
            <label htmlFor="otp">Enter OTP</label>
            <br />
            <input id="otp" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" required />
            <p style={{ marginTop: 12 }}>
              <button className="btn primary" type="submit">
                Verify and login
              </button>
            </p>
          </fieldset>
        </form>
      )}
      <p className="muted" style={{ fontSize: 12 }}>
        Don&apos;t want to log in? <Link href={`/p/${skin}/track`}>Track a claim</Link> with your claim and policy
        number. For help call {SKIN[skin].helpline}.
      </p>
    </section>
  );
}
