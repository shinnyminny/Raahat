// JSON-file state for the sandbox portal. state.json is created from seed.json on first run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const seedPath = path.join(dataDir, "seed.json");
const statePath = path.join(dataDir, "state.json");
export const uploadsDir = path.join(dataDir, "uploads");

fs.mkdirSync(uploadsDir, { recursive: true });

export function load() {
  if (!fs.existsSync(statePath)) fs.copyFileSync(seedPath, statePath);
  return JSON.parse(fs.readFileSync(statePath, "utf8"));
}

export function save(state) {
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
}

export function findQuery(state, claimId, queryId) {
  const claim = state.claims.find((c) => c.id === claimId);
  const query = claim?.queries.find((q) => q.id === queryId);
  return { claim, query };
}
