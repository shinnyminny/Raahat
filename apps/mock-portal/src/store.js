// Portal state and uploaded files. Uses Upstash Redis when its env vars are set (Vercel),
// otherwise a JSON file and an uploads folder on disk (local dev).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Redis } from "@upstash/redis";

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const seedPath = path.join(dataDir, "seed.json");
const statePath = path.join(dataDir, "state.json");
const uploadsDir = path.join(dataDir, "uploads");

const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

export const backend = redis ? "redis" : "file";

const STATE_KEY = "kavach:state";
const UPLOAD_TTL_SECONDS = 7 * 24 * 60 * 60;
const readSeed = () => JSON.parse(fs.readFileSync(seedPath, "utf8"));

export async function load() {
  if (redis) {
    const state = await redis.get(STATE_KEY);
    if (state) return state;
    const seed = readSeed();
    await redis.set(STATE_KEY, seed);
    return seed;
  }
  if (!fs.existsSync(statePath)) fs.copyFileSync(seedPath, statePath);
  return JSON.parse(fs.readFileSync(statePath, "utf8"));
}

export async function save(state) {
  if (redis) await redis.set(STATE_KEY, state);
  else fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
}

export async function reset() {
  if (redis) await redis.del(STATE_KEY);
  else fs.rmSync(statePath, { force: true });
}

// Stores an uploaded file and returns the id it is kept under.
export async function saveUpload(buffer) {
  const id = crypto.randomUUID();
  if (redis) {
    await redis.set(`kavach:upload:${id}`, buffer.toString("base64"), { ex: UPLOAD_TTL_SECONDS });
  } else {
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, id), buffer);
  }
  return id;
}

export async function readUpload(id) {
  if (!/^[\w-]+$/.test(id)) return null;
  if (redis) {
    const b64 = await redis.get(`kavach:upload:${id}`);
    return b64 ? Buffer.from(b64, "base64") : null;
  }
  const file = path.join(uploadsDir, id);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

export function findQuery(state, claimId, queryId) {
  const claim = state.claims.find((c) => c.id === claimId);
  const query = claim?.queries.find((q) => q.id === queryId);
  return { claim, query };
}
