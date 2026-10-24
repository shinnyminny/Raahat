// Turns a hospital record into a certified, signed and sealed reissue by stamping its last page.
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

const BLUE = rgb(0.17, 0.31, 0.66);

export async function certify(pdfBytes, { reason, date, requestNo }) {
  const pdf = await PDFDocument.load(pdfBytes);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const page = pdf.getPages().at(-1);
  const { width } = page.getSize();

  // Certification box across the bottom of the page.
  const x = 48, y = 70, w = width - 96, h = 120;
  page.drawRectangle({ x, y, width: w, height: h, borderColor: BLUE, borderWidth: 1.5, color: rgb(1, 1, 1), opacity: 0.92 });
  page.drawText("CERTIFIED TRUE COPY", { x: x + 14, y: y + h - 24, size: 13, font, color: BLUE });
  const textWidth = w - 140; // keep clear of the seal on the right
  page.drawText(`Reissued on ${date} by Medical Records, Sunrise Multispeciality Hospital.`, { x: x + 14, y: y + h - 42, size: 8.5, font: regular, maxWidth: textWidth });
  // One line only: trim the quoted reason until it fits beside the seal.
  let line = `Request ${requestNo}. Reason: ${reason}`;
  while (regular.widthOfTextAtSize(line, 8.5) > textWidth && line.length > 20) line = line.slice(0, -2).trimEnd() + "…";
  page.drawText(line, { x: x + 14, y: y + h - 55, size: 8.5, font: regular });
  page.drawText("Signed and sealed for submission to the insurer.", { x: x + 14, y: y + h - 68, size: 8.5, font: regular });

  // Seal.
  const cx = x + w - 70, cy = y + 52;
  page.drawCircle({ x: cx, y: cy, size: 40, borderColor: BLUE, borderWidth: 2, opacity: 0.85 });
  page.drawCircle({ x: cx, y: cy, size: 32, borderColor: BLUE, borderWidth: 0.8 });
  ["SUNRISE", "MULTISPECIALITY", "HOSPITAL", "MEDICAL RECORDS"].forEach((t, i) => {
    const size = 6.2;
    page.drawText(t, { x: cx - font.widthOfTextAtSize(t, size) / 2, y: cy + 13 - i * 9, size, font, color: BLUE });
  });

  // Signature.
  page.drawText("P. Verma", { x: x + 14, y: y + 22, size: 16, font: italic, color: rgb(0.11, 0.18, 0.43), rotate: degrees(2) });
  page.drawLine({ start: { x: x + 14, y: y + 18 }, end: { x: x + 180, y: y + 18 }, thickness: 0.6 });
  page.drawText("Authorised signatory, Medical Records", { x: x + 14, y: y + 8, size: 7.5, font: regular });

  return Buffer.from(await pdf.save());
}
