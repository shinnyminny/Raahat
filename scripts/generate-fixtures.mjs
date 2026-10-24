// Generates the synthetic documents for demo case DEMO-RH-001 into fixtures/ (claims 004-008:
// generate-case-fixtures.mjs).
// Every name, number and amount is fictional. Run: npm run fixtures
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { footer, inr, keyValues, letterhead as drawLetterhead, newDoc as createDoc, stampAndSign as drawStamp, table, watermark } from "./pdf-helpers.mjs";

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

const hospital = {
  name: "Sunrise Multispeciality Hospital",
  address: "Plot 14, Sector 9 (fictional address), New Delhi 110075",
  phone: "011-4000-0000 (sandbox)",
};

const patient = {
  name: "Ramesh Sharma",
  age: "61 / Male",
  uhid: "SMH-UH-778213",
  ipNo: "SMH/IP/2026/10421",
  admitted: "02-Oct-2026 09:40",
  discharged: "07-Oct-2026 12:15",
  ward: "Twin sharing, Ward 3B, Bed 12",
  consultant: "Dr. Anil Mehta (General & Laparoscopic Surgery)",
  insurer: "Kavach Health Insurance (sandbox)",
  policyNo: "KHI-2026-448812",
  claimNo: "CLM-DEMO-RH-001",
};

const newDoc = (file, title) => createDoc(path.isAbsolute(file) ? file : path.join(outDir, file), title);
const letterhead = (doc, title) => drawLetterhead(doc, hospital, title);
const stampAndSign = (doc, label) => drawStamp(doc, ["SUNRISE", "MULTISPECIALITY", "HOSPITAL", label], "P. Verma", "Authorised signatory, Billing");

const billNo = "SMH/FB/2026/05518";
const billDate = "07-Oct-2026";

// Itemised lines: [description, qty, rate]. Category totals must add up to the claimed amount.
const itemised = {
  "Room rent": [["Room rent - twin sharing", 5, 6000]],
  "Nursing charges": [["Nursing charges", 5, 1500]],
  "Professional fees": [
    ["Surgeon fee - laparoscopic cholecystectomy (Dr. Anil Mehta)", 1, 35000],
    ["Anaesthetist fee (Dr. Kavita Rao)", 1, 10000],
    ["Physician visits (Dr. S. Iyer)", 8, 1200],
  ],
  "Operation theatre": [["OT charges - major laparoscopic procedure", 1, 22000]],
  Pharmacy: [
    ["Inj. Ceftriaxone 1 g", 10, 320],
    ["Inj. Metronidazole 500 mg", 10, 180],
    ["Inj. Pantoprazole 40 mg", 8, 220],
    ["Inj. Paracetamol 1 g IV", 10, 250],
    ["IV fluids (RL / NS 500 ml)", 20, 140],
    ["Anaesthesia drugs (set)", 1, 9800],
    ["Inj. Tramadol 50 mg", 6, 95],
    ["Inj. Ondansetron 4 mg", 8, 75],
    ["Inj. Enoxaparin 40 mg", 4, 950],
    ["Discharge medicines (7 days)", 1, 1620],
  ],
  Consumables: [
    ["Laparoscopic trocar set", 1, 6500],
    ["Surgical gloves, gowns, masks", 1, 2150],
    ["Syringes, cannulas, IV sets", 1, 1850],
    ["Ligation clips (cartridge)", 1, 1900],
    ["Dressing materials", 1, 750],
  ],
  Investigations: [
    ["Complete blood count", 3, 650],
    ["Liver function test", 2, 1200],
    ["Renal function test", 2, 1100],
    ["Blood sugar (random)", 4, 250],
    ["Coagulation profile (PT/INR, aPTT)", 1, 1400],
    ["USG whole abdomen", 1, 2500],
    ["CT abdomen with contrast", 1, 9500],
    ["X-ray chest PA view", 1, 600],
    ["ECG", 1, 400],
    ["Histopathology - gall bladder specimen", 1, 3200],
  ],
  "Diet and other": [
    ["Admission / registration", 1, 1000],
    ["Patient diet", 5, 500],
  ],
};

const CLAIMED_TOTAL = 184350;
const categoryTotals = Object.entries(itemised).map(([cat, lines]) => [cat, lines.reduce((s, [, q, r]) => s + q * r, 0)]);
const grandTotal = categoryTotals.reduce((s, [, t]) => s + t, 0);
if (grandTotal !== CLAIMED_TOTAL) throw new Error(`Itemised total ${grandTotal} does not match claimed ${CLAIMED_TOTAL}`);

const patientPairs = [
  ["Patient", patient.name], ["Age / Sex", patient.age],
  ["UHID", patient.uhid], ["IP No.", patient.ipNo],
  ["Admitted", patient.admitted], ["Discharged", patient.discharged],
  ["Ward", patient.ward, true], ["Consultant", patient.consultant, true],
];

// ---- documents --------------------------------------------------------------

// `signed: false` produces the hospital's provisional computer print: same figures, no seal or
// signature. The hospital portal holds that print and issues a certified copy on request.
export function itemisedBill(file = "itemised_final_bill.pdf", { signed = true } = {}) {
  const doc = newDoc(file, signed ? "Itemised Final Hospital Bill" : "Itemised Final Hospital Bill (Provisional)");
  watermark(doc);
  letterhead(doc, signed ? "FINAL BILL - ITEMISED (DETAILED BREAK-UP)" : "FINAL BILL - ITEMISED (PROVISIONAL PRINT)");
  keyValues(doc, [["Bill No.", billNo], ["Bill date", billDate], ...patientPairs, ["Payer", "Self (reimbursement)"], ["Policy No.", patient.policyNo]]);
  for (const [cat, lines] of Object.entries(itemised)) {
    const rows = lines.map(([d, q, r]) => [d, q, inr(r), inr(q * r)]);
    const total = lines.reduce((s, [, q, r]) => s + q * r, 0);
    rows.push([`${cat} total`, "", "", inr(total)]);
    doc.font("Helvetica-Bold").fontSize(10).text(cat.toUpperCase());
    table(doc, ["Description", "Qty", "Rate", "Amount"], [279, 50, 85, 85], rows, { boldRows: [rows.length - 1] });
  }
  table(doc, null, [279, 50, 85, 85], [
    ["GROSS TOTAL", "", "", inr(grandTotal)],
    ["Less: discount", "", "", inr(0)],
    ["NET AMOUNT PAYABLE", "", "", inr(grandTotal)],
    ["Amount received (Receipt SMH/RC/2026/09931)", "", "", inr(grandTotal)],
    ["BALANCE DUE", "", "", inr(0)],
  ], { boldRows: [0, 2, 4] });
  if (signed) {
    doc.font("Helvetica").fontSize(8).text("Certified that the above charges are as per the hospital tariff and the services were rendered to the patient during the admission.");
    stampAndSign(doc, "BILLING DEPT.");
  } else {
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#a32121").text("Provisional computer print. Not valid for insurance claims without the signature of the billing officer and the hospital seal.", { width: 499 });
    doc.fillColor("black");
  }
  footer(doc);
  doc.end();
}

export function billSummary(file = "bill_summary.pdf") {
  const doc = newDoc(file, "Hospital Bill Summary");
  watermark(doc);
  letterhead(doc, "BILL SUMMARY");
  keyValues(doc, [["Bill No.", billNo], ["Bill date", billDate], ...patientPairs]);
  table(doc, ["Category", "Amount"], [380, 119], [
    ...categoryTotals.map(([c, t]) => [c, inr(t)]),
    ["TOTAL", inr(grandTotal)],
    ["Amount received", inr(grandTotal)],
    ["Balance due", inr(0)],
  ], { boldRows: [categoryTotals.length] });
  doc.font("Helvetica").fontSize(8).text("This is a summary of charges. A detailed (itemised) bill is available from the billing desk on request.");
  stampAndSign(doc, "BILLING DEPT.");
  footer(doc);
  doc.end();
}

export function paymentReceipt(file = "payment_receipt.pdf") {
  const doc = newDoc(file, "Payment Receipt");
  watermark(doc);
  letterhead(doc, "PAYMENT RECEIPT");
  keyValues(doc, [
    ["Receipt No.", "SMH/RC/2026/09931"], ["Date", "07-Oct-2026 11:52"],
    ["Patient", patient.name], ["IP No.", patient.ipNo],
    ["Against bill", billNo], ["Mode", "UPI (ref 6281 9934 1102)"],
  ]);
  doc.font("Helvetica").fontSize(11).text(`Received with thanks from Ms. Neha Sharma (on behalf of ${patient.name}) the sum of`, { width: 499 });
  doc.moveDown(0.3);
  doc.font("Helvetica-Bold").fontSize(14).text(`${inr(grandTotal)}`);
  doc.font("Helvetica").fontSize(10).text("(Rupees One Lakh Eighty-Four Thousand Three Hundred and Fifty only)");
  doc.moveDown(0.5).text("towards final settlement of the inpatient bill.");
  stampAndSign(doc, "CASH COUNTER");
  footer(doc);
  doc.end();
}

export function dischargeSummary(file = "discharge_summary.pdf") {
  const doc = newDoc(file, "Discharge Summary");
  watermark(doc);
  letterhead(doc, "DISCHARGE SUMMARY");
  keyValues(doc, patientPairs);
  const section = (h, body) => {
    doc.font("Helvetica-Bold").fontSize(10).text(h);
    doc.font("Helvetica").fontSize(9.5).text(body, { width: 499 });
    doc.moveDown(0.5);
  };
  section("Final diagnosis", "Acute calculous cholecystitis.");
  section("Procedure", "Laparoscopic cholecystectomy under general anaesthesia on 03-Oct-2026.");
  section("Presenting complaints", "Pain in right upper abdomen for 3 days with fever and vomiting.");
  section("Course in hospital", "USG and CT abdomen showed a distended gall bladder with multiple calculi and wall thickening. Started on IV antibiotics and analgesics. Underwent laparoscopic cholecystectomy on 03-Oct-2026; specimen sent for histopathology. Post-operative period uneventful. Tolerating oral diet, afebrile and ambulant at discharge.");
  section("Condition at discharge", "Stable.");
  section("Medication on discharge", "Tab. Cefuroxime 500 mg twice daily x 5 days; Tab. Pantoprazole 40 mg once daily x 7 days; Tab. Paracetamol 650 mg SOS for pain.");
  section("Follow-up", "Surgical OPD after 7 days with histopathology report. Return earlier if fever, jaundice or wound discharge.");
  doc.moveDown(1);
  doc.font("Helvetica-Oblique").fontSize(14).fillColor("#1d2f6f").text("A. Mehta", 380);
  doc.font("Helvetica").fontSize(8).fillColor("black").text("Dr. Anil Mehta, MS (General Surgery) - Reg. No. DMC/SBX/00000", 300);
  footer(doc);
  doc.end();
}

export { patient as claim001Patient, hospital as sunrise };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.mkdirSync(outDir, { recursive: true });
  itemisedBill();
  billSummary();
  paymentReceipt();
  dischargeSummary();
  console.log(`Wrote 4 fixtures to ${outDir} (total ${inr(grandTotal)})`);
}
