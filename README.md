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

Status: scaffold only. Apps are added step by step.
