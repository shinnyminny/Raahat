// Generates the patient records held by the fictional Sunrise Multispeciality Hospital for its
// sandbox patient portal (apps/hospital-portal), plus the files each family "already has" for
// the demo claims (fixtures/CLM-DEMO-RH-00x/). Everything is synthetic. Run: npm run fixtures
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { footer, inr, keyValues, letterhead, newDoc, section, stampAndSign, table, watermark } from "./pdf-helpers.mjs";
import { billSummary, dischargeSummary, itemisedBill, paymentReceipt } from "./generate-fixtures.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const recordsDir = path.join(root, "apps", "hospital-portal", "records");
const fixturesDir = path.join(root, "fixtures");
const sunrise = { name: "Sunrise Multispeciality Hospital", address: "Plot 14, Sector 9 (fictional address), New Delhi 110075", phone: "011-4000-0000 (sandbox)", color: "#0d4f6b" };
const seal = (dept) => ["SUNRISE", "MULTISPECIALITY", "HOSPITAL", dept];

// ---- patients and admissions -----------------------------------------------------------------
const patients = [
  {
    uhid: "SMH-UH-778213", name: "Ramesh Sharma", sex: "Male", dob: "1965-03-14", age: 61, bloodGroup: "B+",
    mobile: "+91 ******4821", address: "Flat 12B, Dwarka Sector 9 (fictional), New Delhi 110075", policyNo: "KHI-2026-448812",
    admissions: [
      { ip: "SMH/IP/2026/10421", claim: "CLM-DEMO-RH-001", admitted: "02-Oct-2026 09:40", discharged: "07-Oct-2026 12:15", ward: "Twin sharing, Ward 3B, Bed 12",
        consultant: "Dr. Anil Mehta (General & Laparoscopic Surgery)", diagnosis: "Acute calculous cholecystitis", procedure: "Laparoscopic cholecystectomy (03-Oct-2026)", total: 184350, billNo: "SMH/FB/2026/05518" },
      { ip: "SMH/IP/2026/07140", claim: "CLM-DEMO-RH-006", admitted: "10-Jul-2026 18:05", discharged: "15-Jul-2026 11:00", ward: "Twin sharing, Ward 2A, Bed 4",
        consultant: "Dr. S. Iyer (Internal Medicine)", diagnosis: "Community-acquired pneumonia, right lower lobe", procedure: "Medical management (IV antibiotics, oxygen)", total: 112750, billNo: "SMH/FB/2026/03391" },
    ],
  },
  {
    uhid: "SMH-UH-778390", name: "Sunita Sharma", sex: "Female", dob: "1968-07-02", age: 58, bloodGroup: "O+",
    mobile: "+91 ******4821", address: "Flat 12B, Dwarka Sector 9 (fictional), New Delhi 110075", policyNo: "KHI-2026-448812",
    admissions: [
      { ip: "SMH/IP/2026/06233", claim: "CLM-DEMO-RH-003", admitted: "18-Sep-2026 21:30", discharged: "21-Sep-2026 10:45", ward: "Twin sharing, Ward 3A, Bed 7",
        consultant: "Dr. S. Iyer (Internal Medicine)", diagnosis: "Acute gastroenteritis with moderate dehydration", procedure: "Medical management (IV fluids, antiemetics)", total: 62480, billNo: "SMH/FB/2026/04412" },
    ],
  },
  {
    uhid: "SMH-UH-779104", name: "Aarav Sharma", sex: "Male", dob: "2017-01-22", age: 9, bloodGroup: "B+",
    mobile: "+91 ******4821", address: "Flat 12B, Dwarka Sector 9 (fictional), New Delhi 110075", policyNo: "KHI-2026-448812",
    admissions: [
      { ip: "SMH/IP/2026/08812", claim: "CLM-DEMO-RH-005", admitted: "20-Aug-2026 23:15", discharged: "23-Aug-2026 12:00", ward: "Paediatric ward, Bed 3",
        consultant: "Dr. Ritu Kapoor (Paediatric Surgery)", diagnosis: "Acute appendicitis", procedure: "Laparoscopic appendectomy (21-Aug-2026)", total: 93069, billNo: "SMH/FB/2026/03820" },
    ],
  },
];

const slug = (ip) => ip.replace(/\//g, "-");
const pairsFor = (p, a) => [
  ["Patient", p.name], ["Age / Sex", `${p.age} / ${p.sex}`], ["UHID", p.uhid], ["IP No.", a.ip],
  ["Admitted", a.admitted], ["Discharged", a.discharged], ["Ward", a.ward, true], ["Consultant", a.consultant, true],
];

// ---- document generators for admissions other than claim 001 --------------------------------
function genericDischarge(file, p, a, course, meds) {
  const doc = newDoc(file, "Discharge Summary");
  watermark(doc);
  letterhead(doc, sunrise, "DISCHARGE SUMMARY");
  keyValues(doc, pairsFor(p, a));
  section(doc, "Final diagnosis", `${a.diagnosis}.`);
  section(doc, "Procedure / treatment", `${a.procedure}.`);
  section(doc, "Course in hospital", course);
  section(doc, "Condition at discharge", "Stable.");
  section(doc, "Medication on discharge", meds);
  stampAndSign(doc, seal("MEDICAL RECORDS"), a.consultant.split(" (")[0].replace("Dr. ", "").split(" ").map((w, i, arr) => (i < arr.length - 1 ? w[0] + "." : w)).join(" "), a.consultant);
  footer(doc);
  doc.end();
}

// Builds an itemised bill whose lines add up exactly to the admission total.
function genericItemised(file, p, a, lines, { signed = true } = {}) {
  const sum = lines.reduce((s, [, , q, r]) => s + q * r, 0);
  const rows = [...lines, ["Diet and other", "Patient diet and registration", 1, a.total - sum]];
  const doc = newDoc(file, "Itemised Final Hospital Bill");
  watermark(doc);
  letterhead(doc, sunrise, "FINAL BILL - ITEMISED (DETAILED BREAK-UP)");
  keyValues(doc, [["Bill No.", a.billNo], ["Bill date", a.discharged.slice(0, 11)], ...pairsFor(p, a), ["Policy No.", p.policyNo]]);
  table(doc, ["Category / description", "Qty", "Rate", "Amount"], [279, 50, 85, 85], [
    ...rows.map(([cat, d, q, r]) => [`${cat}: ${d}`, q, inr(r), inr(q * r)]),
    ["NET AMOUNT PAYABLE", "", "", inr(a.total)],
  ], { boldRows: [rows.length] });
  if (signed) stampAndSign(doc, seal("BILLING DEPT."), "P. Verma", "Authorised signatory, Billing");
  footer(doc);
  doc.end();
}

function receipt(file, p, a, payer) {
  const doc = newDoc(file, "Payment Receipt");
  watermark(doc);
  letterhead(doc, sunrise, "PAYMENT RECEIPT");
  keyValues(doc, [["Receipt No.", a.billNo.replace("FB", "RC")], ["Date", a.discharged], ["Patient", p.name], ["IP No.", a.ip], ["Against bill", a.billNo], ["Mode", "UPI"]]);
  doc.font("Helvetica").fontSize(11).text(`Received with thanks from ${payer} (on behalf of ${p.name}) the sum of`, { width: 499 });
  doc.font("Helvetica-Bold").fontSize(14).text(inr(a.total));
  doc.font("Helvetica").fontSize(10).text("towards final settlement of the inpatient bill.");
  stampAndSign(doc, seal("CASH COUNTER"), "P. Verma", "Authorised signatory, Billing");
  footer(doc);
  doc.end();
}

function prescription(file, p, a, date, items, title = "DISCHARGE PRESCRIPTION") {
  const doc = newDoc(file, "Prescription");
  watermark(doc);
  letterhead(doc, sunrise, title);
  keyValues(doc, [["Patient", p.name], ["Age / Sex", `${p.age} / ${p.sex}`], ["UHID", p.uhid], ["IP No.", a.ip], ["Date", date], ["Diagnosis", a.diagnosis, true]]);
  doc.font("Helvetica-Bold").fontSize(16).text("Rx");
  items.forEach((l, i) => doc.font("Helvetica").fontSize(10).text(`${i + 1}. ${l}`, { width: 499 }).moveDown(0.3));
  stampAndSign(doc, seal("OPD / WARDS"), a.consultant.split(" (")[0], a.consultant);
  footer(doc);
  doc.end();
}

function labReport(file, p, a, title, rows, impression) {
  const doc = newDoc(file, "Laboratory Report");
  watermark(doc);
  letterhead(doc, sunrise, title);
  keyValues(doc, [["Patient", p.name], ["Age / Sex", `${p.age} / ${p.sex}`], ["UHID", p.uhid], ["IP No.", a.ip], ["Referred by", a.consultant, true]]);
  table(doc, ["Test", "Date", "Result", "Reference range"], [190, 90, 100, 119], rows, { align: ["left", "left", "left", "left"] });
  doc.font("Helvetica").fontSize(9).text(`Impression: ${impression}`, { width: 499 });
  stampAndSign(doc, seal("LABORATORY"), "R. Bhatia", "Dr. Ritu Bhatia, MD (Pathology)");
  footer(doc);
  doc.end();
}

function imagingReport(file, p, a, study, date, findings, impression) {
  const doc = newDoc(file, "Radiology Report");
  watermark(doc);
  letterhead(doc, sunrise, "DEPARTMENT OF RADIOLOGY");
  keyValues(doc, [["Patient", p.name], ["Age / Sex", `${p.age} / ${p.sex}`], ["UHID", p.uhid], ["IP No.", a.ip], ["Study", study], ["Date", date]]);
  section(doc, "Findings", findings);
  section(doc, "Impression", impression);
  stampAndSign(doc, seal("RADIOLOGY"), "M. Iyer", "Dr. Meera Iyer, MD (Radiodiagnosis)");
  footer(doc);
  doc.end();
}

function roomStatement(file, p, a, days, rate) {
  const doc = newDoc(file, "Room and Nursing Statement");
  watermark(doc);
  letterhead(doc, sunrise, "ROOM, BED AND NURSING CHARGES STATEMENT");
  keyValues(doc, pairsFor(p, a));
  table(doc, ["Date", "Bed category", "Room rent", "Nursing"], [130, 159, 105, 105],
    Array.from({ length: days }, (_, i) => [`Day ${i + 1}`, a.ward.split(",")[0], inr(rate), inr(1500)]));
  doc.font("Helvetica").fontSize(8.5).text("Statement of stay for the patient's records. The itemised final bill is the document for insurance claims.", { width: 499 });
  footer(doc);
  doc.end();
}

// ---- write everything ------------------------------------------------------------------------
const seedPatients = [];
const rec = (p, a, file) => path.join(recordsDir, p.uhid, slug(a.ip), file);
const has = (claim, file) => path.join(fixturesDir, claim, file);

for (const p of patients) {
  const { admissions, ...profile } = p;
  const seedAdmissions = [];
  for (const a of admissions) {
    const docs = [];
    const add = (type, title, file, issuedOn, extra = {}) => docs.push({ id: `${slug(a.ip)}-${path.basename(file, ".pdf")}`, type, title, file: path.posix.join(p.uhid, slug(a.ip), file), issuedOn, ...extra });

    if (a.claim === "CLM-DEMO-RH-001") {
      dischargeSummary(rec(p, a, "discharge_summary.pdf"));
      billSummary(rec(p, a, "bill_summary.pdf"));
      paymentReceipt(rec(p, a, "payment_receipt.pdf"));
      itemisedBill(rec(p, a, "itemised_final_bill_provisional.pdf"), { signed: false });
      // The signed final bill exists in the billing system but is only released as a certified copy on request.
      itemisedBill(rec(p, a, "itemised_final_bill_signed.pdf"), { signed: true });
      prescription(rec(p, a, "discharge_prescription.pdf"), p, a, "07-Oct-2026", [
        "Tab. Cefuroxime 500 mg twice daily x 5 days", "Tab. Pantoprazole 40 mg once daily x 7 days", "Tab. Paracetamol 650 mg SOS for pain"]);
      labReport(rec(p, a, "lab_reports.pdf"), p, a, "LABORATORY MEDICINE - CUMULATIVE REPORT", [
        ["Haemoglobin", "02-Oct-2026", "13.4 g/dL", "13 - 17"], ["Total leucocyte count", "02-Oct-2026", "14,200 /cu mm", "4,000 - 11,000"],
        ["Total leucocyte count", "05-Oct-2026", "8,900 /cu mm", "4,000 - 11,000"], ["Total bilirubin", "02-Oct-2026", "1.6 mg/dL", "0.2 - 1.2"],
        ["SGPT (ALT)", "02-Oct-2026", "58 U/L", "7 - 56"], ["Serum creatinine", "02-Oct-2026", "0.9 mg/dL", "0.7 - 1.3"]],
        "Leucocytosis on admission, settling after treatment; mildly raised bilirubin consistent with acute cholecystitis.");
      imagingReport(rec(p, a, "histopathology_report.pdf"), p, a, "Histopathology: gall bladder specimen", "06-Oct-2026",
        "Gall bladder 7 x 3 cm, wall thickened up to 5 mm, multiple mixed calculi. Mucosa ulcerated with transmural neutrophilic infiltrate. No dysplasia or malignancy.",
        "Acute on chronic calculous cholecystitis. No malignancy.");
      roomStatement(rec(p, a, "room_and_nursing_statement.pdf"), p, a, 5, 6000);
      add("discharge_summary", "Discharge summary", "discharge_summary.pdf", "2026-10-07");
      add("bill_summary", "Bill summary", "bill_summary.pdf", "2026-10-07");
      add("payment_receipt", "Payment receipt SMH/RC/2026/09931", "payment_receipt.pdf", "2026-10-07");
      add("itemised_bill", "Itemised final bill (provisional print)", "itemised_final_bill_provisional.pdf", "2026-10-07", {
        signed: false, signedFile: path.posix.join(p.uhid, slug(a.ip), "itemised_final_bill_signed.pdf") });
      add("pharmacy_bill", "Discharge prescription", "discharge_prescription.pdf", "2026-10-07");
      add("investigation_report", "Laboratory reports (CBC, LFT, RFT)", "lab_reports.pdf", "2026-10-05");
      add("investigation_report", "Histopathology report", "histopathology_report.pdf", "2026-10-06");
      add("other", "Room and nursing charges statement", "room_and_nursing_statement.pdf", "2026-10-07");
      // What the family already has at home.
      billSummary(has(a.claim, "bill_summary.pdf"));
      paymentReceipt(has(a.claim, "payment_receipt.pdf"));
      dischargeSummary(has(a.claim, "discharge_summary.pdf"));
      prescription(has(a.claim, "discharge_prescription.pdf"), p, a, "07-Oct-2026", [
        "Tab. Cefuroxime 500 mg twice daily x 5 days", "Tab. Pantoprazole 40 mg once daily x 7 days", "Tab. Paracetamol 650 mg SOS for pain"]);
    }

    if (a.claim === "CLM-DEMO-RH-006") {
      genericDischarge(rec(p, a, "discharge_summary.pdf"), p, a,
        "Admitted with fever, cough and breathlessness for 4 days. Chest X-ray showed right lower lobe consolidation. Treated with IV ceftriaxone and azithromycin and oxygen for 2 days; afebrile from day 3.",
        "Tab. Amoxicillin-clavulanate 625 mg twice daily x 5 days; Tab. Paracetamol 650 mg SOS.");
      genericItemised(rec(p, a, "itemised_final_bill.pdf"), p, a, [
        ["Room rent", "Twin sharing", 5, 6000], ["Nursing", "Nursing charges", 5, 1500], ["Professional fees", "Physician visits (Dr. S. Iyer)", 10, 1200],
        ["Pharmacy", "Inj. Ceftriaxone, Inj. Azithromycin, IV fluids, nebulisation", 1, 21800], ["Investigations", "CBC, CRP, blood culture, chest X-ray, ABG", 1, 11650],
        ["Consumables", "Oxygen, nebuliser kits, IV sets", 1, 6900]]);
      imagingReport(rec(p, a, "chest_xray_report.pdf"), p, a, "X-ray chest PA view", "10-Jul-2026",
        "Homogeneous opacity in the right lower zone with air bronchogram; costophrenic angles clear; heart size normal.", "Right lower lobe consolidation, consistent with pneumonia.");
      prescription(rec(p, a, "discharge_prescription.pdf"), p, a, "15-Jul-2026", ["Tab. Amoxicillin-clavulanate 625 mg twice daily x 5 days", "Tab. Paracetamol 650 mg SOS for fever"]);
      add("discharge_summary", "Discharge summary", "discharge_summary.pdf", "2026-07-15");
      add("itemised_bill", "Itemised final bill", "itemised_final_bill.pdf", "2026-07-15", { signed: true });
      add("investigation_report", "Chest X-ray report", "chest_xray_report.pdf", "2026-07-10");
      add("pharmacy_bill", "Discharge prescription", "discharge_prescription.pdf", "2026-07-15");
      prescription(has(a.claim, "discharge_prescription.pdf"), p, a, "15-Jul-2026", ["Tab. Amoxicillin-clavulanate 625 mg twice daily x 5 days", "Tab. Paracetamol 650 mg SOS for fever"]);
    }

    if (a.claim === "CLM-DEMO-RH-003") {
      genericDischarge(rec(p, a, "discharge_summary.pdf"), p, a,
        "Admitted with vomiting and loose stools for one day with moderate dehydration. Managed with IV fluids, antiemetics and oral rehydration; stool culture negative. Tolerating oral diet at discharge.",
        "ORS sachets after each loose stool; Tab. Ondansetron 4 mg SOS; Cap. Probiotic once daily x 5 days.");
      genericItemised(rec(p, a, "itemised_final_bill.pdf"), p, a, [
        ["Room rent", "Twin sharing", 3, 6000], ["Nursing", "Nursing charges", 3, 1500], ["Professional fees", "Physician visits (Dr. S. Iyer)", 6, 1200],
        ["Pharmacy", "IV fluids, Inj. Ondansetron, Inj. Pantoprazole", 1, 9400], ["Investigations", "CBC, serum electrolytes, stool routine and culture", 1, 6850],
        ["Consumables", "IV sets, cannulas", 1, 2310]]);
      receipt(rec(p, a, "payment_receipt.pdf"), p, a, "Ms. Neha Sharma");
      prescription(rec(p, a, "discharge_prescription.pdf"), p, a, "21-Sep-2026", ["ORS sachets after each loose stool", "Tab. Ondansetron 4 mg SOS for vomiting", "Cap. Probiotic once daily x 5 days"]);
      add("discharge_summary", "Discharge summary", "discharge_summary.pdf", "2026-09-21");
      add("itemised_bill", "Itemised final bill", "itemised_final_bill.pdf", "2026-09-21", { signed: true });
      add("payment_receipt", "Payment receipt", "payment_receipt.pdf", "2026-09-21");
      add("pharmacy_bill", "Discharge prescription", "discharge_prescription.pdf", "2026-09-21");
      receipt(has(a.claim, "payment_receipt.pdf"), p, a, "Ms. Neha Sharma");
      prescription(has(a.claim, "discharge_prescription.pdf"), p, a, "21-Sep-2026", ["ORS sachets after each loose stool", "Tab. Ondansetron 4 mg SOS for vomiting", "Cap. Probiotic once daily x 5 days"]);
    }

    if (a.claim === "CLM-DEMO-RH-005") {
      genericDischarge(rec(p, a, "discharge_summary.pdf"), p, a,
        "Admitted with right lower abdominal pain, fever and vomiting. USG showed an inflamed, non-compressible appendix. Underwent laparoscopic appendectomy on 21-Aug-2026. Some antibiotics were bought outside as they were not stocked in the hospital pharmacy.",
        "Tab. Cefixime 100 mg DT twice daily x 5 days; Syp. Paracetamol 250 mg/5 ml, 7.5 ml SOS.");
      genericItemised(rec(p, a, "itemised_final_bill.pdf"), p, a, [
        ["Room rent", "Paediatric ward", 3, 4500], ["Nursing", "Nursing charges", 3, 1500], ["Professional fees", "Surgeon fee (Dr. Ritu Kapoor)", 1, 30000],
        ["Professional fees", "Anaesthetist fee", 1, 9000], ["Operation theatre", "OT charges", 1, 16000], ["Pharmacy", "In-hospital medicines and IV fluids", 1, 7800],
        ["Investigations", "CBC, CRP, USG abdomen, histopathology", 1, 6950]]);
      receipt(rec(p, a, "payment_receipt.pdf"), p, a, "Ms. Neha Sharma");
      prescription(rec(p, a, "ward_prescription.pdf"), p, a, "21-Aug-2026", [
        "Inj. Piperacillin + Tazobactam 2.25 g IV 8-hourly x 2 days (buy outside: not stocked)", "Inj. Amikacin 250 mg IV once daily x 4 days (buy outside)",
        "Syp. Paracetamol 250 mg/5 ml, 7.5 ml SOS"], "WARD PRESCRIPTION");
      add("discharge_summary", "Discharge summary", "discharge_summary.pdf", "2026-08-23");
      add("itemised_bill", "Itemised final bill", "itemised_final_bill.pdf", "2026-08-23", { signed: true });
      add("payment_receipt", "Payment receipt", "payment_receipt.pdf", "2026-08-23");
      add("pharmacy_bill", "Ward prescription (medicines bought outside)", "ward_prescription.pdf", "2026-08-21");
      receipt(has(a.claim, "payment_receipt.pdf"), p, a, "Ms. Neha Sharma");
    }

    seedAdmissions.push({ ...a, documents: docs });
  }
  seedPatients.push({ ...profile, admissions: seedAdmissions });
}

const seedPath = path.join(root, "apps", "hospital-portal", "data", "seed.json");
fs.mkdirSync(path.dirname(seedPath), { recursive: true });
fs.writeFileSync(seedPath, JSON.stringify({ hospital: { name: sunrise.name, portal: "Sunrise MyRecords" }, patients: seedPatients, requests: [], reissues: [] }, null, 2));
const docCount = seedPatients.flatMap((p) => p.admissions).reduce((s, a) => s + a.documents.length, 0);
console.log(`Wrote ${docCount} hospital records for ${seedPatients.length} patients to ${recordsDir}`);
