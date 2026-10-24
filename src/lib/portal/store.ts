import { Redis } from "@upstash/redis";
import { get as blobGet, put as blobPut } from "@vercel/blob";
import { seedState } from "./seed";
import type { PortalState } from "./types";

// Storage for the sandbox portal, in order of preference:
// 1. Upstash Redis (KV_REST_API_URL / KV_REST_API_TOKEN)
// 2. A private Vercel Blob store (BLOB_READ_WRITE_TOKEN), e.g. the one the
//    raahat-muvolt project already has connected
// 3. In memory, so `npm run dev` works with no setup.

const STATE_KEY = "raahat:portal:state";
const FILE_PREFIX = "raahat:portal:file:";
export const MAX_STORED_FILE_BYTES = 700 * 1024;

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const tok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && tok ? new Redis({ url, token: tok }) : null;

type Mem = { state?: PortalState; files: Map<string, string> };
const g = globalThis as unknown as { __raahatMem?: Mem };
const mem: Mem = g.__raahatMem ?? (g.__raahatMem = { files: new Map() });

const blob = !redis && process.env.BLOB_READ_WRITE_TOKEN ? true : false;
const BLOB_STATE = "raahat-sandbox/state.json";
const blobFile = (id: string) => `raahat-sandbox/files/${id}.json`;

async function blobRead<T>(pathname: string): Promise<T | null> {
  try {
    const r = await blobGet(pathname, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(20_000) });
    if (!r || r.statusCode !== 200) return null;
    return (await new Response(r.stream).json()) as T;
  } catch {
    return null;
  }
}
async function blobWrite(pathname: string, value: unknown) {
  await blobPut(pathname, JSON.stringify(value), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    abortSignal: AbortSignal.timeout(20_000),
  });
}

export const storageMode = redis ? "redis" : blob ? "vercel-blob" : "memory";

export async function getState(): Promise<PortalState> {
  if (redis) {
    const s = await redis.get<PortalState>(STATE_KEY);
    if (s) return s;
    const fresh = seedState();
    await redis.set(STATE_KEY, fresh);
    return fresh;
  }
  if (blob) {
    const s = await blobRead<PortalState>(BLOB_STATE);
    if (s) return s;
    const fresh = seedState();
    await blobWrite(BLOB_STATE, fresh);
    return fresh;
  }
  if (!mem.state) mem.state = seedState();
  return structuredClone(mem.state);
}

export async function saveState(s: PortalState) {
  s.version += 1;
  if (redis) await redis.set(STATE_KEY, s);
  else if (blob) await blobWrite(BLOB_STATE, s);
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
  else if (blob) await blobWrite(BLOB_STATE, fresh);
  else mem.state = fresh;
  return fresh;
}

export async function putFile(id: string, mime: string, b64: string) {
  const v = JSON.stringify({ mime, b64 });
  if (redis) await redis.set(FILE_PREFIX + id, v, { ex: 60 * 60 * 24 * 7 });
  else if (blob) await blobWrite(blobFile(id), { mime, b64 });
  else mem.files.set(id, v);
}

export async function getFile(id: string): Promise<{ mime: string; b64: string } | null> {
  if (blob) return blobRead<{ mime: string; b64: string }>(blobFile(id));
  const raw = redis ? await redis.get<string | { mime: string; b64: string }>(FILE_PREFIX + id) : mem.files.get(id);
  if (!raw) return null;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}
