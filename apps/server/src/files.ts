// Uploaded documents and evidence screenshots. Locally they live in uploads/ next to the server.
// When hosted, uploads/ is a scratch folder in /tmp and every file is also kept in the private
// Supabase bucket (under raahat/), so any function instance can fetch it again.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { hosted } from "./store.js";

export const dataDir = process.env.RAAHAT_DATA_DIR || (hosted ? path.join(os.tmpdir(), "raahat") : path.resolve(import.meta.dirname, ".."));
export const uploadsDir = path.join(dataDir, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

const BUCKET = "kavach-uploads";
const remote = hosted
  ? createClient(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_SECRET_KEY ?? "", { auth: { persistSession: false } })
  : null;

const safe = (name: string) => {
  if (!/^[\w.-]+$/.test(name)) throw new Error(`Bad file name ${name}`);
  return name;
};

export const localPath = (name: string) => path.join(uploadsDir, safe(name));

// Keeps a file that is already in uploads/ (e.g. written by multer or Playwright).
export async function keepFile(name: string, contentType = "application/octet-stream") {
  if (!remote) return;
  const { error } = await remote.storage.from(BUCKET).upload(`raahat/${safe(name)}`, fs.readFileSync(localPath(name)), { contentType, upsert: true });
  if (error) throw new Error(`Supabase storage: ${error.message}`);
}

export async function saveFile(name: string, bytes: Buffer, contentType?: string) {
  fs.writeFileSync(localPath(name), bytes);
  await keepFile(name, contentType);
}

// Path to the file on this machine, fetching it from storage first if this instance lacks it.
export async function ensureLocal(name: string): Promise<string> {
  const p = localPath(name);
  if (fs.existsSync(p) || !remote) return p;
  const { data, error } = await remote.storage.from(BUCKET).download(`raahat/${name}`);
  if (error || !data) throw new Error(`File ${name} not found`);
  fs.writeFileSync(p, Buffer.from(await data.arrayBuffer()));
  return p;
}

export const readFile = async (name: string) => fs.readFileSync(await ensureLocal(name));
