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

// Columns added after the first release; ALTER fails harmlessly once they exist.
for (const sql of [
  "ALTER TABLE documents ADD COLUMN classification TEXT", // JSON from classifyDocument
  "ALTER TABLE cases ADD COLUMN hospital_request TEXT",   // JSON draft letter to the hospital
]) {
  try {
    db.exec(sql);
  } catch {
    // column already exists
  }
}
