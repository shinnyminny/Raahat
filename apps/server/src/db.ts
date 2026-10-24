// SQLite via Node's built-in node:sqlite (no native build step on Windows).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const dataDir = process.env.RAAHAT_DATA_DIR || path.resolve(import.meta.dirname, "..");
export const uploadsDir = path.join(dataDir, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

export const db = new DatabaseSync(process.env.RAAHAT_DB || path.join(dataDir, "raahat.db"));

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    claim_id TEXT NOT NULL,
    query_text TEXT NOT NULL,
    state TEXT NOT NULL,
    understanding TEXT,          -- JSON: what the query asks for
    match_result TEXT,           -- JSON: which documents satisfy it, or why not
    response_text TEXT,
    approved_documents TEXT,     -- JSON: [{id, sha256}] locked at approval
    approved_at TEXT,
    ack_no TEXT,
    insurer_query_status TEXT,   -- verbatim insurer text
    claim_decision TEXT,         -- verbatim insurer text, never inferred
    payment_status TEXT,         -- verbatim insurer text, never inferred
    insurer_checked_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id),
    original_name TEXT NOT NULL,
    stored_as TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    doc_type TEXT,
    created_at TEXT NOT NULL
  );

  -- Append-only evidence log.
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL REFERENCES cases(id),
    type TEXT NOT NULL,
    from_state TEXT,
    to_state TEXT,
    detail TEXT,                 -- JSON
    created_at TEXT NOT NULL
  );
`);

db.exec(`
  -- TinyFish runs (agent runs and scripted browser sessions) and what they produced.
  CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    case_id TEXT,
    kind TEXT NOT NULL,          -- read_query | submit | check_status | guidance
    status TEXT NOT NULL,        -- RUNNING | COMPLETED | FAILED
    tinyfish_run_id TEXT,
    streaming_url TEXT,
    progress TEXT NOT NULL DEFAULT '[]', -- JSON string[]
    result TEXT,                 -- JSON
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// Columns added after the first release; ALTER fails harmlessly once they exist.
for (const sql of [
  "ALTER TABLE documents ADD COLUMN classification TEXT", // JSON from classifyDocument
  "ALTER TABLE cases ADD COLUMN hospital_request TEXT",   // JSON draft letter to the hospital
  "ALTER TABLE cases ADD COLUMN portal_query_id TEXT",    // the query's id on the insurer portal, e.g. Q-1
  "ALTER TABLE cases ADD COLUMN ack_evidence TEXT",       // JSON: screenshot file, files listed on the ack page
  "ALTER TABLE cases ADD COLUMN insurer_remark TEXT",     // reviewer's remark on the query, verbatim
  "ALTER TABLE cases ADD COLUMN rejected_document_ids TEXT", // JSON string[]: sent, then the insurer reopened the query
  "ALTER TABLE cases ADD COLUMN insurer_id TEXT",         // catalog id, e.g. kavach
  "ALTER TABLE cases ADD COLUMN hospital_id TEXT",        // catalog id, e.g. sunrise
  "ALTER TABLE cases ADD COLUMN requirements TEXT",       // JSON Requirement[]: what the insurer lists for the claim, verbatim
  "ALTER TABLE cases ADD COLUMN guidelines TEXT",         // JSON { items: string[], readAt, runId }: the insurer's guidelines, verbatim
  "ALTER TABLE cases ADD COLUMN patient TEXT",            // JSON: claim facts from the insurer, profile and admission from the hospital
  "ALTER TABLE cases ADD COLUMN not_held TEXT",           // JSON string[]: requirement ids the caregiver doesn't have
  "ALTER TABLE cases ADD COLUMN rejections TEXT",         // JSON { [documentId]: remark }: files the insurer rejected, its words
  "ALTER TABLE cases ADD COLUMN accepted_document_ids TEXT", // JSON string[]: files the insurer accepted
  "ALTER TABLE documents ADD COLUMN source TEXT",         // JSON: where a file came from when Raahat fetched it
]) {
  try {
    db.exec(sql);
  } catch {
    // column already exists
  }
}

export const kvGet = (key: string) =>
  (db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;

export const kvSet = (key: string, value: string) =>
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
