"""One-page chain-of-custody report (PDF) for a single evidence item.

Read-only: it re-hashes the file to show its current state, but writes nothing to the log.
"""
import io
import os
from datetime import datetime, timezone
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (HRFlowable, KeepTogether, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

import tracker as t

GREEN = colors.HexColor("#19580C")
RED = colors.HexColor("#B4231A")
AMBER = colors.HexColor("#7A5200")
INK = colors.HexColor("#13201A")
MUTED = colors.HexColor("#4B5A52")
RULE = colors.HexColor("#CFD8D0")


def _styles():
    base = getSampleStyleSheet()["Normal"]
    mk = lambda name, **kw: ParagraphStyle(name, parent=base, **{"textColor": INK, **kw})
    return {
        "title": mk("title", fontName="Helvetica-Bold", fontSize=18, leading=22),
        "sub": mk("sub", fontSize=9.5, leading=13, textColor=MUTED),
        "h": mk("h", fontName="Helvetica-Bold", fontSize=11.5, leading=15, spaceBefore=10, spaceAfter=4),
        "body": mk("body", fontSize=9.5, leading=13),
        "mono": mk("mono", fontName="Courier", fontSize=8.6, leading=11.5),
        "cell": mk("cell", fontSize=8.4, leading=10.5),
        "cellb": mk("cellb", fontName="Helvetica-Bold", fontSize=8.4, leading=10.5),
        "small": mk("small", fontSize=8, leading=10.5, textColor=MUTED),
    }


def _event_text(e):
    if e["event_type"] == "acquired":
        return "Acquired", f"Collected by {e['to_name']}", "-"
    if e["event_type"] == "transfer":
        return "Transfer", f"{e['from_name']} to {e['to_name']}", "-"
    return "Verify", f"Checked by {e['actor_name']}", (e["result"] or "").upper()


def build_report(conn, evidence_id):
    """Return (pdf_bytes, filename). Raises LookupError if the item does not exist."""
    ev = conn.execute("SELECT e.*, c.case_number FROM evidence e JOIN cases c ON c.id = e.case_id "
                      "WHERE e.id = ?", (evidence_id,)).fetchone()
    if ev is None:
        raise LookupError(evidence_id)

    S = _styles()
    events = t.events_for(conn, evidence_id)
    flags = t.flags_for(conn, evidence_id)
    chain_ok, chain_bad_id = t.check_log_chain(conn, evidence_id)

    # Fresh hash of the file as it is right now (not written to the log)
    path = t.abs_path(ev["file_path"])
    if os.path.exists(path):
        current = t.sha256_file(path)
        match = current == ev["sha256_original"]
    else:
        current, match = None, False

    holder_id = t.current_holder(conn, evidence_id)
    holder = conn.execute("SELECT name FROM handlers WHERE id = ?", (holder_id,)).fetchone()
    holder_name = holder["name"] if holder else "Unknown"

    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    story = []

    story.append(Paragraph("Chain of Custody Report", S["title"]))
    story.append(Paragraph(f"Generated {generated} by Evidence Integrity Tracker", S["sub"]))
    story.append(HRFlowable(width="100%", thickness=1.2, color=GREEN, spaceBefore=6, spaceAfter=6))

    # ---- item details
    info = [
        ["Case", escape(ev["case_number"]), "Item", escape(ev["label"])],
        ["File size", f"{ev['size_bytes']:,} bytes", "Current holder", escape(holder_name)],
        ["Logged", escape(ev["logged_at"]), "Evidence ID", str(ev["id"])],
    ]
    tbl = Table([[Paragraph(f"<b>{a}</b>", S["cell"]), Paragraph(b, S["cell"]),
                  Paragraph(f"<b>{c}</b>", S["cell"]), Paragraph(d, S["cell"])] for a, b, c, d in info],
                colWidths=[0.9 * inch, 2.4 * inch, 1.1 * inch, 2.6 * inch])
    tbl.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                             ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
                             ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    story.append(tbl)

    # ---- integrity result
    story.append(Paragraph("Integrity result", S["h"]))
    if current is None:
        verdict, color = "FILE MISSING: the evidence file could not be found on disk.", RED
    elif match:
        verdict, color = "No change detected: the file matches the fingerprint taken at collection.", GREEN
    else:
        verdict, color = "HASH MISMATCH: the file has changed since it was logged.", RED
    story.append(Paragraph(f'<font color="{color.hexval().replace("0x", "#")}"><b>{verdict}</b></font>', S["body"]))
    story.append(Spacer(1, 4))
    story.append(Paragraph("<b>Original SHA-256</b> (logged at collection)", S["small"]))
    story.append(Paragraph(ev["sha256_original"], S["mono"]))
    story.append(Spacer(1, 2))
    story.append(Paragraph("<b>SHA-256 of the file when this report was generated</b>", S["small"]))
    story.append(Paragraph(current or "not available", S["mono"]))

    # ---- flags
    story.append(Paragraph("Flags raised", S["h"]))
    if flags:
        rows = []
        for code, sev, msg in flags:
            c = RED if sev == "bad" else AMBER
            rows.append([Paragraph(f'<font color="{c.hexval().replace("0x", "#")}"><b>{code}</b></font>', S["cell"]),
                         Paragraph(escape(msg), S["cell"])])
        ft = Table(rows, colWidths=[1.5 * inch, 5.5 * inch])
        ft.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
                                ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
        story.append(ft)
    else:
        story.append(Paragraph("None. No integrity or custody problems were found.", S["body"]))

    # ---- log integrity
    story.append(Paragraph("Custody log integrity", S["h"]))
    if chain_ok:
        story.append(Paragraph("The hash chain over this item's custody log is intact. No record has been altered.", S["body"]))
    else:
        story.append(Paragraph(f'<font color="#B4231A"><b>Record #{chain_bad_id} does not match its hash. '
                               f"The log may have been altered.</b></font>", S["body"]))

    # ---- custody table
    story.append(Paragraph("Custody history", S["h"]))
    head = [Paragraph(f"<b>{h}</b>", S["cell"]) for h in ("Log #", "Date and time (UTC)", "Event", "Who", "Result", "Note")]
    rows = [head]
    for e in events:
        kind, who, res = _event_text(e)
        res_color = RED if res == "FAIL" else INK
        rows.append([Paragraph(str(e["id"]), S["cell"]), Paragraph(escape(e["occurred_at"]), S["cell"]),
                     Paragraph(kind, S["cell"]), Paragraph(escape(who), S["cell"]),
                     Paragraph(f'<font color="{res_color.hexval().replace("0x", "#")}"><b>{res}</b></font>', S["cell"]),
                     Paragraph(escape(e["detail"] or ""), S["cell"])])
    ct = Table(rows, colWidths=[0.45 * inch, 1.55 * inch, 0.65 * inch, 1.6 * inch, 0.5 * inch, 2.25 * inch], repeatRows=1)
    ct.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#DCEBD6")),
                            ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    story.append(ct)

    # ---- signatures (kept together)
    sig = Table([[Paragraph("Examiner", S["small"]), Paragraph("Date", S["small"]),
                  Paragraph("Supervisor", S["small"]), Paragraph("Date", S["small"])]],
                colWidths=[2.3 * inch, 1.2 * inch, 2.3 * inch, 1.2 * inch])
    sig.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, -1), 0.6, INK), ("TOPPADDING", (0, 0), (-1, -1), 2)]))
    story.append(KeepTogether([Spacer(1, 26), sig, Spacer(1, 10),
        Paragraph("This report supports chain of custody. It does not by itself prove the evidence was "
                  "authentic when collected, and the tool has not been validated for legal use. "
                  "Method: SHA-256 hashing (NIST SP 800-86, ISO/IEC 27037) with an append-only custody log "
                  "linked by a hash chain.", S["small"])]))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=0.7 * inch, rightMargin=0.7 * inch,
                            topMargin=0.6 * inch, bottomMargin=0.6 * inch,
                            title=f"Chain of custody: {ev['label']}", author="Evidence Integrity Tracker")

    def footer(canvas, d):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(0.7 * inch, 0.35 * inch, f"Case {ev['case_number']}  |  Item {ev['id']}: {ev['label']}")
        canvas.drawRightString(letter[0] - 0.7 * inch, 0.35 * inch, f"Page {d.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    safe = "".join(ch if ch.isalnum() else "_" for ch in ev["label"]).strip("_")
    return buf.getvalue(), f"custody_report_{ev['case_number']}_{safe}.pdf"
