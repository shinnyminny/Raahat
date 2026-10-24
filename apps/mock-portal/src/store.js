// Portal state and uploaded files. With Supabase configured (SUPABASE_URL and
// SUPABASE_SECRET_KEY), state is one JSON row in the kavach_state table and uploads go
// to the private kavach-uploads bucket (see supabase/schema.sql). Otherwise a JSON file and an
// uploads folder on disk are used (local dev); on Vercel without Supabase the disk is
// read-only, so that falls back to /tmp, which lasts only as long as the function instance does.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const bundledDataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const seedPath = path.join(bundledDataDir, "seed.json");
const dataDir = process.env.VERCEL ? path.join(os.tmpdir(), "kavach") : bundledDataDir;
const statePath = path.join(dataDir, "state.json");
const uploadsDir = path.join(dataDir, "uploads");

const supabaseUrl = process.env.SUPABASE_URL;
// The secret key (sb_secret_…) or the legacy service_role key; never the publishable key.
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
  : null;

export const backend = supabase ? "supabase" : process.env.VERCEL ? "tmp" : "file";
export const STATE_TABLE = "kavach_state";
export const UPLOADS_BUCKET = "kavach-uploads";
const STATE_ID = "demo";

const readSeed = () => JSON.parse(fs.readFileSync(seedPath, "utf8"));

const check = ({ data, error }) => {
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data;
};

export async function load() {
  if (supabase) {
    const row = check(await supabase.from(STATE_TABLE).select("data").eq("id", STATE_ID).maybeSingle());
    if (row) return row.data;
    const seed = readSeed();
    await save(seed);
    return seed;
  }
  if (!fs.existsSync(statePath)) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.copyFileSync(seedPath, statePath);
  }
  return JSON.parse(fs.readFileSync(statePath, "utf8"));
}

export async function save(state) {
  if (supabase) {
    check(await supabase.from(STATE_TABLE).upsert({ id: STATE_ID, data: state, updated_at: new Date().toISOString() }));
  } else {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
  }
}

export async function reset() {
  if (supabase) check(await supabase.from(STATE_TABLE).delete().eq("id", STATE_ID));
  else fs.rmSync(statePath, { force: true });
}

// Stores an uploaded file and returns the id it is kept under.
export async function saveUpload(buffer, contentType = "application/octet-stream") {
  const id = crypto.randomUUID();
  if (supabase) {
    check(await supabase.storage.from(UPLOADS_BUCKET).upload(id, buffer, { contentType }));
  } else {
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, id), buffer);
  }
  return id;
}

export async function readUpload(id) {
  if (!/^[\w-]+$/.test(id)) return null;
  if (supabase) {
    const { data, error } = await supabase.storage.from(UPLOADS_BUCKET).download(id);
    return error ? null : Buffer.from(await data.arrayBuffer());
  }
  const file = path.join(uploadsDir, id);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

export function findQuery(state, claimId, queryId) {
  const claim = state.claims.find((c) => c.id === claimId);
  const query = claim?.queries.find((q) => q.id === queryId);
  return { claim, query };
}
