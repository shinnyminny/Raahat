# Raahat

*Raahat means relief.* After a hospital discharge, an insurer often asks the family for more documents before it will pay a reimbursement claim. Raahat helps the family member handling the claim to:
- see everything the insurer requires for the claim, in the insurer's own words;
- sort the documents they have into needed and not needed;
- get anything missing straight from the hospital's records website;
- approve and submit the full set;
- follow the insurer's per-document decisions, replacing any rejected document, until the query is cleared.

Team Muvolt, HackIIITD / Esya '26.

> "Response uploaded", "query cleared", "claim approved" and "money received" are separate states. Raahat never moves one because of another. Claim decision and payment are only ever the insurer's own words.

## How it works
| Step | Who | How |
|---|---|---|
| Pick the insurer and the hospital | **The caregiver** | Kavach (insurer) and Sunrise Multispeciality Hospital are live sandboxes; the other names are listed for the demo and fall back to manual steps |
| Read what the insurer requires | **TinyFish agent** | Reads the claim's open query, its required documents and the insurer's guidelines from Kavach, word for word. Shown read-only, with a live view of the agent's browser |
| Read the patient's record | **TinyFish agent** | Opens Sunrise MyRecords and copies the patient's profile and the claim's admission for the patient card |
| Read each document | **Gemini** | Document type and visible facts: line items, hospital-issued, stamp or signature, patient, IP or bill number, dates, total |
| Sort documents into needed / not needed | **Rules** (`apps/server/src/match.ts`) | Gemini only describes documents; deterministic rules match them to each requirement. Files the insurer rejected never count again; files it accepted aren't resent |
| Get missing documents | **TinyFish browser + Playwright** | For each document the family ticks "I don't have this": downloads it from the admission's records on Sunrise MyRecords or, if it isn't there, asks the records desk, quoting the insurer |
| Reply to the insurer | **Gemini** | A short draft the caregiver can edit |
| Approve | **The caregiver** | Approves the exact files, fingerprinted with SHA-256. Changing a file afterwards blocks submission |
| Submit | **TinyFish browser + Playwright** | Scripted: one row per file with its document type, ticks the declaration, checks the acknowledgement lists every file, and keeps a screenshot |
| Check status | **TinyFish agent** | Copies the insurer's wording, including each rejected file and its remark. Only "Resolved" or "Reopened" moves the case |
| Replace a rejected document | **TinyFish browser + Playwright** | Re-requests it from Sunrise's records desk with the insurer's remark; the desk issues a certified (signed and stamped) copy, which goes back through approval and submission |

Raahat never reads or types an OTP and never puts a password into an AI agent's instructions. It reaches the hospital only through the hospital's records website, and only for the claim's admission; for hospitals without one it drafts a letter for the family to send.

## Repository layout
| Path | Purpose |
|---|---|
| `apps/web` | Caregiver app (React + Vite + TypeScript) |
| `apps/server` | Cases, evidence log, Gemini, rules, TinyFish orchestration (Node + Express + `node:sqlite`) |
| `apps/mock-portal` | **Kavach Health Insurance**, a fictional sandbox insurer portal with a back office (Express + EJS; Supabase when deployed) |
| `apps/hospital-portal` | **Sunrise MyRecords**, the fictional Sunrise Multispeciality Hospital's patient-records sandbox. Its records desk takes requests only through a signed-in API, not on the pages (Express + EJS + pdf-lib; Supabase when deployed) |
| `fixtures` | Synthetic documents the family holds for each demo claim ([details](fixtures/README.md)) |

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
| `PORTAL_URL` | Public URL of the insurer sandbox, e.g. `https://kavach-sandbox-portal.vercel.app` |
| `PORTAL_POLICY_NO` / `PORTAL_PASSWORD` | Insurer sandbox login (must match the portal's `PORTAL_PASSWORD`) |
| `BACKOFFICE_KEY` | The insurer back office key (used by the e2e test) |
| `HOSPITAL_URL` | Public URL of the hospital sandbox, e.g. `https://sunrise-records-sandbox.vercel.app` |
| `HOSPITAL_DESK_KEY` | The hospital records desk key (used by the e2e test) |
| `AGENT_LOGIN_SECRET` | Shared with both sandboxes. Signs the short-lived link TinyFish agents start from |

TinyFish runs in the cloud, so it needs the **deployed** sandboxes. Sandboxes on `localhost` are only good for manual testing.

## Running
```bash
npm run dev:server                      # Raahat API on http://localhost:5000
npm run dev:web                         # caregiver app on http://localhost:5173
npm run dev:portal                      # optional: insurer sandbox on http://localhost:4000 (file storage)
npm run dev -w apps/hospital-portal     # optional: hospital sandbox on http://localhost:4100 (file storage)
```

Insurer back office: `<PORTAL_URL>/backoffice?key=<BACKOFFICE_KEY>`. From there you can:
- accept or reject each file of a response, with a remark (any rejection reopens the query), or accept them all;
- approve a claim (with deductions) or settle it (with a UTR);
- reset the demo data;
- toggle the auto-reviewer (it rejects provisional prints of documents that must be signed) and OTP login.

Hospital records desk: `<HOSPITAL_URL>/desk?key=<HOSPITAL_DESK_KEY>` shows every request and resets the demo.

## Demo script (about 8 minutes)
1. **Reset.** Reset demo data in the insurer back office and on the hospital records desk. Make sure OTP login is off.
2. **Start.** In Raahat, click **New case**. Insurer: Kavach; hospital: Sunrise. Enter `CLM-DEMO-RH-001` and click **Read requirements from Kavach**. The TinyFish live view reads the claim, and box 2 fills in, read-only: the query, the three required documents and the insurer's guidelines.
3. **Upload everything.** Add `fixtures/CLM-DEMO-RH-001/discharge_summary.pdf`, `payment_receipt.pdf`, `bill_summary.pdf` and `discharge_prescription.pdf`, then **Check my documents**.
   - The patient card fills in from Sunrise MyRecords (TinyFish live view while it reads).
   - Discharge summary and receipt are **needed**; the bill summary and prescription are **not needed**, each with a reason.
   - The itemised final bill is **missing**.
4. **"I don't have this."** Tick it for the itemised bill and click **Get it from Sunrise MyRecords**. TinyFish downloads the bill the hospital holds: a provisional, unsigned print. Raahat warns that it can't see a stamp, but it doesn't block.
5. **Approve and submit.** Check the reply, review the three files and their fingerprints, approve, and **Submit with TinyFish**. Kavach's form gets one row per file, each with its type.
6. **The insurer rejects the bill.** In the back office, set the itemised bill to **Reject** with a remark such as *"Provisional print, not signed and stamped by the hospital."* and accept the others. In Raahat, click **Check status now**: the case is reopened, the bill shows the insurer's remark, and the other two show as accepted.
7. **Corrected copy.** Click **Get corrected copies**. TinyFish asks Sunrise's records desk, quoting the remark; the desk issues a **certified copy**, signed and sealed. Only that file is queued to send.
8. **Resubmit and clear.** Approve, submit, accept it in the back office, and **Check status now**. Only now is the query cleared; decision and payment stay "Not yet".
9. **Honesty beats (optional):** turn on **Require OTP at login**, and a read or submit stops with "Your turn" instead of trying to get past the OTP. Pick a demo-only hospital, and a missing document gets a drafted letter instead of a fetch.

More claims to try: `CLM-DEMO-RH-003`, `005` and `006` are also Sunrise admissions, so their missing documents can be fetched; `004`, `007` and `008` are at demo-only hospitals. [fixtures/README.md](fixtures/README.md) lists what each family holds.

Backup: record a run of the script above ahead of time. TinyFish agent reads take 1 to 2 minutes; a scripted fetch or submit takes under a minute.

## Tests
```bash
npm test -w apps/server              # unit tests: state machine, requirement matching, insurer-wording guards
npm run e2e -w apps/server           # the full loop above against the live sandboxes (real Gemini + TinyFish, about 10 min)
npm run e2e -w apps/server -- --otp  # ...plus the OTP handoff
npx tsx --env-file=.env scripts/try-hospital-fetch.ts   # (in apps/server) the scripted Sunrise fetch on its own
```
`e2e` needs `npm run dev:server` running. It resets both live sandboxes before and after.

## Deploying the sandboxes
1. Create a Supabase project on the free plan and run [`apps/mock-portal/supabase/schema.sql`](apps/mock-portal/supabase/schema.sql) in its SQL editor. This creates a locked-down `kavach_state` table and a private `kavach-uploads` bucket. The hospital sandbox reuses both (its own row, files under `sunrise/`).
2. **Insurer:** a Vercel project with Root Directory `apps/mock-portal` and framework "Other", with `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (the `sb_secret_…` key), `PORTAL_PASSWORD`, `BACKOFFICE_KEY`, `SESSION_SECRET` and `AGENT_LOGIN_SECRET`. Optional: `PORTAL_COOKIE_BANNER=0` and `PORTAL_WELCOME_MODAL=0` turn off the site noise.
3. **Hospital:** a Vercel project with Root Directory `apps/hospital-portal`, with `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `DESK_KEY`. It has no sign-in.
4. Run `vercel deploy --prod` from each folder.

## Hosting Raahat itself
Raahat (web app and API) runs on Vercel as one project from the repository root, live at https://raahat-red.vercel.app.
- `vercel.json` builds the web app into `apps/web/dist` and bundles the API (`apps/server/src/app.ts`) into `apps/server/dist/app.mjs`, served by `api/index.mjs` for every `/api/*` request.
- **Storage:** hosted, Raahat can't keep SQLite or files on disk, so (when `VERCEL` is set, or `RAAHAT_STORE=supabase`) it stores cases, documents, the evidence log and runs as `raahat:*` rows in the same Supabase table as the sandboxes, and files under `raahat/` in the same private bucket. Locally it still uses SQLite and `apps/server/uploads`.
- **TinyFish jobs** keep running after the API replies through `waitUntil`, for up to 300 seconds (`maxDuration`).
- **Environment:** the same variables as `apps/server/.env` (TinyFish, Gemini, portal, hospital, Supabase, `AGENT_LOGIN_SECRET`).
- **No sign-in:** anyone with the link can start TinyFish runs, which cost money.

Deploy with `vercel deploy --prod` from the repository root.

## Limits, stated plainly
- **Sandbox only.** Both the insurer and the hospital are fictional sandboxes. No real insurer portal or hospital records system has been tested, and real sign-ins (OTP, captcha) are handed to the caregiver, not automated.
- **The records desk is simulated.** Sunrise fulfils requests instantly and issues a certified copy whenever a request asks for a signed, stamped or certified document. A real hospital takes days and may refuse.
- **Agent sign-in.** TinyFish agents sign in to the sandboxes through a short-lived signed link. A real site would need a supported sign-in or the handoff.
- **AI wording isn't trusted blindly.** Agents sometimes copy placeholder text, misread a field or list a file from an older response, so the insurer's wording passes through deterministic guards (`apps/server/src/state.ts`, `routes.ts`). Agents also sometimes click the wrong thing; both sandboxes ask before logging out.
- **No guarantees.** Raahat can't overturn an exclusion, create a clinical record, or guarantee reimbursement. All names, documents and amounts in the demo are synthetic.

## History
- **Spike (24-Oct-2026):** a TinyFish remote browser driven by Playwright over CDP uploaded the fixture to the live portal. The stored file was byte-for-byte identical, with acknowledgement `ACK-KHI-2026-444349`. That proved automated submission needs no fallback.
- **v2 (24-Oct-2026):** insurer and hospital selection, insurer requirements read up front, needed/not-needed sorting, the Sunrise MyRecords hospital sandbox, per-document rejection and certified reissue.
- The build plan and step-by-step commits are on the `dev` branch.
