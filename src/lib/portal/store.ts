import { Redis } from "@upstash/redis";
import { seedState } from "./seed";
import type { PortalState } from "./types";

// Storage for the sandbox portal.
// On Vercel, connect an Upstash Redis store (Vercel → Storage). Locally, an
// in-memory store is used so `npm run dev` works with no setup.

const STATE_KEY = "raahat:portal:state";
const FILE_PREFIX = "raahat:portal:file:";
export const MAX_STORED_FILE_BYTES = 700 * 1024;

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const tok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && tok ? new Redis({ url, token: tok }) : null;

type Mem = { state?: PortalState; files: Map<string, string> };
const g = globalThis as unknown as { __raahatMem?: Mem };
const mem: Mem = g.__raahatMem ?? (g.__raahatMem = { files: new Map() });

export const storageMode = redis ? "redis" : "memory";

export async function getState(): Promise<PortalState> {
  if (redis) {
    const s = await redis.get<PortalState>(STATE_KEY);
    if (s) return s;
    const fresh = seedState();
    await redis.set(STATE_KEY, fresh);
    return fresh;
  }
  if (!mem.state) mem.state = seedState();
  return structuredClone(mem.state);
}

export async function saveState(s: PortalState) {
  s.version += 1;
  if (redis) await redis.set(STATE_KEY, s);
  else mem.state = structuredClone(s);
}

export async function updateState(fn: (s: PortalState) => void | Promise<void>) {
  const s = await getState();
  await fn(s);
  await saveState(s);
  return s;
}

export async function resetState() {
  const fresh = seedState();
  if (redis) await redis.set(STATE_KEY, fresh);
  else mem.state = fresh;
  return fresh;
}

export async function putFile(id: string, mime: string, b64: string) {
  const v = JSON.stringify({ mime, b64 });
  if (redis) await redis.set(FILE_PREFIX + id, v, { ex: 60 * 60 * 24 * 7 });
  else mem.files.set(id, v);
}

export async function getFile(id: string): Promise<{ mime: string; b64: string } | null> {
  const raw = redis ? await redis.get<string | { mime: string; b64: string }>(FILE_PREFIX + id) : mem.files.get(id);
  if (!raw) return null;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}
