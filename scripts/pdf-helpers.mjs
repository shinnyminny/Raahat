// Drawing helpers shared by the synthetic fixture generators. Every document they produce is
// fictional and carries a "SYNTHETIC DEMO DOCUMENT" watermark and footer.
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

export const inr = (n) => `Rs. ${n.toLocaleString("en-IN")}.00`;

export function newDoc(filePath, title) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true, info: { Title: title, Author: "Raahat synthetic fixtures" } });
  doc.pipe(fs.createWriteStream(filePath));
  return doc;
}

export function watermark(doc) {
  const { x, y } = doc;
  doc.save();
  doc.rotate(-35, { origin: [300, 420] });
  doc.fontSize(42).fillColor("#d9534f").opacity(0.12).text("SYNTHETIC DEMO DOCUMENT", 40, 400, { width: 560, align: "center" });
  doc.restore();
  doc.opacity(1).fillColor("black");
  doc.x = x;
  doc.y = y;
}

// org: { name, address, phone, color }
export function letterhead(doc, org, title) {
  doc.font("Helvetica-Bold").fontSize(16).fillColor(org.color ?? "#0d4f6b").text(org.name, { align: "center" });
  doc.font("Helvetica").fontSize(9).fillColor("#333").text(`${org.address}  |  Tel ${org.phone}`, { align: "center" });
  doc.moveDown(0.3);
  doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor(org.color ?? "#0d4f6b").lineWidth(1.5).stroke();
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("black").text(title, { align: "center" });
  doc.moveDown(0.6);
}

// Two columns of "Key: value"; a pair with a third truthy element takes a full row.
export function keyValues(doc, pairs) {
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

// headers = null draws a rule instead of a header row. Columns after the first are right-aligned
// unless `align` says otherwise.
export function table(doc, headers, widths, rows, { boldRows = [], align } = {}) {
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
      const a = align?.[i] ?? (i === 0 ? "left" : "right");
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).text(String(cell), x + 3, y, { width: widths[i] - 6, align: a, lineBreak: false });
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

export function section(doc, heading, body) {
  doc.font("Helvetica-Bold").fontSize(10).fillColor("black").text(heading);
  doc.font("Helvetica").fontSize(9.5).text(body, { width: 499 });
  doc.moveDown(0.5);
}

// A round rubber stamp (up to 4 short lines) and a signature over a role line.
export function stampAndSign(doc, stampLines, signer, role, color = "#2b4fa8") {
  const y = Math.min(doc.y + 20, 700);
  doc.save();
  doc.circle(140, y + 35, 38).lineWidth(2).strokeColor(color).opacity(0.75).stroke();
  doc.circle(140, y + 35, 30).lineWidth(0.8).stroke();
  doc.fillColor(color).font("Helvetica-Bold").fontSize(6.5);
  stampLines.forEach((line, i) => doc.text(line, 105, y + 16 + i * 9, { width: 70, align: "center", lineBreak: false }));
  doc.restore();
  doc.opacity(1).fillColor("black");
  doc.font("Helvetica-Oblique").fontSize(14).fillColor("#1d2f6f").text(signer, 380, y + 18);
  doc.moveTo(360, y + 38).lineTo(530, y + 38).strokeColor("black").lineWidth(0.5).stroke();
  doc.font("Helvetica").fontSize(8).fillColor("black").text(role, 360, y + 42);
  doc.x = 48;
  doc.y = y + 85;
}

// Writes the disclaimer at the bottom of every page. The footer sits inside the bottom
// margin, so the margin is lifted while drawing to stop pdfkit adding a page.
export function footer(doc) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7).fillColor("#888")
      .text(`Synthetic document generated for the Raahat hackathon demo. Not a real document, patient or organisation.  Page ${i + 1} of ${range.count}`,
        48, 805, { width: 499, align: "center", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.fillColor("black");
}
