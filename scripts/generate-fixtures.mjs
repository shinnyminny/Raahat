// Generates the synthetic documents for demo case DEMO-RH-001 into fixtures/.
// Every name, number and amount is fictional. Run: npm run fixtures
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";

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

const inr = (n) => `Rs. ${n.toLocaleString("en-IN")}.00`;

// ---- drawing helpers -------------------------------------------------------

function newDoc(file, title) {
  const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true, info: { Title: title, Author: "Raahat synthetic fixtures" } });
  doc.pipe(fs.createWriteStream(path.join(outDir, file)));
  return doc;
}

function watermark(doc) {
  const { x, y } = doc;
  doc.save();
  doc.rotate(-35, { origin: [300, 420] });
  doc.fontSize(42).fillColor("#d9534f").opacity(0.12).text("SYNTHETIC DEMO DOCUMENT", 40, 400, { width: 560, align: "center" });
  doc.restore();
  doc.opacity(1).fillColor("black");
  doc.x = x;
  doc.y = y;
}

function letterhead(doc, title) {
  doc.font("Helvetica-Bold").fontSize(16).fillColor("#0d4f6b").text(hospital.name, { align: "center" });
  doc.font("Helvetica").fontSize(9).fillColor("#333").text(`${hospital.address}  |  Tel ${hospital.phone}`, { align: "center" });
  doc.moveDown(0.3);
  doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor("#0d4f6b").lineWidth(1.5).stroke();
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("black").text(title, { align: "center" });
  doc.moveDown(0.6);
}

// Two columns of "Key: value"; a pair with a third truthy element takes a full row.
function keyValues(doc, pairs) {
  let y = doc.y;
  let col = 0;
  for (const [k, v, wide] of pairs) {
    if (wide && col === 1) {
      y += 15;
      col = 0;
    }
    doc.font("Helvetica-Bold").fontSize(9).text(`${k}:`, 48 + col * 250, y, { continued: true }).font("Helvetica").text(` ${v}`);
    if (wide || col === 1) {
      y += 15;
      col = 0;
    } else {
      col = 1;
    }
  }
  doc.x = 48;
  doc.y = y + (col ? 15 : 0) + 8;
}

// headers = null draws a rule instead of a header row.
function table(doc, headers, widths, rows, { boldRows = [] } = {}) {
  const x0 = 48;
  const rowH = 15;
  const drawRow = (cells, bold, fill) => {
    if (doc.y > 760) {
      doc.addPage();
      watermark(doc);
    }
    const y = doc.y;
    if (fill) doc.rect(x0, y - 2, widths.reduce((a, b) => a + b, 0), rowH).fill(fill).fillColor("black");
    let x = x0;
    cells.forEach((cell, i) => {
      const align = i === 0 ? "left" : "right";
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).text(String(cell), x + 3, y, { width: widths[i] - 6, align, lineBreak: false });
      x += widths[i];
    });
    doc.x = x0;
    doc.y = y + rowH;
  };
  if (headers) {
    drawRow(headers, true, "#e6eef2");
  } else {
    doc.moveTo(x0, doc.y).lineTo(x0 + widths.reduce((a, b) => a + b, 0), doc.y).strokeColor("#333").lineWidth(1).stroke();
    doc.y += 5;
  }
  rows.forEach((r, i) => drawRow(r, boldRows.includes(i)));
  doc.moveDown(0.5);
}

function stampAndSign(doc, label) {
  const y = Math.min(doc.y + 20, 700);
  doc.save();
  doc.circle(140, y + 35, 38).lineWidth(2).strokeColor("#2b4fa8").opacity(0.75).stroke();
  doc.circle(140, y + 35, 30).lineWidth(0.8).stroke();
  doc.fillColor("#2b4fa8").font("Helvetica-Bold").fontSize(6.5);
  ["SUNRISE", "MULTISPECIALITY", "HOSPITAL", label].forEach((line, i) =>
    doc.text(line, 105, y + 16 + i * 9, { width: 70, align: "center", lineBreak: false })
  );
  doc.restore();
  doc.opacity(1).fillColor("black");
  doc.font("Helvetica-Oblique").fontSize(14).fillColor("#1d2f6f").text("P. Verma", 380, y + 18);
  doc.moveTo(360, y + 38).lineTo(530, y + 38).strokeColor("black").lineWidth(0.5).stroke();
  doc.font("Helvetica").fontSize(8).fillColor("black").text("Authorised signatory, Billing", 360, y + 42);
  doc.x = 48;
  doc.y = y + 85;
}

// Writes the disclaimer at the bottom of every page. The footer sits inside the bottom
// margin, so the margin is lifted while drawing to stop pdfkit adding a page.
function footer(doc) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7).fillColor("#888")
      .text(`Synthetic document generated for the Raahat hackathon demo. Not a real bill, patient or hospital.  Page ${i + 1} of ${range.count}`,
        48, 805, { width: 499, align: "center", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.fillColor("black");
}

const patientPairs = [
  ["Patient", patient.name], ["Age / Sex", patient.age],
  ["UHID", patient.uhid], ["IP No.", patient.ipNo],
  ["Admitted", patient.admitted], ["Discharged", patient.discharged],
  ["Ward", patient.ward, true], ["Consultant", patient.consultant, true],
];

// ---- documents --------------------------------------------------------------

function itemisedBill() {
  const doc = newDoc("itemised_final_bill.pdf", "Itemised Final Hospital Bill");
  watermark(doc);
  letterhead(doc, "FINAL BILL - ITEMISED (DETAILED BREAK-UP)");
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
  doc.font("Helvetica").fontSize(8).text("Certified that the above charges are as per the hospital tariff and the services were rendered to the patient during the admission.");
  stampAndSign(doc, "BILLING DEPT.");
  footer(doc);
  doc.end();
}

function billSummary() {
  const doc = newDoc("bill_summary.pdf", "Hospital Bill Summary");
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

function paymentReceipt() {
  const doc = newDoc("payment_receipt.pdf", "Payment Receipt");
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

function dischargeSummary() {
  const doc = newDoc("discharge_summary.pdf", "Discharge Summary");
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

fs.mkdirSync(outDir, { recursive: true });
itemisedBill();
billSummary();
paymentReceipt();
dischargeSummary();
console.log(`Wrote 4 fixtures to ${outDir} (total ${inr(grandTotal)})`);
