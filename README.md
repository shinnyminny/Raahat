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
- Flow: login → My Claims → CLM-DEMO-RH-001 → Respond → acknowledgement → back office "Mark query resolved".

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

Status: MVPs of the portal, server and web app. Gemini and TinyFish come next.
