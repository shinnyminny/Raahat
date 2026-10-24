// Records-desk state (requests and reissued copies) and reissued files. With Supabase configured it
// shares the Kavach sandbox's table and private bucket under its own row id and file prefix, so no
// extra setup is needed; otherwise a JSON file and an uploads folder on disk (local dev).
// The hospital's original records are static files bundled with the app (records/).
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = path.join(appDir, "data", "seed.json");
export const recordsDir = path.join(appDir, "records");
const dataDir = process.env.VERCEL ? path.join(os.tmpdir(), "sunrise") : path.join(appDir, "data");
const statePath = path.join(dataDir, "state.json");
const uploadsDir = path.join(dataDir, "uploads");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } }) : null;

export const backend = supabase ? "supabase" : process.env.VERCEL ? "tmp" : "file";
const TABLE = "kavach_state";
const BUCKET = "kavach-uploads";
const STATE_ID = "sunrise-myrecords";
const PREFIX = "sunrise/";

const readSeed = () => JSON.parse(fs.readFileSync(seedPath, "utf8"));
const check = ({ data, error }) => {
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data;
};

export async function load() {
  if (supabase) {
    const row = check(await supabase.from(TABLE).select("data").eq("id", STATE_ID).maybeSingle());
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
  if (supabase) check(await supabase.from(TABLE).upsert({ id: STATE_ID, data: state, updated_at: new Date().toISOString() }));
  else fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
}

export async function reset() {
  if (supabase) check(await supabase.from(TABLE).delete().eq("id", STATE_ID));
  else fs.rmSync(statePath, { force: true });
}

export async function saveFile(buffer) {
  const id = crypto.randomUUID();
  if (supabase) check(await supabase.storage.from(BUCKET).upload(PREFIX + id, buffer, { contentType: "application/pdf" }));
  else {
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, id), buffer);
  }
  return id;
}

// A document's bytes: a bundled original (doc.file) or a reissued copy (doc.storedAs).
export async function readDocument(doc) {
  if (doc.storedAs) {
    if (!/^[\w-]+$/.test(doc.storedAs)) return null;
    if (supabase) {
      const { data, error } = await supabase.storage.from(BUCKET).download(PREFIX + doc.storedAs);
      return error ? null : Buffer.from(await data.arrayBuffer());
    }
    const file = path.join(uploadsDir, doc.storedAs);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }
  const file = path.join(recordsDir, doc.file);
  if (!file.startsWith(recordsDir) || !fs.existsSync(file)) return null;
  return fs.readFileSync(file);
}

export function findAdmission(state, uhid, ipSlug) {
  const patient = state.patients.find((p) => p.uhid === uhid);
  const admission = patient?.admissions.find((a) => a.ip.replace(/\//g, "-") === ipSlug);
  return { patient, admission };
}
