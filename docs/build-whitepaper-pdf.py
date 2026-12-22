"""Build the public Ajolopeso whitepapers from their Markdown sources.

Requires reportlab. Run from the repository root with Python 3.
"""
from pathlib import Path
from urllib.parse import urljoin
from xml.sax.saxutils import escape, quoteattr
import re

import reportlab
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

ROOT = Path(__file__).resolve().parents[1]
FONTS = Path(reportlab.__file__).resolve().parent / "fonts"
pdfmetrics.registerFont(TTFont("Vera", str(FONTS / "Vera.ttf")))
pdfmetrics.registerFont(TTFont("VeraBold", str(FONTS / "VeraBd.ttf")))
pdfmetrics.registerFontFamily("Vera", normal="Vera", bold="VeraBold")

INK = colors.HexColor("#103438")
MUTED = colors.HexColor("#526663")
ACCENT = colors.HexColor("#087B70")
LINE = colors.HexColor("#D7E3DF")
BASE = "https://github.com/Rocket-Harbor-420/Ajolopeso/blob/main/docs/"

def inline(text, source):
    """Render the links and emphasis used in the source whitepaper."""
    result = []
    pos = 0
    for match in re.finditer(r"\[([^\]]+)\]\(([^)]+)\)", text):
        result.append(escape(text[pos:match.start()]))
        label, target = match.groups()
        if target in ("whitepaper-es.md", "whitepaper-en.md"):
            target = target.replace(".md", ".pdf")
        elif not target.startswith(("https://", "http://")):
            target = urljoin(BASE + source, target)
        result.append(f'<a href={quoteattr(target)} color="#087B70"><u>{escape(label)}</u></a>')
        pos = match.end()
    result.append(escape(text[pos:]))
    return "".join(result)

def build(language):
    source = f"whitepaper-{language}.md"
    lines = (ROOT / "docs" / source).read_text(encoding="utf-8").splitlines()
    title = lines[0].removeprefix("# ").strip()
    output = ROOT / "docs" / f"whitepaper-{language}.pdf"
    styles = {
        "title": ParagraphStyle("title", fontName="VeraBold", fontSize=23, leading=29,
                                textColor=INK, spaceAfter=13, keepWithNext=True),
        "heading": ParagraphStyle("heading", fontName="VeraBold", fontSize=14, leading=19,
                                  textColor=ACCENT, spaceBefore=15, spaceAfter=7, keepWithNext=True),
        "body": ParagraphStyle("body", fontName="Vera", fontSize=10, leading=15.5,
                               textColor=INK, spaceAfter=9, alignment=TA_LEFT, splitLongWords=True),
    }
    doc = SimpleDocTemplate(str(output), pagesize=A4, rightMargin=48, leftMargin=48,
                            topMargin=60, bottomMargin=52, title=title,
                            author="Ajolopeso | José Roberto de la Vega Arvizu")
    story = []
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.startswith("# "):
            story.append(Paragraph(inline(line[2:], source), styles["title"]))
        elif line.startswith("## "):
            story.append(Paragraph(inline(line[3:], source), styles["heading"]))
        else:
            story.append(Paragraph(inline(line, source), styles["body"]))

    def frame(canvas, document):
        width, height = A4
        canvas.saveState()
        canvas.setFillColor(INK)
        canvas.setFont("VeraBold", 10)
        canvas.drawString(48, height - 34, "AJOLOPESO")
        canvas.setFillColor(MUTED)
        canvas.setFont("Vera", 8)
        canvas.drawRightString(width - 48, height - 34, "AJOP  /  WHITEPAPER")
        canvas.setStrokeColor(LINE)
        canvas.line(48, height - 43, width - 48, height - 43)
        canvas.line(48, 39, width - 48, 39)
        canvas.drawString(48, 25, "Ajolopeso  |  22 Dec 2026  |  ES" if language == "es"
                          else "Ajolopeso  |  22 Dec 2026  |  EN")
        canvas.drawRightString(width - 48, 25, str(document.page))
        canvas.restoreState()

    doc.build(story, onFirstPage=frame, onLaterPages=frame)

if __name__ == "__main__":
    for language in ("es", "en"):
        build(language)
