// Live check of the scripted Sunrise MyRecords fetch: downloads claim 001's itemised bill (the
// provisional print), then asks for a corrected copy quoting an insurer remark. Writes nothing
// to Raahat's database. Run: npx tsx --env-file=.env scripts/try-hospital-fetch.ts
import { fetchHospitalDocuments } from "../src/tinyfish/hospital.js";

const input = { claimId: "CLM-DEMO-RH-001", uhid: "SMH-UH-778213", ip: "SMH/IP/2026/10421" };
const item = { type: "itemised_bill", label: "Itemised final bill", requirement: "Itemised final hospital bill, signed and stamped by the hospital." };
const log = (m: string) => console.log("  ·", m);
const save = async (f: { fileName: string; bytes: Buffer; certified: boolean }) => {
  console.log(`  saved ${f.fileName} (${f.bytes.length} bytes${f.certified ? ", certified" : ""})`);
  return f.fileName;
};

console.log("1) Fetch the bill the hospital holds");
console.log(await fetchHospitalDocuments({ ...input, items: [{ ...item, rejectedRemark: null }] }, log, save));
console.log("2) Ask for a corrected copy with the insurer's remark");
console.log(await fetchHospitalDocuments({ ...input, items: [{ ...item, rejectedRemark: "This is a provisional print. Please submit the itemised final bill signed and stamped by the hospital." }] }, log, save));
