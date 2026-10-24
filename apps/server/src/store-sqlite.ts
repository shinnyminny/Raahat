// Local store: SQLite via Node's built-in node:sqlite (no native build step on Windows).
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dataDir } from "./files.js";
import type { CaseRow, DocumentRow, EventRow, RunKind, RunRow, Store } from "./store.js";

export function createSqliteStore(): Store {
  const db = new DatabaseSync(process.env.RAAHAT_DB || path.join(dataDir, "raahat.db"));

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

    -- TinyFish runs (agent runs and scripted browser sessions) and what they produced.
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      case_id TEXT,
      kind TEXT NOT NULL,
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

  type Value = string | number | null;
  const insert = (table: string, row: object) => {
    const entries = Object.entries(row);
    db.prepare(`INSERT INTO ${table} (${entries.map(([k]) => k).join(", ")}) VALUES (${entries.map(() => "?").join(", ")})`)
      .run(...entries.map(([, v]) => (v ?? null) as Value));
  };
  const update = (table: string, id: string, fields: object) => {
    const entries = Object.entries(fields);
    if (!entries.length) return;
    db.prepare(`UPDATE ${table} SET ${entries.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`)
      .run(...entries.map(([, v]) => (v ?? null) as Value), id);
  };

  return {
    async insertCase(row) { insert("cases", row); },
    async getCase(id) { return db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as CaseRow | undefined; },
    async listCases() { return db.prepare("SELECT * FROM cases ORDER BY created_at DESC").all() as unknown as CaseRow[]; },
    async updateCase(id, fields) { update("cases", id, fields); },
    async insertDocument(row) { insert("documents", row); },
    async getDocument(id) { return db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined; },
    async listDocuments(caseId) { return db.prepare("SELECT * FROM documents WHERE case_id = ? ORDER BY created_at").all(caseId) as unknown as DocumentRow[]; },
    async insertEvent(row) { insert("events", row); },
    async listEvents(caseId) { return db.prepare("SELECT * FROM events WHERE case_id = ? ORDER BY id").all(caseId) as unknown as EventRow[]; },
    async insertRun(row) { insert("runs", row); },
    async getRun(id) { return db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as RunRow | undefined; },
    async updateRun(id, fields) { update("runs", id, fields); },
    async latestRun(caseId: string, kind: RunKind) {
      return db.prepare("SELECT * FROM runs WHERE case_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1").get(caseId, kind) as RunRow | undefined;
    },
    async kvGet(key) { return (db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null; },
    async kvSet(key, value) {
      db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
    },
  };
}
