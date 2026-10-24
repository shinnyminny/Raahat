// Generates synthetic documents for demo claims CLM-DEMO-RH-004 to 008 into fixtures/<claim>/.
// Every hospital, pharmacy, bank, person, number and amount is fictional. Run: npm run fixtures
import path from "node:path";
import { fileURLToPath } from "node:url";
import { footer, inr, keyValues, letterhead, newDoc, section, stampAndSign, table, watermark } from "./pdf-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const out = (dir, file) => path.join(root, dir, file);
const POLICY = "KHI-2026-448812";

const sunrise = { name: "Sunrise Multispeciality Hospital", address: "Plot 14, Sector 9 (fictional address), New Delhi 110075", phone: "011-4000-0000 (sandbox)", color: "#0d4f6b" };
const lotus = { name: "Lotus Care Hospital", address: "Plot 7, Sector 44 (fictional address), Gurugram 122003", phone: "0124-400-0000 (sandbox)", color: "#6b2d7a" };
const cityCare = { name: "City Care Hospital", address: "C-12, Sector 62 (fictional address), Noida 201309", phone: "0120-400-0000 (sandbox)", color: "#8a3b12" };
const chemist = { name: "Wellness Chemist", address: "Shop 3, Main Market (fictional address), New Delhi 110075 | Drug Lic. DL-SBX-0000", phone: "011-4111-0000 (sandbox)", color: "#1f6f43" };

function start(file, title, org, heading) {
  const doc = newDoc(file, title);
  watermark(doc);
  letterhead(doc, org, heading);
  return doc;
}

function finish(doc) {
  footer(doc);
  doc.end();
}

// ---- CLM-DEMO-RH-004: Neha Sharma, dengue, Lotus Care ---------------------------------------
const neha = [
  ["Patient", "Neha Sharma"], ["Age / Sex", "34 / Female"],
  ["UHID", "LCH-UH-450981"], ["IP No.", "LCH/IP/2026/03318"],
  ["Admitted", "02-Sep-2026 22:10"], ["Discharged", "06-Sep-2026 11:30"],
  ["Consultant", "Dr. Farah Siddiqui (Internal Medicine)", true],
];

function dengueLabReports() {
  const doc = start(out("CLM-DEMO-RH-004", "lab_reports_dengue.pdf"), "Laboratory Reports", lotus, "DEPARTMENT OF LABORATORY MEDICINE - CUMULATIVE REPORT");
  keyValues(doc, [...neha, ["Sample type", "Serum / EDTA whole blood"], ["Referred by", "Dr. Farah Siddiqui"]]);
  doc.font("Helvetica-Bold").fontSize(10).text("SEROLOGY");
  table(doc, ["Test", "Collected", "Result", "Method"], [190, 100, 100, 109], [
    ["Dengue NS1 antigen", "02-Sep-2026", "POSITIVE", "ELISA"],
    ["Dengue IgM antibody", "04-Sep-2026", "POSITIVE", "ELISA"],
    ["Dengue IgG antibody", "04-Sep-2026", "Negative", "ELISA"],
    ["Malaria antigen (Pf/Pv)", "02-Sep-2026", "Negative", "Rapid card"],
  ], { align: ["left", "left", "left", "left"] });
  doc.font("Helvetica-Bold").fontSize(10).text("PLATELET COUNT (reference 1,50,000 - 4,10,000 /cu mm)");
  table(doc, ["Date", "Platelets /cu mm", "Haematocrit %", "TLC /cu mm"], [130, 130, 120, 119], [
    ["02-Sep-2026", "68,000", "44.1", "3,200"],
    ["03-Sep-2026", "41,000", "46.8", "2,900"],
    ["04-Sep-2026", "29,000", "45.2", "3,400"],
    ["05-Sep-2026", "56,000", "41.9", "4,100"],
    ["06-Sep-2026", "98,000", "39.6", "5,300"],
  ]);
  doc.font("Helvetica").fontSize(8.5).text("Impression: Serology consistent with acute dengue infection with thrombocytopenia; platelets recovering at discharge.", { width: 499 });
  stampAndSign(doc, ["LOTUS CARE", "HOSPITAL", "LABORATORY", "MEDICINE"], "R. Bhatia", "Dr. Ritu Bhatia, MD (Pathology)", lotus.color);
  finish(doc);
}

function dengueDischargeSummary() {
  const doc = start(out("CLM-DEMO-RH-004", "discharge_summary_dengue.pdf"), "Discharge Summary", lotus, "DISCHARGE SUMMARY");
  keyValues(doc, neha);
  section(doc, "Final diagnosis", "Dengue fever (NS1 positive) with thrombocytopenia, without warning signs at discharge.");
  section(doc, "Course in hospital", "Admitted with high-grade fever, myalgia and vomiting for 2 days. NS1 antigen positive; platelets fell to 29,000/cu mm on day 3. Managed with IV fluids, antipyretics and close monitoring; no transfusion needed. Platelets recovered to 98,000/cu mm at discharge.");
  section(doc, "Investigations", "Dengue serology and daily platelet counts: see laboratory reports.");
  section(doc, "Condition at discharge", "Afebrile for 48 hours, tolerating oral diet, stable.");
  section(doc, "Advice", "Oral fluids; Tab. Paracetamol 650 mg SOS; repeat platelet count after 3 days.");
  stampAndSign(doc, ["LOTUS CARE", "HOSPITAL", "GURUGRAM", "MEDICINE"], "F. Siddiqui", "Dr. Farah Siddiqui, MD (Medicine)", lotus.color);
  finish(doc);
}

// ---- CLM-DEMO-RH-005: Aarav Sharma, appendicitis, Sunrise; medicines bought outside ----------
function outsidePharmacyBills() {
  const doc = start(out("CLM-DEMO-RH-005", "outside_pharmacy_bills.pdf"), "Pharmacy Bills and Prescription", chemist, "TAX INVOICE - RETAIL PHARMACY");
  const invoices = [
    { no: "WC/2026/11842", date: "21-Aug-2026", lines: [["Inj. Piperacillin + Tazobactam 2.25 g (B. No. SBX221)", 6, 410], ["Inj. Amikacin 250 mg (B. No. SBX118)", 4, 95], ["Syp. Paracetamol 250 mg/5 ml 60 ml", 2, 68]] },
    { no: "WC/2026/11907", date: "23-Aug-2026", lines: [["Tab. Cefixime 100 mg DT (10 tabs)", 1, 189], ["Syp. Ondansetron 2 mg/5 ml 30 ml", 1, 74], ["Povidone-iodine ointment 20 g", 1, 92]] },
  ];
  let grand = 0;
  for (const inv of invoices) {
    keyValues(doc, [["Invoice No.", inv.no], ["Date", inv.date], ["Patient", "Aarav Sharma (9 / Male)"], ["Prescribed by", "Dr. Ritu Kapoor"], ["Admitted at", "Sunrise Multispeciality Hospital, IP SMH/IP/2026/08812", true]]);
    const rows = inv.lines.map(([d, q, r]) => [d, q, inr(r), inr(q * r)]);
    const total = inv.lines.reduce((s, [, q, r]) => s + q * r, 0);
    grand += total;
    rows.push(["Invoice total (incl. GST)", "", "", inr(total)]);
    table(doc, ["Item", "Qty", "MRP", "Amount"], [279, 50, 85, 85], rows, { boldRows: [rows.length - 1] });
  }
  doc.font("Helvetica-Bold").fontSize(10).text(`Total of both invoices: ${inr(grand)} (paid by UPI)`);
  stampAndSign(doc, ["WELLNESS", "CHEMIST", "REG. PHARMACIST", "SANDBOX"], "S. Gupta", "Registered Pharmacist (sandbox)", chemist.color);

  doc.addPage();
  watermark(doc);
  letterhead(doc, sunrise, "PRESCRIPTION");
  keyValues(doc, [["Patient", "Aarav Sharma"], ["Age / Sex", "9 / Male"], ["IP No.", "SMH/IP/2026/08812"], ["Date", "21-Aug-2026"], ["Diagnosis", "Acute appendicitis, post laparoscopic appendectomy (21-Aug-2026)", true]]);
  doc.font("Helvetica-Bold").fontSize(16).text("Rx");
  [
    "1. Inj. Piperacillin + Tazobactam 2.25 g IV 8-hourly x 2 days (not available in hospital pharmacy - buy outside)",
    "2. Inj. Amikacin 250 mg IV once daily x 4 days (buy outside)",
    "3. Syp. Paracetamol 250 mg/5 ml, 7.5 ml SOS for fever or pain",
    "4. On discharge: Tab. Cefixime 100 mg DT twice daily x 5 days; Syp. Ondansetron 2 mg/5 ml, 5 ml SOS; Povidone-iodine ointment for port sites",
  ].forEach((l) => doc.font("Helvetica").fontSize(10).text(l, { width: 499 }).moveDown(0.3));
  stampAndSign(doc, ["SUNRISE", "MULTISPECIALITY", "HOSPITAL", "PAEDIATRIC SURG."], "R. Kapoor", "Dr. Ritu Kapoor, MCh (Paediatric Surgery)");
  finish(doc);
}

// ---- CLM-DEMO-RH-006: Ramesh Sharma, pneumonia; cancelled cheque for NEFT ---------------------
function cancelledCheque() {
  const doc = newDoc(out("CLM-DEMO-RH-006", "cancelled_cheque.pdf"), "Cancelled Cheque");
  watermark(doc);
  const x = 48, y = 90, w = 499, h = 230;
  doc.roundedRect(x, y, w, h, 8).lineWidth(1).strokeColor("#3b5b8c").stroke();
  doc.rect(x, y, w, 34).fill("#e8eef7").fillColor("black");
  doc.font("Helvetica-Bold").fontSize(14).fillColor("#1f3b66").text("SANDBOX BANK LTD. (FICTIONAL)", x + 14, y + 10);
  doc.font("Helvetica").fontSize(8).fillColor("#333").text("Branch: Dwarka Sector 9, New Delhi (fictional)  |  IFSC: SBXB0001234  |  MICR: 000000000", x + 14, y + 42);
  doc.font("Helvetica").fontSize(9).text("Date  _ _ / _ _ / _ _ _ _", x + 340, y + 60);
  doc.text("Pay ______________________________________________________________ or Bearer", x + 14, y + 85);
  doc.text("Rupees __________________________________________________   Rs. [            ]", x + 14, y + 110);
  doc.font("Helvetica-Bold").fontSize(10).text("A/c No. 0000 1234 5678 90", x + 14, y + 140);
  doc.font("Helvetica").fontSize(9).text("SB Account", x + 14, y + 156);
  doc.font("Helvetica-Bold").fontSize(11).text("RAMESH SHARMA", x + 330, y + 175);
  doc.font("Helvetica").fontSize(8).text("Please sign above", x + 340, y + 195);
  doc.font("Courier").fontSize(10).text("\"000123\"  000000000:  123456\"  10", x + 120, y + 212);
  doc.save();
  doc.rotate(-12, { origin: [x + w / 2, y + h / 2] });
  doc.font("Helvetica-Bold").fontSize(54).fillColor("#c0392b").opacity(0.55).text("CANCELLED", x + 60, y + 85, { width: 380, align: "center" });
  doc.restore();
  doc.opacity(1).fillColor("black");
  doc.x = 48;
  doc.y = y + h + 30;
  keyValues(doc, [
    ["Account holder", "Ramesh Sharma (policyholder / proposer)"], ["Policy No.", POLICY],
    ["Purpose", "NEFT settlement of claim CLM-DEMO-RH-006", true],
  ]);
  doc.font("Helvetica").fontSize(9).text("Cancelled cheque submitted by the proposer for crediting the claim amount. Fictional bank and account; not usable for any transaction.", { width: 499 });
  finish(doc);
}

// ---- CLM-DEMO-RH-007: Ramesh Sharma, hernia repair, City Care --------------------------------
const rameshHernia = [
  ["Patient", "Ramesh Sharma"], ["Age / Sex", "61 / Male"],
  ["UHID", "CCH-UH-118402"], ["IP No.", "CCH/IP/2026/02207"],
  ["Admitted", "05-Jun-2026 08:00"], ["Discharged", "07-Jun-2026 13:20"],
  ["Surgeon", "Dr. Vikram Malhotra (General & Laparoscopic Surgery)", true],
];

function herniaDischargeSummary() {
  const doc = start(out("CLM-DEMO-RH-007", "discharge_summary_hernia.pdf"), "Discharge Summary", cityCare, "DISCHARGE SUMMARY");
  keyValues(doc, rameshHernia);
  section(doc, "Final diagnosis", "Right direct inguinal hernia.");
  section(doc, "Procedure", "Laparoscopic totally extraperitoneal (TEP) hernia repair with polypropylene mesh, under general anaesthesia, on 05-Jun-2026. Detailed operation notes are kept in the hospital record.");
  section(doc, "Course in hospital", "Uneventful post-operative recovery; ambulant on day 1; tolerating normal diet.");
  section(doc, "Condition at discharge", "Stable; port sites healthy.");
  section(doc, "Follow-up", "Surgical OPD after 7 days. Avoid lifting heavy weights for 6 weeks.");
  stampAndSign(doc, ["CITY CARE", "HOSPITAL", "NOIDA", "SURGERY"], "V. Malhotra", "Dr. Vikram Malhotra, MS (General Surgery)", cityCare.color);
  finish(doc);
}

function herniaOtNotes() {
  const doc = start(out("CLM-DEMO-RH-007", "ot_notes_hernia.pdf"), "Operation Notes", cityCare, "OPERATION THEATRE NOTES");
  keyValues(doc, [...rameshHernia, ["Date of surgery", "05-Jun-2026"], ["OT", "OT-2, 09:10 - 10:25"], ["Anaesthetist", "Dr. Pooja Nair (GA)"], ["Assistant", "Dr. Kabir Rao"]]);
  section(doc, "Pre-operative diagnosis", "Right direct inguinal hernia.");
  section(doc, "Procedure", "Laparoscopic totally extraperitoneal (TEP) repair of right inguinal hernia.");
  section(doc, "Findings", "Direct defect approx. 3 x 3 cm in Hesselbach's triangle; no indirect sac; cord structures normal.");
  section(doc, "Steps", "Infra-umbilical incision; preperitoneal space created with balloon dissector; three midline ports. Direct sac reduced. 15 x 15 cm polypropylene mesh placed covering the myopectineal orifice and fixed with two absorbable tackers. Haemostasis confirmed; ports closed in layers.");
  section(doc, "Implant", "Polypropylene mesh 15 x 15 cm, Lot SBX-MESH-0416 (implant sticker affixed in the hospital record; copy attached to the original).");
  section(doc, "Blood loss / complications", "Minimal / none.");
  stampAndSign(doc, ["CITY CARE", "HOSPITAL", "OPERATION", "THEATRE"], "V. Malhotra", "Operating surgeon: Dr. Vikram Malhotra, MS", cityCare.color);
  finish(doc);
}

// ---- CLM-DEMO-RH-008: Sunita Sharma, knee arthroscopy, Lotus Care ---------------------------
const sunita = [
  ["Patient", "Sunita Sharma"], ["Age / Sex", "58 / Female"],
  ["UHID", "LCH-UH-401276"], ["Referred by", "Dr. Arjun Sethi (Orthopaedics)"],
];

function kneeXray() {
  const doc = start(out("CLM-DEMO-RH-008", "knee_xray_report.pdf"), "X-ray Report", lotus, "DEPARTMENT OF RADIOLOGY - X-RAY REPORT");
  keyValues(doc, [...sunita, ["Study", "X-ray right knee, AP and lateral"], ["Date", "28-Apr-2026"]]);
  section(doc, "Findings", "Mild reduction of the medial joint space. Small marginal osteophytes. No fracture or dislocation. Soft tissues unremarkable.");
  section(doc, "Impression", "Early degenerative changes of the right knee. No bony injury. Suggest MRI if internal derangement is suspected clinically.");
  stampAndSign(doc, ["LOTUS CARE", "HOSPITAL", "RADIOLOGY", "X-RAY"], "M. Iyer", "Dr. Meera Iyer, MD (Radiodiagnosis)", lotus.color);
  finish(doc);
}

function kneeMri() {
  const doc = start(out("CLM-DEMO-RH-008", "knee_mri_report.pdf"), "MRI Report", lotus, "DEPARTMENT OF RADIOLOGY - MRI REPORT");
  keyValues(doc, [...sunita, ["Study", "MRI right knee (1.5 T), non-contrast"], ["Date", "02-May-2026"]]);
  section(doc, "Findings", "Complex tear involving the posterior horn and body of the medial meniscus, extending to the inferior articular surface. Lateral meniscus intact. ACL and PCL intact. Mild joint effusion. Grade II chondromalacia of the medial femoral condyle.");
  section(doc, "Impression", "Complex tear of the posterior horn of the medial meniscus, right knee, with mild effusion. Arthroscopic correlation advised.");
  stampAndSign(doc, ["LOTUS CARE", "HOSPITAL", "RADIOLOGY", "MRI"], "M. Iyer", "Dr. Meera Iyer, MD (Radiodiagnosis)", lotus.color);
  finish(doc);
}

dengueLabReports();
dengueDischargeSummary();
outsidePharmacyBills();
cancelledCheque();
herniaDischargeSummary();
herniaOtNotes();
kneeXray();
kneeMri();
console.log(`Wrote 8 fixtures for claims 004-008 to ${root}`);
