# Raahat

Resolving the paperwork that blocks a health-insurance reimbursement claim.

A family member forwards the insurer's document query. Raahat reads the query on the insurer's website, explains it in plain language (English and Hindi), checks the hospital papers the family already has, drafts a request to the hospital for anything missing, submits the response the caregiver approves, and follows the claim until the insurer clears the query.

"Response uploaded", "Query cleared", "Claim approved" and "Money received" are separate states. Raahat cannot overturn an exclusion, create a medical record or guarantee reimbursement.

Team MUVOLT · HackIIITD 2026 (Esya'26, IIIT Delhi)

## How TinyFish is used

| Step | TinyFish API | What it does |
| --- | --- | --- |
| Read the query | **Agent** (SSE, live browser view embedded in the app) | Logs into the insurer portal with mobile + OTP, opens the claim, extracts the open query, its requirement codes, the upload link and the tracking link |
| Submit the response | **Browser** + Playwright over CDP | Opens the upload link in a TinyFish remote browser, attaches each approved file to the right requirement, ticks the declaration, submits and captures the acknowledgement number. (The goal-based Agent cannot attach files to a file input, so this step uses the Browser API.) |
| Follow until cleared | **Fetch** | Reads the public claim tracker every 15 s and updates the four states |
| Explain requirements | **Search** | Finds a public explainer for each requirement that is still missing |

## The sandbox insurer

No team can ethically test on a stranger's live claim, so the repo includes two fictional portals that behave like real TPA/insurer portals:

- `/p/medilink` – MediLink Health TPA (dense, table-style)
- `/p/carewell` – Carewell Health Insurance (card-style)
- `/admin` – the claims reviewer desk (PIN `2468`): clear the query, raise a follow-up query, approve, release payment, switch layout variant, reset the demo

Demo login: mobile `9000000001`, OTP shown on screen (`482916`). Claim `CLM-2610-48213`, policy `CWH-2025-0091734`.

Layout variants A/B/C reorder requirements, rename buttons, move navigation into a sidebar and add a cookie banner. Use them on stage to show Raahat is not a hard-coded script.

Sample papers (all fictional, marked SAMPLE) are in `public/samples/packet` and `public/samples/from-hospital`. Regenerate with `python3 scripts/make_samples.py`.

## Run locally

```bash
npm install
cp .env.example .env.local   # add TINYFISH_API_KEY and GEMINI_API_KEY
npm run dev
```

TinyFish runs in the cloud, so it cannot reach `localhost`. Locally, use **"use the offline fallback"** in step 1 to load the sandbox query, and set `LOCAL_CDP_URL` to submit through your own Chrome. For the real TinyFish flow, deploy.

## Deploy to raahat-muvolt (Vercel CLI)

The `raahat-muvolt` Vercel project already has a private Vercel Blob store connected; the sandbox portal uses it automatically (`BLOB_READ_WRITE_TOKEN`). Upstash Redis also works if you connect it instead.

1. In the Vercel project: **Settings → Environment Variables** → add `TINYFISH_API_KEY` (required) and `GEMINI_API_KEY` (optional) for Production.
2. Copy `.vercel/project.json` from the old raahat-app folder into this folder (so the CLI deploys to the same project).
3. From this folder: `npx vercel --prod`

Or connect the Vercel project to this GitHub repo (Settings → Git) with production branch `raahat-nextjs`.

Routes: `/` landing page · `/app` the TinyFish flow · `/p/medilink`, `/p/carewell` sandbox insurers · `/admin` reviewer desk (PIN 2468).

## Demo script (3 minutes)

1. **Problem (20 s).** Treatment is over, the claim is stuck on a document query.
2. **Read (40 s).** Step 1 → Read the query. The live TinyFish browser logs in and reads the query.
3. **Understand (30 s).** Load the sample packet → Check my papers. 2 of 4 covered, indoor case papers missing, one prescription missing for bill PH-2207. Toggle Hindi. Show the hospital request and the WhatsApp button.
4. **Submit (40 s).** Tick approval → Send. Screenshots of the TinyFish browser uploading; acknowledgement number. Point at the stamps: only "Response uploaded" is lit.
5. **Judge as insurer (40 s).** Hand a judge `/admin`. They raise a follow-up for PH-2207 → Raahat flags QRY-2. Add the sample papers from the hospital, read the new query, send again. Judge clears it → "Query cleared" stamps on screen. Approve and pay to light the rest.
6. **Robustness (10 s).** Switch to Layout C on the reviewer desk and rerun: different layout, cookie banner, same result.

Backup: record one clean run in case the venue wifi fails.

## Code map

```
src/lib/portal/        sandbox insurer: data model, seed claim, storage, layout variants
src/app/p/[skin]/      portal pages: login, claims, claim detail, upload, ack, tracker
src/app/admin/         reviewer desk
src/lib/raahat/        tinyfish.ts (REST client), uploader.ts (Browser API + Playwright),
                       analysis.ts (Gemini + demo fallback), taxonomy.ts, status.ts
src/app/api/raahat/    read-query, analyze, submit, status, demo-query
src/components/        CaseFlow (the caregiver app), LiveRun, Stamps
scripts/               sample generator, local test helpers
```

## Team split

- **Portal & reviewer desk** – `src/lib/portal`, `src/app/p`, `src/app/admin`
- **Document understanding** – `analysis.ts`, `taxonomy.ts`; test with real-looking papers and tune the prompt
- **TinyFish layer** – `tinyfish.ts`, `uploader.ts`, the API routes; test against the deployed portal on all three layouts
- **Caregiver UI & pitch** – `CaseFlow.tsx`, deck, demo video

## Privacy and limits (for the pitch)

- Nothing is submitted without the caregiver's explicit approval of the exact files.
- Raahat reads only the caregiver's own claim; production logins would use TinyFish Browser Context Profiles so the caregiver logs in once with their own OTP and Raahat never stores their password.
- Medical documents are processed for the request and not stored by Raahat; consent and retention follow the DPDP Act, 2023.
- A real rollout adds insurer-specific adapters and, ideally, insurer/TPA partnerships, since it reduces their back-and-forth too.
