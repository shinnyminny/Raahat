// Live check of the TinyFish agent that reads the patient's record from Sunrise MyRecords.
// Writes nothing to Raahat's database. Run: npx tsx --env-file=.env scripts/try-patient-read.ts
import { getAgentRun, startAgentRun } from "../src/tinyfish/client.js";
import { readPatientTask } from "../src/tinyfish/tasks.js";

const runId = await startAgentRun(readPatientTask("Ramesh Sharma", "2026-10-02", "2026-10-07"));
for (;;) {
  await new Promise((r) => setTimeout(r, 4000));
  const run = await getAgentRun(runId);
  if (run.status === "RUNNING" || run.status === "PENDING") continue;
  console.log(run.status, JSON.stringify(run.result, null, 1));
  break;
}
