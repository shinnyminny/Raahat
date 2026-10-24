# Raahat

*Raahat means relief.* After a hospital discharge, an insurer often asks the family for more documents before it will pay a reimbursement claim. Raahat helps the family member handling the claim to:
- understand exactly what the insurer is asking for;
- get the genuine document;
- approve a response;
- have it submitted;
- see whether the insurer has actually cleared the query.

Team Muvolt, HackIIITD / Esya '26.

> "Response uploaded", "query cleared", "claim approved" and "money received" are separate states. Raahat never moves one because of another. Claim decision and payment are only ever the insurer's own words.

## How it works
| Step | Who | How |
|---|---|---|
| Read the query from the insurer's website | **TinyFish agent** | Reads the claim's Queries tab word for word. A live view of its browser is shown in the app |
| Explain the query | **Gemini** | Plain-language meaning, the document needed, what it must show, and the next step |
| Read each document | **Gemini** | Document type and visible facts: line items, hospital-issued, stamp, patient, IP or bill number, dates, total |
| Decide whether a document answers the query | **Rules** (`apps/server/src/match.ts`) | Gemini only describes documents; deterministic rules decide. Documents the insurer already rejected never count again |
| Ask the hospital, and reply to the insurer | **Gemini** | Drafts that the caregiver reviews and sends themselves |
| Approve | **The caregiver** | Approves the exact files, which are fingerprinted with SHA-256. Changing a file afterwards blocks submission |
| Submit | **TinyFish browser + Playwright** | Scripted, not improvised: attaches exactly the approved files, ticks the declaration, checks the acknowledgement lists every file, and keeps a screenshot |
| Check status | **TinyFish agent** | Copies the insurer's wording. Only "Resolved" or "Reopened" moves the case. Placeholders like "Not decided yet" never become a decision |
| Public guidance | **TinyFish agent** | Niva Bupa's real claim document checklist, with a source link. Reference only |

Raahat never contacts the hospital, never reads or types an OTP, and never puts the portal password into an AI agent's instructions.

## Repository layout
| Path | Purpose |
|---|---|
| `apps/web` | Caregiver app (React + Vite + TypeScript) |
| `apps/server` | Cases, evidence log, Gemini, rules, TinyFish orchestration (Node + Express + `node:sqlite`) |
| `apps/mock-portal` | **Kavach Health Insurance**, a fictional sandbox insurer portal with a back office (Express + EJS; Supabase when deployed) |
| `fixtures` | Synthetic documents for demo case DEMO-RH-001 ([details](fixtures/README.md)) |

## Setup
Requires **Node 22.5+**, because the server uses the built-in `node:sqlite`.

```bash
npm install
cp .env.example apps/server/.env     # then fill it in (see below)
```

`apps/server/.env` (gitignored):

| Variable | What it is |
|---|---|
| `TINYFISH_API_KEY` | From https://agent.tinyfish.ai/api-keys |
| `GEMINI_API_KEY` | Google AI Studio key |
| `GEMINI_MODEL` | Optional. Comma-separated models tried in order (default `gemini-3-flash-preview,gemini-flash-lite-latest,gemini-3.1-flash-lite`). A model over its quota is skipped for a minute |
| `PORTAL_URL` | Public URL of the sandbox portal, e.g. `https://kavach-sandbox-portal.vercel.app` |
| `PORTAL_POLICY_NO` / `PORTAL_PASSWORD` | Sandbox portal login (must match the portal's `PORTAL_PASSWORD`) |
| `BACKOFFICE_KEY` | The portal back office key (used by the e2e test) |
| `AGENT_LOGIN_SECRET` | Shared with the portal. Signs the short-lived link TinyFish agents start from |

TinyFish runs in the cloud, so it needs the **deployed** portal. A portal on `localhost` is only good for manual testing.

## Running
```bash
npm run dev:server     # Raahat API on http://localhost:5000
npm run dev:web        # caregiver app on http://localhost:5173
npm run dev:portal     # optional: sandbox portal on http://localhost:4000 (file storage)
```

Portal back office: `<PORTAL_URL>/backoffice?key=<BACKOFFICE_KEY>`. From there you can:
- resolve or reopen a query (with a remark);
- approve a claim (with deductions) or settle it (with a UTR);
- reset the demo data;
- toggle the auto-reviewer and OTP login. When OTP login is on, the pending OTP is shown here.

## Demo script (about 5 minutes)
1. **Reset.** In the back office, click **Reset demo data**. Make sure OTP login is off.
2. **Fetch.** In Raahat, go to **New case**, enter `CLM-DEMO-RH-001`, and click **Fetch from insurer**. The TinyFish live view reads the Queries tab, and the request appears word for word.
3. **Explain and match.** Add `fixtures/bill_summary.pdf` and `fixtures/payment_receipt.pdf`, then click **Explain this request**.
   - Gemini explains the query.
   - Each document is rejected with a reason, and the itemised bill shows as still needed.
   - Open **Niva Bupa's public claim checklist**; the "detailed break up bill" item is highlighted.
4. **Ask the hospital.** Click **Draft request to hospital**. The letter cites the patient, IP number, bill number and dates read from the PDFs.
5. **The genuine document arrives.** Add `fixtures/itemised_final_bill.pdf`. It now answers the request. The reply is prefilled, then go to **Review next step**.
6. **Approve.** Check the exact file, its fingerprint and "Genuine hospital document", tick the approval, and click **Approve response**.
7. **Submit.** Click **Submit with TinyFish**. It logs in, attaches the file, declares, submits and keeps the acknowledgement. The status badges now read **Uploaded ✓ / Query: under review**.
8. **The insurer acts.** In the back office, click **Mark query resolved**. In Raahat, click **Check status now**. Only "Query cleared" changes; decision and payment stay "Not yet".
9. **Honesty beats (optional):**
   - **Reopen:** before step 8, click **Reopen with remark** instead. Raahat shows the remark, and the sent file no longer counts.
   - **OTP:** turn on **Require OTP at login**. Submit or fetch stops with "Your turn" instead of trying to get past the OTP.

More claims to try: `CLM-DEMO-RH-003` to `008` cover other paths. They include a document you already have, a chemist bill, a cancelled cheque, operation notes only the hospital can issue, and a reopen. The table in [fixtures/README.md](fixtures/README.md) lists which files to use for each.

Backup: record a run of the script above ahead of time. TinyFish runs take about 40 s, a submit about 45 s, and the guidance lookup about 4 minutes, but its result is cached after the first run.

## Tests
```bash
npm test -w apps/server              # unit tests: state machine, matching rules, insurer-wording guards
npm run e2e -w apps/server           # full demo against the live portal (real Gemini + TinyFish, about 4 min)
npm run e2e -w apps/server -- --otp  # ...plus the OTP handoff
npm run spike -w apps/server -- <portal-url>   # the original TinyFish upload spike
```
`e2e` needs `npm run dev:server` running. It resets the live portal before and after.

## Deploying the sandbox portal
1. Create a Supabase project on the free plan and run [`apps/mock-portal/supabase/schema.sql`](apps/mock-portal/supabase/schema.sql) in its SQL editor. This creates a locked-down `kavach_state` table and a private `kavach-uploads` bucket.
2. Create a Vercel project with Root Directory `apps/mock-portal` and framework "Other". Set these environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY` (the `sb_secret_…` key)
   - `PORTAL_PASSWORD`
   - `BACKOFFICE_KEY`
   - `SESSION_SECRET`
   - `AGENT_LOGIN_SECRET`
   - Optional: `PORTAL_COOKIE_BANNER=0` and `PORTAL_WELCOME_MODAL=0` turn off the site noise.
3. Run `vercel deploy --prod` from `apps/mock-portal`.

## Limits, stated plainly
- **Sandbox only.** The insurer portal is the fictional sandbox. No real insurer portal has been tested, and real sign-ins (OTP, captcha) are handed to the caregiver, not automated.
- **Agent sign-in.** TinyFish agents sign in to the sandbox through a short-lived signed link. TinyFish's saved browser profiles kept the login cookie, but agent runs still started logged out. A real portal would need a supported sign-in or the handoff.
- **AI wording isn't trusted blindly.** Agents sometimes copy placeholder text or misread a field, so the insurer's wording passes through deterministic guards (`apps/server/src/state.ts`). Agents also sometimes click the wrong thing; the portal's logout asks for confirmation.
- **No guarantees.** Raahat can't overturn an exclusion, create a clinical record, or guarantee reimbursement. All names, documents and amounts in the demo are synthetic.

## History
- **Spike (24-Oct-2026):** a TinyFish remote browser driven by Playwright over CDP uploaded the fixture to the live portal. The stored file was byte-for-byte identical, with acknowledgement `ACK-KHI-2026-444349`. That proved automated submission needs no fallback.
- The full build plan and phase-by-phase commits are on the `dev` branch.
