"""Render the AERIS Markdown documentation as standalone PDFs.

The script uses ReportLab and the system's Segoe UI and Consolas fonts so the
generated files work offline and preserve the project's visual hierarchy.
"""

from __future__ import annotations

import html
import re
from pathlib import Path

import markdown
from bs4 import BeautifulSoup, NavigableString, Tag
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    KeepTogether,
    ListFlowable,
    ListItem,
    PageBreak,
    Paragraph,
    Preformatted,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
DOCS.mkdir(exist_ok=True)

FONT_DIR = Path(r"C:\Windows\Fonts")
pdfmetrics.registerFont(TTFont("AerisSans", str(FONT_DIR / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("AerisSansBold", str(FONT_DIR / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("AerisMono", str(FONT_DIR / "consola.ttf")))

CYAN = colors.HexColor("#137f79")
INK = colors.HexColor("#152326")
MUTED = colors.HexColor("#5c7074")
PALE = colors.HexColor("#edf7f4")
LINE = colors.HexColor("#c8d9d6")


def styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("AerisTitle", parent=base["Title"], fontName="AerisSansBold", fontSize=24, leading=29, textColor=INK, alignment=TA_LEFT, spaceAfter=12),
        "h1": ParagraphStyle("AerisH1", parent=base["Heading1"], fontName="AerisSansBold", fontSize=18, leading=22, textColor=CYAN, spaceBefore=16, spaceAfter=8),
        "h2": ParagraphStyle("AerisH2", parent=base["Heading2"], fontName="AerisSansBold", fontSize=13, leading=17, textColor=INK, spaceBefore=12, spaceAfter=6),
        "h3": ParagraphStyle("AerisH3", parent=base["Heading3"], fontName="AerisSansBold", fontSize=10.5, leading=14, textColor=CYAN, spaceBefore=9, spaceAfter=4),
        "body": ParagraphStyle("AerisBody", parent=base["BodyText"], fontName="AerisSans", fontSize=9.2, leading=13.4, textColor=INK, spaceAfter=6),
        "small": ParagraphStyle("AerisSmall", parent=base["BodyText"], fontName="AerisSans", fontSize=8, leading=10.5, textColor=MUTED, spaceAfter=4),
        "bullet": ParagraphStyle("AerisBullet", parent=base["BodyText"], fontName="AerisSans", fontSize=9.1, leading=13, leftIndent=8, firstLineIndent=0, textColor=INK, spaceAfter=3),
        "code": ParagraphStyle("AerisCode", parent=base["Code"], fontName="AerisMono", fontSize=7.4, leading=9.2, textColor=INK, backColor=PALE, borderColor=LINE, borderWidth=.5, borderPadding=6, spaceBefore=4, spaceAfter=7),
        "table": ParagraphStyle("AerisTable", parent=base["BodyText"], fontName="AerisSans", fontSize=7.4, leading=9.5, textColor=INK),
        "table_head": ParagraphStyle("AerisTableHead", parent=base["BodyText"], fontName="AerisSansBold", fontSize=7.5, leading=9.5, textColor=colors.white),
    }


def inline_markup(node) -> str:
    if isinstance(node, NavigableString):
        return html.escape(str(node))
    if not isinstance(node, Tag):
        return ""
    content = "".join(inline_markup(child) for child in node.children)
    if node.name in {"strong", "b"}:
        return f"<b>{content}</b>"
    if node.name in {"em", "i"}:
        return f"<i>{content}</i>"
    if node.name == "code":
        return f'<font name="AerisMono">{content}</font>'
    if node.name == "a":
        return f'<link href="{html.escape(node.get("href", ""))}">{content}</link>'
    if node.name == "br":
        return "<br/>"
    return content


def plain_text(node) -> str:
    return re.sub(r"\s+", " ", node.get_text(" ", strip=True))


def make_table(element: Tag, style_map):
    rows = []
    for row_index, row in enumerate(element.find_all("tr")):
        cells = []
        for cell in row.find_all(["th", "td"], recursive=False):
            style = style_map["table_head"] if row_index == 0 else style_map["table"]
            cells.append(Paragraph(inline_markup(cell), style))
        if cells:
            rows.append(cells)
    if not rows:
        return Spacer(1, 1)
    column_count = max(len(row) for row in rows)
    for row in rows:
        row.extend([Paragraph("", style_map["table"])] * (column_count - len(row)))
    widths = [175 * mm / column_count] * column_count
    table = Table(rows, colWidths=widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), CYAN),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), .35, LINE),
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f7fbfa")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return KeepTogether([table, Spacer(1, 8)])


def list_flowable(element: Tag, style_map):
    items = []
    for item in element.find_all("li", recursive=False):
        content = inline_markup(item)
        items.append(ListItem(Paragraph(content, style_map["bullet"]), leftIndent=8))
    return ListFlowable(items, bulletType="1" if element.name == "ol" else "bullet", start="1", leftIndent=17, bulletFontName="AerisSansBold", bulletFontSize=8)


def markdown_story(markdown_text: str, style_map, include_title=True):
    rendered = markdown.markdown(markdown_text, extensions=["tables", "fenced_code"])
    soup = BeautifulSoup(rendered, "html.parser")
    story = []
    first_heading = soup.find(["h1", "h2"])
    if include_title and first_heading:
        story.extend([Paragraph(plain_text(first_heading), style_map["title"]), Paragraph("AERIS Rescue AR · project documentation", style_map["small"]), Spacer(1, 7)])
        first_heading.decompose()

    for element in soup.contents:
        if not isinstance(element, Tag):
            continue
        if element.name == "h1":
            story.append(Paragraph(inline_markup(element), style_map["h1"]))
        elif element.name == "h2":
            story.append(Paragraph(inline_markup(element), style_map["h2"]))
        elif element.name == "h3":
            story.append(Paragraph(inline_markup(element), style_map["h3"]))
        elif element.name == "p":
            story.append(Paragraph(inline_markup(element), style_map["body"]))
        elif element.name == "pre":
            code_text = element.get_text("\n", strip=False).strip("\n")
            story.append(Preformatted(code_text, style_map["code"], maxLineLength=110))
        elif element.name == "table":
            story.append(make_table(element, style_map))
        elif element.name in {"ul", "ol"}:
            story.append(list_flowable(element, style_map))
            story.append(Spacer(1, 5))
        elif element.name == "hr":
            story.append(Spacer(1, 8))
    return story


def footer(canvas, document):
    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(.5)
    canvas.line(18 * mm, 14 * mm, 192 * mm, 14 * mm)
    canvas.setFont("AerisSans", 7)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 9 * mm, "AERIS Rescue AR")
    canvas.drawRightString(192 * mm, 9 * mm, f"Page {document.page}")
    canvas.restoreState()


def build_pdf(output: Path, sources: list[Path], combined=False):
    style_map = styles()
    document = SimpleDocTemplate(str(output), pagesize=A4, rightMargin=18 * mm, leftMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm, title=output.stem)
    story = []
    for index, source in enumerate(sources):
        if index and combined:
            story.append(PageBreak())
        story.extend(markdown_story(source.read_text(encoding="utf-8"), style_map, include_title=True))
    document.build(story, onFirstPage=footer, onLaterPages=footer)


DOCUMENTS = {
    "AERIS_PHONE_AND_DRONE_SETUP.pdf": [ROOT / "PHONE_AND_DRONE_SETUP.md"],
    "AERIS_HARDWARE_GUIDE.pdf": [ROOT / "drone" / "HARDWARE_GUIDE.md"],
    "AERIS_SECURITY_AND_LATENCY.pdf": [ROOT / "SECURITY_AND_LATENCY.md"],
    "AERIS_SYSTEM_DOCUMENTATION.pdf": [ROOT / "README.md", ROOT / "PHONE_AND_DRONE_SETUP.md", ROOT / "drone" / "HARDWARE_GUIDE.md", ROOT / "SECURITY_AND_LATENCY.md"],
}


def main():
    for filename, sources in DOCUMENTS.items():
        build_pdf(DOCS / filename, sources, combined=len(sources) > 1)
        print(f"Created {DOCS / filename}")


if __name__ == "__main__":
    main()
