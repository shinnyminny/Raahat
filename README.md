# Raahat

*Raahat means relief.* A clearer way through health-insurance claim paperwork, for families responding to an insurer's document request after discharge.

Team Muvolt, HackIIITD / Esya '26.

## What it does
1. Explains the insurer's exact document query in plain language.
2. Matches the documents the family already has, or drafts a precise request to the hospital for the genuine one.
3. The caregiver reviews and approves the response and its exact files.
4. TinyFish submits the approved response on the insurer website and captures the acknowledgement.
5. TinyFish checks whether the insurer has actually cleared the query.

"Response uploaded", "query cleared", "claim approved" and "money received" are always kept as separate states.

## Repository layout
| Path | Purpose |
|---|---|
| `apps/web` | Caregiver UI (React + Vite + TypeScript) |
| `apps/server` | Case state, Gemini document understanding, TinyFish orchestration (Node + Express + SQLite) |
| `apps/mock-portal` | "Kavach Health Insurance", a fictional sandbox insurer portal used for the demo |
| `fixtures` | Synthetic documents for demo case DEMO-RH-001 |

## Setup
Requires Node 20+.

```bash
npm install
cp .env.example apps/server/.env
```

### Mock insurer portal (Kavach, sandbox)
```bash
npm run dev:portal          # http://localhost:4000
npm run reset -w apps/mock-portal   # restore seeded demo state
```
- Login: policy `KHI-2026-448812`, password from `PORTAL_PASSWORD` (default `sandbox-demo`).
- Back office: `/backoffice?key=demo` (key from `BACKOFFICE_KEY`).
- Flow: login → My Claims → CLM-DEMO-RH-001 → Respond → acknowledgement → back office "Mark query resolved". "Reset demo data" in the back office restores the seed.
- Storage: a JSON file and `data/uploads/` locally; Supabase when `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (the `sb_secret_…` key, server-side only) are set. State is one JSON row in `kavach_state`, and uploads go to the private `kavach-uploads` bucket.

**Deploying** (TinyFish runs in the cloud, so the portal must be public). The live sandbox is https://kavach-sandbox-portal.vercel.app.
1. Create a Supabase project (free plan) and run [`apps/mock-portal/supabase/schema.sql`](apps/mock-portal/supabase/schema.sql) in its SQL editor.
2. Set these on the Vercel project (Root Directory `apps/mock-portal`, framework "Other"):
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `PORTAL_PASSWORD`
   - `BACKOFFICE_KEY`
   - `SESSION_SECRET`
3. Deploy with `vercel deploy --prod` from `apps/mock-portal`, then put the URL in `apps/server/.env` as `PORTAL_URL`.

### TinyFish upload spike
```bash
npm run spike -w apps/server -- https://<portal-url>
```
A TinyFish remote browser, driven by Playwright over CDP, logs in to the portal, attaches `fixtures/itemised_final_bill.pdf` from memory, submits, and checks the acknowledgement lists the file at the right size. A screenshot goes to `apps/server/tmp/`.

**Result (24-Oct-2026, live Vercel + Supabase portal): PASS.**
- The session was ready in about 3 seconds, and the whole run took about 45 seconds.
- The file stored by the portal was byte-for-byte identical to the fixture, and acknowledgement `ACK-KHI-2026-444349` was captured.
- `setInputFiles` with an in-memory buffer works over `connectOverCDP`, so automated submission needs neither fallback: no token-gated download URL and no manual attach.

### Raahat server
```bash
npm run dev:server          # http://localhost:5000
npm test -w apps/server
```
SQLite (Node's built-in `node:sqlite`, Node 22.5+) stores cases, documents and an append-only evidence log in `apps/server/raahat.db`; uploads go to `apps/server/uploads/`.

| Endpoint | Purpose |
|---|---|
| `POST /api/cases` | `{claimId, queryText}`: start a case |
| `GET /api/cases/:id` | Case, documents and evidence log |
| `POST /api/cases/:id/documents` | Multipart `documents`: add files (SHA-256 recorded) |
| `POST /api/cases/:id/understand` | Explain the query (keyword stub until Gemini) |
| `POST /api/cases/:id/match` | Check documents against the query |
| `POST /api/cases/:id/prepare` | `{responseText, documentIds?}`: propose the response |
| `POST /api/cases/:id/approve` | `{confirm: true}`: caregiver approval, locks file hashes |
| `POST /api/cases/:id/submit` | `{ackNo}`: record submission (manual until TinyFish) |
| `POST /api/cases/:id/insurer-status` | `{queryStatus, claimDecision?, paymentStatus?}`: insurer text, verbatim |

### Raahat web app
```bash
npm run dev:server          # in one terminal
npm run dev:web             # http://localhost:5173 (proxies /api to :5000)
```
Screens: start a case (paste the query, add documents) → plain-language explanation and document checklist → add the hospital's document → review and approve the exact files → record the acknowledgement → separate badges for uploaded / query cleared / claim decision / payment, plus the evidence log.

### What Gemini and TinyFish do
| Step | Who | How |
|---|---|---|
| Explain the query | Gemini | Plain-language meaning, required document, what it must show, next step |
| Read each document | Gemini | Type and visible facts (line items, hospital-issued, patient, bill number, total) |
| Decide if it answers the query | Rules (`match.ts`) | Gemini describes; deterministic rules decide |
| Ask the hospital / reply to insurer | Gemini | Drafts the caregiver reviews and sends |
| Fetch the query from the portal | TinyFish agent | Reads the claim page word for word, with a live view |
| Submit the approved response | TinyFish browser + Playwright | Scripted: exact approved files, verified acknowledgement, screenshot evidence |
| Check status | TinyFish agent | Copies the insurer's wording; only "Resolved"/"Reopened" move the case |
| Public guidance | TinyFish agent | Niva Bupa's claim document checklist, with source link (reference only) |

TinyFish agents sign in to the sandbox portal through a short-lived link signed with `AGENT_LOGIN_SECRET`, which is shared by `apps/server/.env` and the portal's Vercel project. The password is never put in an agent's instructions. Saved TinyFish browser profiles kept the login cookie, but agent runs still started logged out, so the profile route isn't used. A real insurer portal would need a supported sign-in or a handoff to the caregiver.

Status: Phases 1–3 are done (portal, app, Gemini and TinyFish). Phase 4 (realistic portal) and Phase 5 (polish) are next.
