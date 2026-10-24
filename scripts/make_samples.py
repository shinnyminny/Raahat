"""Generates the fictional sample claim packet used in the Raahat demo.

All names, numbers and the hospital are invented. Every page is marked SAMPLE.
Run: python3 scripts/make_samples.py   (needs reportlab and pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent.parent / "public" / "samples"
PACKET = ROOT / "packet"
LATER = ROOT / "from-hospital"
PACKET.mkdir(parents=True, exist_ok=True)
LATER.mkdir(parents=True, exist_ok=True)

HOSP = "NAVJEEVAN CARE HOSPITAL"
HOSP_ADDR = "Plot 14, Road No. 44, Pitampura, Delhi 110034  |  Ph: 011-0000-1234 (sample)"
PATIENT = "Mr. Rakesh Verma"
UHID = "NCH/26/104882"
IPD = "IP-26-07731"
DOC = "Dr. Anil Mehra, MD (Medicine)"
W, H = A4


def header(c: canvas.Canvas, title: str):
    c.setFillColor(colors.HexColor("#0d4d6b"))
    c.rect(0, H - 28 * mm, W, 28 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 17)
    c.drawString(18 * mm, H - 14 * mm, HOSP)
    c.setFont("Helvetica", 8.5)
    c.drawString(18 * mm, H - 20 * mm, HOSP_ADDR)
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 13)
    c.drawCentredString(W / 2, H - 38 * mm, title)
    c.setFont("Helvetica", 9)
    c.drawString(18 * mm, H - 46 * mm, f"Patient: {PATIENT}   Age/Sex: 61 Y / M   UHID: {UHID}   IPD No: {IPD}")
    c.line(18 * mm, H - 49 * mm, W - 18 * mm, H - 49 * mm)


def footer(c: canvas.Canvas):
    c.saveState()
    c.setFont("Helvetica-Bold", 60)
    c.setFillColor(colors.Color(0.85, 0.2, 0.2, alpha=0.12))
    c.translate(W / 2, H / 2)
    c.rotate(35)
    c.drawCentredString(0, 0, "SAMPLE")
    c.restoreState()
    c.setFont("Helvetica-Oblique", 7.5)
    c.setFillColor(colors.grey)
    c.drawCentredString(W / 2, 10 * mm, "Fictional sample document for the Raahat hackathon demo. Not a real medical record.")
    c.setFillColor(colors.black)


def lines(c: canvas.Canvas, y: float, rows, size=9.5, gap=5.6, x=18 * mm, bold_first=False):
    for i, r in enumerate(rows):
        c.setFont("Helvetica-Bold" if (bold_first and i == 0) else "Helvetica", size)
        c.drawString(x, y, r)
        y -= gap * mm
    return y


def table(c, y, cols, widths, rows, size=8.8):
    x0 = 18 * mm
    c.setFont("Helvetica-Bold", size)
    x = x0
    for col, w in zip(cols, widths):
        c.drawString(x + 1.5 * mm, y, col)
        x += w
    y -= 2 * mm
    c.line(x0, y, x0 + sum(widths), y)
    y -= 4.5 * mm
    c.setFont("Helvetica", size)
    for r in rows:
        x = x0
        for cell, w in zip(r, widths):
            c.drawString(x + 1.5 * mm, y, str(cell))
            x += w
        y -= 5.2 * mm
    c.line(x0, y + 2.5 * mm, x0 + sum(widths), y + 2.5 * mm)
    return y


def signature(c, y, who=DOC):
    c.setFont("Helvetica-Oblique", 10)
    c.drawString(W - 80 * mm, y, "Sd/-")
    c.setFont("Helvetica", 8.5)
    c.drawString(W - 80 * mm, y - 5 * mm, who)


# 1. Discharge summary
def discharge_summary():
    c = canvas.Canvas(str(PACKET / "discharge_summary.pdf"), pagesize=A4)
    header(c, "DISCHARGE SUMMARY")
    y = H - 58 * mm
    y = lines(c, y, [
        "Date of admission: 08-Oct-2026 11:20     Date of discharge: 11-Oct-2026 13:05",
        f"Consultant: {DOC}     Ward: General Ward, Bed 212",
        "",
        "Final diagnosis: Acute gastroenteritis with moderate dehydration.",
        "",
        "History: 61-year-old male presented with loose stools (8-10 episodes/day), vomiting and weakness",
        "for 2 days. Seen in OPD on 07-Oct-2026; advised admission in view of dehydration and low BP.",
        "",
        "Course in hospital: Managed with IV fluids, IV antibiotics, antiemetics and PPI. Stool and blood",
        "investigations done (reports attached separately). Symptoms settled by day 3; tolerating orally.",
        "",
        "Condition at discharge: Stable, afebrile, haemodynamically normal.",
        "",
        "Medicines on discharge:",
        "  1. Tab Ofloxacin 200 mg  BD x 3 days",
        "  2. Cap Racecadotril 100 mg  TDS x 2 days",
        "  3. ORS sachets  as needed",
        "  4. Tab Pantoprazole 40 mg  OD before breakfast x 5 days",
        "",
        "Advice: Oral fluids, soft diet, review in OPD after 1 week or earlier if symptoms recur.",
    ])
    signature(c, y - 6 * mm)
    footer(c)
    c.showPage()
    c.save()


# 2. Final bill
def final_bill():
    c = canvas.Canvas(str(PACKET / "final_hospital_bill.pdf"), pagesize=A4)
    header(c, "FINAL BILL (IN-PATIENT)")
    y = H - 58 * mm
    y = lines(c, y, ["Bill No: NCH/FB/26/5532     Bill date: 11-Oct-2026     Payer: Self (reimbursement)"])
    y = table(c, y - 2 * mm, ["Head", "Details", "Amount (Rs)"], [55 * mm, 80 * mm, 35 * mm], [
        ["Room rent", "General ward, 3 days @ 3,500", "10,500.00"],
        ["Nursing charges", "3 days", "3,600.00"],
        ["Consultation", "Dr. Anil Mehra, 6 visits", "6,000.00"],
        ["Investigations", "CBC, KFT, electrolytes, stool R/M, culture", "8,850.00"],
        ["IV fluids & consumables", "As per itemised list", "14,272.00"],
        ["Pharmacy (in-house)", "Bills PH-2201, PH-2207, PH-2215", "10,968.00"],
        ["Procedure charges", "IV cannulation, monitoring", "4,260.00"],
        ["Admin & registration", "", "1,500.00"],
        ["Medicines on discharge", "", "8,500.00"],
    ])
    c.setFont("Helvetica-Bold", 10)
    c.drawString(118 * mm, y - 3 * mm, "Total: Rs 68,450.00")
    c.setFont("Helvetica", 9)
    c.drawString(18 * mm, y - 12 * mm, "Paid by: Sunita Verma (daughter) via UPI. Receipt No. NCH/RC/26/9921.")
    signature(c, y - 26 * mm, "Billing Executive")
    footer(c)
    c.showPage()
    c.save()


PHARM = [
    ("PH-2201", "08-Oct-2026", [("Inj Ceftriaxone 1 g", 6, 98.0), ("Inj Ondansetron 4 mg", 6, 22.0), ("Inj Pantoprazole 40 mg", 3, 64.0), ("RL 500 ml", 8, 92.0), ("IV set + cannula", 2, 380.0)], 3212),
    ("PH-2207", "09-Oct-2026", [("Inj Ceftriaxone 1 g", 4, 98.0), ("Inj Metronidazole 100 ml", 6, 68.0), ("DNS 500 ml", 10, 95.0), ("Inj Ondansetron 4 mg", 4, 22.0), ("Probiotic sachet", 10, 58.0), ("Inj Pantoprazole 40 mg", 4, 64.0), ("Syringes/consumables", 1, 1478.0)], 4816),
    ("PH-2215", "10-Oct-2026", [("Tab Ofloxacin 200 mg", 6, 18.5), ("Cap Racecadotril 100 mg", 6, 33.0), ("ORS sachet", 20, 21.0), ("Tab Pantoprazole 40 mg", 10, 12.5), ("RL 500 ml", 6, 92.0), ("Inj Ondansetron 4 mg", 4, 22.0)], 2940),
]


def pharmacy_bills():
    c = canvas.Canvas(str(PACKET / "pharmacy_bills.pdf"), pagesize=A4)
    for no, date, items, total in PHARM:
        header(c, "PHARMACY CASH MEMO")
        y = H - 58 * mm
        y = lines(c, y, [f"Bill No: {no}     Date: {date}     DL No: DL-NW-20B-0000 (sample)     GSTIN: 07ABCDE0000Z1Z0"])
        rows = [[n, q, f"{r:.2f}", f"{q * r:.2f}"] for n, q, r in items]
        rest = total - sum(q * r for _, q, r in items)
        if rest > 0:
            rows.append(["IV infusion sets, gloves, dressing (consumables)", 1, f"{rest:.2f}", f"{rest:.2f}"])
        y = table(c, y - 2 * mm, ["Item", "Qty", "Rate", "Amount"], [85 * mm, 20 * mm, 30 * mm, 35 * mm], rows)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(120 * mm, y - 3 * mm, f"Net amount: Rs {total:,}.00")
        c.setFont("Helvetica", 8.5)
        c.drawString(18 * mm, y - 14 * mm, "Dispensed against prescription of the treating consultant. Pharmacist: R. Kaur (Reg. 0000)")
        footer(c)
        c.showPage()
    c.save()


def rx_page(c, date, bill, meds, title="PRESCRIPTION / MEDICATION ORDER"):
    header(c, title)
    y = H - 58 * mm
    y = lines(c, y, [f"Date: {date}     Ward: General, Bed 212     Ref. pharmacy bill: {bill}", "", "Rx"], size=10)
    for m in meds:
        y = lines(c, y, [f"   {m}"], size=10)
    signature(c, y - 10 * mm)
    footer(c)
    c.showPage()


def prescriptions():
    c = canvas.Canvas(str(PACKET / "prescriptions.pdf"), pagesize=A4)
    rx_page(c, "08-Oct-2026", "PH-2201", ["Inj Ceftriaxone 1 g IV BD", "Inj Ondansetron 4 mg IV TDS", "Inj Pantoprazole 40 mg IV OD", "RL 500 ml IV @ 100 ml/hr", "IV cannula 20G x 2"])
    rx_page(c, "10-Oct-2026", "PH-2215", ["Tab Ofloxacin 200 mg BD", "Cap Racecadotril 100 mg TDS", "ORS sachets as needed", "Tab Pantoprazole 40 mg OD", "RL 500 ml IV x 6", "Inj Ondansetron 4 mg SOS"])
    c.save()


def lab_reports():
    c = canvas.Canvas(str(PACKET / "lab_reports.pdf"), pagesize=A4)
    header(c, "LABORATORY REPORT")
    y = H - 58 * mm
    y = lines(c, y, ["Sample collected: 08-Oct-2026 12:10     Reported: 08-Oct-2026 18:40"])
    y = table(c, y - 2 * mm, ["Test", "Result", "Unit", "Reference"], [70 * mm, 30 * mm, 30 * mm, 40 * mm], [
        ["Haemoglobin", "15.8", "g/dL", "13.0 - 17.0"],
        ["Total leucocyte count", "13,400", "/cumm", "4,000 - 11,000"],
        ["Serum sodium", "131", "mmol/L", "135 - 145"],
        ["Serum potassium", "3.2", "mmol/L", "3.5 - 5.1"],
        ["Serum creatinine", "1.4", "mg/dL", "0.7 - 1.3"],
        ["Stool routine: pus cells", "15-20", "/hpf", "0 - 5"],
    ])
    lines(c, y - 4 * mm, ["Impression: Findings consistent with acute infective gastroenteritis with dehydration."])
    signature(c, y - 20 * mm, "Dr. P. Bansal, MD (Pathology)")
    footer(c)
    c.showPage()
    c.save()


def indoor_case_papers():
    c = canvas.Canvas(str(LATER / "indoor_case_papers.pdf"), pagesize=A4)
    header(c, "INDOOR CASE PAPERS - DOCTOR'S PROGRESS NOTES")
    y = H - 58 * mm
    notes = [
        ("08-Oct 11:40", "Admitted. C/o loose stools 8-10/day x 2 days, vomiting. BP 96/60, PR 108. Dry tongue. Plan: IV RL, Inj Ceftriaxone, antiemetic. Send CBC, KFT, electrolytes, stool R/M."),
        ("08-Oct 20:00", "Stools 4 episodes since admission. BP 104/66. Labs: TLC 13,400, Na 131, K 3.2. Add KCl in fluids."),
        ("09-Oct 09:30", "Stools 3 episodes overnight, no vomiting. Started Inj Metronidazole. Continue IV fluids (DNS), probiotic."),
        ("10-Oct 10:00", "Afebrile, tolerating orally. Stools 1-2, semi-formed. Shift to oral antibiotics (Ofloxacin)."),
        ("11-Oct 10:30", "Clinically well. Plan discharge with oral medicines. Review in OPD after 1 week."),
    ]
    for t, n in notes:
        c.setFont("Helvetica-Bold", 9)
        c.drawString(18 * mm, y, t)
        c.setFont("Helvetica", 9)
        words, line, yy = n.split(), "", y
        for w in words:
            if c.stringWidth(line + " " + w, "Helvetica", 9) > 135 * mm:
                c.drawString(45 * mm, yy, line)
                yy -= 4.6 * mm
                line = w
            else:
                line = (line + " " + w).strip()
        c.drawString(45 * mm, yy, line)
        y = yy - 7 * mm
    signature(c, y - 4 * mm)
    footer(c)
    c.showPage()

    header(c, "INDOOR CASE PAPERS - NURSING & TREATMENT CHART")
    y = H - 58 * mm
    rows = [
        ["08-Oct 12:00", "RL 500 ml IV", "Inj Ceftriaxone 1 g IV", "BP 96/60  T 99.4F", "S. Thomas"],
        ["08-Oct 20:00", "RL 500 ml IV + KCl", "Inj Ondansetron 4 mg IV", "BP 104/66", "M. Rawat"],
        ["09-Oct 08:00", "DNS 500 ml IV", "Inj Metronidazole 100 ml", "BP 110/70", "S. Thomas"],
        ["09-Oct 20:00", "DNS 500 ml IV", "Inj Ceftriaxone 1 g IV", "BP 112/72", "M. Rawat"],
        ["10-Oct 09:00", "Oral fluids", "Tab Ofloxacin 200 mg", "BP 118/76  T 98.4F", "S. Thomas"],
        ["11-Oct 09:00", "Oral fluids", "Tab Pantoprazole 40 mg", "BP 120/78", "S. Thomas"],
    ]
    table(c, y, ["Date/time", "Fluids", "Medicine given", "Vitals", "Nurse"], [28 * mm, 34 * mm, 44 * mm, 36 * mm, 28 * mm], rows, size=8.3)
    c.setFont("Helvetica-Oblique", 9)
    c.drawString(18 * mm, 60 * mm, "Certified true copy issued by Medical Records Department on 24-Oct-2026.  MRD Ref: MRD/26/3381")
    footer(c)
    c.showPage()
    c.save()


def duplicate_rx():
    c = canvas.Canvas(str(LATER / "prescription_PH-2207.pdf"), pagesize=A4)
    rx_page(c, "09-Oct-2026", "PH-2207", ["Inj Ceftriaxone 1 g IV BD", "Inj Metronidazole 100 ml IV TDS", "DNS 500 ml IV x 10", "Inj Ondansetron 4 mg IV SOS", "Probiotic sachet BD", "Inj Pantoprazole 40 mg IV OD"], title="PRESCRIPTION (DUPLICATE COPY)")
    c.save()


def font(size, bold=False):
    for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def opd_slip():
    img = Image.new("RGB", (1240, 1600), "#fbfaf4")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 1240, 170], fill="#0d4d6b")
    d.text((60, 40), HOSP, fill="white", font=font(46, True))
    d.text((60, 110), "OUT-PATIENT DEPARTMENT", fill="white", font=font(26))
    y = 220
    for t in [
        "OPD No: OPD-26-55120        Date: 07-Oct-2026   18:15",
        "Name: Rakesh Verma          Age/Sex: 61/M",
        f"Consultant: {DOC}",
        "",
        "C/o: Loose stools 6-7 times since morning, vomiting x 3,",
        "     weakness, giddiness on standing.",
        "O/E: BP 100/64, PR 104/min, tongue dry, abdomen soft.",
        "",
        "Imp: Acute gastroenteritis with dehydration.",
        "",
        "Advice: ADMISSION ADVISED for IV fluids and monitoring.",
        "        Patient attendant wishes to admit tomorrow morning.",
        "        ORS frequently tonight. Tab Ondansetron 4 mg SOS.",
    ]:
        d.text((70, y), t, fill="#1d2433", font=font(30))
        y += 56
    d.text((820, y + 60), "Sd/-", fill="#1f2c66", font=font(36))
    d.text((760, y + 110), "Dr. Anil Mehra", fill="#1d2433", font=font(28))
    wm = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(wm).text((250, 700), "SAMPLE", fill=(200, 40, 40, 40), font=font(220, True))
    img = Image.alpha_composite(img.convert("RGBA"), wm.rotate(30)).convert("RGB")
    d = ImageDraw.Draw(img)
    d.text((70, 1540), "Fictional sample document for the Raahat hackathon demo.", fill="#777", font=font(22))
    img.save(PACKET / "opd_consultation_07oct.jpg", quality=82)


def cheque():
    img = Image.new("RGB", (1500, 680), "#e9f1f6")
    d = ImageDraw.Draw(img)
    d.rectangle([10, 10, 1490, 670], outline="#5f7f99", width=4)
    d.text((40, 30), "DEMO CO-OPERATIVE BANK LTD.", fill="#1c3d5a", font=font(40, True))
    d.text((40, 82), "Pitampura Branch, Delhi   IFSC: DEMO0000123 (sample)", fill="#1c3d5a", font=font(24))
    d.text((1180, 40), "Date ____________", fill="#1c3d5a", font=font(24))
    d.text((40, 170), "Pay ____________________________________________________", fill="#1c3d5a", font=font(28))
    d.text((40, 250), "Rupees __________________________________________ Rs ________", fill="#1c3d5a", font=font(28))
    d.text((40, 360), "A/c No. XXXXXXXX4417", fill="#1c3d5a", font=font(28))
    d.text((1000, 470), "SUNITA VERMA", fill="#1c3d5a", font=font(34, True))
    d.text((1000, 515), "Please sign above", fill="#1c3d5a", font=font(20))
    d.text((60, 600), "000000  110000000  000000  10", fill="#1c3d5a", font=font(30))
    d.line([(120, 520), (1300, 140)], fill="#a01818", width=6)
    d.line([(160, 560), (1340, 180)], fill="#a01818", width=6)
    d.text((520, 320), "CANCELLED", fill="#a01818", font=font(72, True))
    d.text((1150, 620), "SAMPLE – not a real cheque", fill="#a01818", font=font(22))
    img.save(PACKET / "cancelled_cheque.png", optimize=True)


if __name__ == "__main__":
    discharge_summary()
    final_bill()
    pharmacy_bills()
    prescriptions()
    lab_reports()
    indoor_case_papers()
    duplicate_rx()
    opd_slip()
    cheque()
    for p in sorted(ROOT.rglob("*.*")):
        print(p.relative_to(ROOT), p.stat().st_size // 1024, "KB")
