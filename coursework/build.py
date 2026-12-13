import json, re, sys
from pathlib import Path
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

import gen

HERE = Path(__file__).parent
FIG = HERE / "fig"
TNR = "Times New Roman"
TEXT_W = 18.0

toc_pages = json.loads((HERE / "toc_pages.json").read_text()) if (HERE / "toc_pages.json").exists() else {}


def set_font(run, size=14, bold=None, italic=None, font=TNR):
    run.font.name = font
    run.font.size = Pt(size)
    rpr = run._element.get_or_add_rPr()
    rf = rpr.find(qn("w:rFonts"))
    if rf is None:
        rf = OxmlElement("w:rFonts"); rpr.insert(0, rf)
    for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rf.set(qn(a), font)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def pfmt(p, align=WD_ALIGN_PARAGRAPH.JUSTIFY, indent=1.25, spacing=1.5, before=0, after=0, keep_next=False, page_break=False):
    f = p.paragraph_format
    f.alignment = align
    f.first_line_indent = Cm(indent) if indent else Cm(0)
    f.line_spacing = spacing
    f.space_before = Pt(before)
    f.space_after = Pt(after)
    f.keep_with_next = keep_next
    f.page_break_before = page_break
    f.widow_control = True


INLINE = re.compile(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)")


def add_inline(p, text, size=14, font=TNR):
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**"):
            set_font(p.add_run(part[2:-2]), size, bold=True, font=font)
        elif part.startswith("`"):
            set_font(p.add_run(part[1:-1]), size - 1, font="Courier New")
        elif part.startswith("*") and len(part) > 2:
            set_font(p.add_run(part[1:-1]), size, italic=True, font=font)
        else:
            set_font(p.add_run(part), size, font=font)


def add_url(p, url, size=14):
    from urllib.parse import quote
    target = quote(url, safe=":/?#[]@!$&'()*+,;=%-._~")
    rid = p.part.relate_to(target, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True)
    h = OxmlElement("w:hyperlink"); h.set(qn("r:id"), rid)
    shown = url.replace("/", "/\u200b").replace("%", "\u200b%").replace("_", "\u200b_")
    shown = shown.replace("//\u200b", "//").replace("/\u200b/", "//").rstrip("\u200b")
    r = OxmlElement("w:r")
    rpr = OxmlElement("w:rPr")
    f = OxmlElement("w:rFonts")
    for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        f.set(qn(a), TNR)
    rpr.append(f)
    sz = OxmlElement("w:sz"); sz.set(qn("w:val"), str(size * 2)); rpr.append(sz)
    r.append(rpr)
    t = OxmlElement("w:t"); t.set(qn("xml:space"), "preserve"); t.text = shown
    r.append(t)
    h.append(r)
    p._p.append(h)


def para(doc, text, **kw):
    p = doc.add_paragraph()
    pfmt(p, **kw)
    add_inline(p, text)
    return p


def field(p, instr, size=14):
    r = p.add_run(); set_font(r, size)
    b = OxmlElement("w:fldChar"); b.set(qn("w:fldCharType"), "begin"); r._element.append(b)
    r2 = p.add_run(); set_font(r2, size)
    t = OxmlElement("w:instrText"); t.set(qn("xml:space"), "preserve"); t.text = instr; r2._element.append(t)
    r3 = p.add_run(); set_font(r3, size)
    e = OxmlElement("w:fldChar"); e.set(qn("w:fldCharType"), "end"); r3._element.append(e)


def cell_text(cell, text, bold=False, align=WD_ALIGN_PARAGRAPH.LEFT, size=12):
    cell.text = ""
    p = cell.paragraphs[0]
    pfmt(p, align=align, indent=0, spacing=1.0)
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**"):
            set_font(p.add_run(part[2:-2]), size, bold=True)
        else:
            set_font(p.add_run(part.strip("`") if part.startswith("`") else part), size, bold=bold)


def set_cell_margins(table, top=40, bottom=40, left=80, right=80):
    tblPr = table._tbl.tblPr
    m = OxmlElement("w:tblCellMar")
    for k, v in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        e = OxmlElement(f"w:{k}"); e.set(qn("w:w"), str(v)); e.set(qn("w:type"), "dxa"); m.append(e)
    tblPr.append(m)


def repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    e = OxmlElement("w:tblHeader"); e.set(qn("w:val"), "true"); trPr.append(e)


NUMERIC = re.compile(r"^[\s\d,.%+−\-–\[\];×≈<>±*/кмлнтисгр.]*$")


def add_table(doc, rows, widths=None):
    ncol = len(rows[0])
    t = doc.add_table(rows=len(rows), cols=ncol)
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_cell_margins(t)
    if widths is None:
        lens = [max(len(r[i]) for r in rows) for i in range(ncol)]
        lens = [min(max(l, 6), 60) for l in lens]
        s = sum(lens)
        widths = [TEXT_W * l / s for l in lens]
    t.autofit = False
    tot = sum(widths)
    widths = [w * TEXT_W / tot for w in widths] if tot > TEXT_W else widths
    tblPr = t._tbl.tblPr
    tw = OxmlElement("w:tblW"); tw.set(qn("w:w"), str(int(sum(widths) * 567))); tw.set(qn("w:type"), "dxa")
    for e in tblPr.findall(qn("w:tblW")): tblPr.remove(e)
    tblPr.append(tw)

    grid = t._tbl.tblGrid
    for j, gc in enumerate(grid.findall(qn("w:gridCol"))):
        gc.set(qn("w:w"), str(int(widths[j] * 567)))
    for i, r in enumerate(rows):
        for j, txt in enumerate(r):
            c = t.cell(i, j)
            c.width = Cm(widths[j])
            num = i > 0 and j > 0 and bool(NUMERIC.match(txt.replace("**", ""))) and any(ch.isdigit() for ch in txt)
            al = WD_ALIGN_PARAGRAPH.CENTER if i == 0 else (WD_ALIGN_PARAGRAPH.RIGHT if num else WD_ALIGN_PARAGRAPH.LEFT)
            cell_text(c, txt, bold=(i == 0), align=al)
    repeat_header(t.rows[0])
    for row in t.rows:
        trPr = row._tr.get_or_add_trPr()
        e = OxmlElement("w:cantSplit"); e.set(qn("w:val"), "true"); trPr.append(e)
    sp = doc.add_paragraph(); pfmt(sp, indent=0, spacing=1.0)
    return t


def caption(doc, text, kind):
    p = doc.add_paragraph()
    if kind == "fig":
        pfmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5, after=6)
    else:
        pfmt(p, align=WD_ALIGN_PARAGRAPH.LEFT, indent=0, spacing=1.5, before=6, keep_next=True)
    add_inline(p, text)


def heading(doc, text, level, page_break=False):
    p = doc.add_paragraph(style=f"Heading {level}")
    if level == 1 and text.startswith("Додаток"):
        letter, title = text.split(".", 1)
        pfmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5, keep_next=True, page_break=page_break)
        set_font(p.add_run(letter.strip()), 14, bold=True)
        q = doc.add_paragraph()
        pfmt(q, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5, after=21, keep_next=True)
        set_font(q.add_run(title.strip()), 14, bold=True)
    elif level == 1:
        pfmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5, after=21, keep_next=True, page_break=page_break)
        set_font(p.add_run(text.upper()), 14, bold=True)
    else:
        pfmt(p, align=WD_ALIGN_PARAGRAPH.LEFT, indent=1.25, spacing=1.5, before=21, after=21, keep_next=True)
        set_font(p.add_run(text), 14, bold=True)
    return p


def style_headings(doc):
    for lvl in (1, 2, 3):
        st = doc.styles[f"Heading {lvl}"]
        st.font.name = TNR; st.font.size = Pt(14); st.font.bold = True; st.font.color.rgb = RGBColor(0, 0, 0)
        st.font.italic = False
        rpr = st.element.get_or_add_rPr()
        rf = rpr.find(qn("w:rFonts"))
        if rf is None:
            rf = OxmlElement("w:rFonts"); rpr.insert(0, rf)
        for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
            rf.set(qn(a), TNR)
        for a in ("w:asciiTheme", "w:hAnsiTheme", "w:cstheme", "w:eastAsiaTheme"):
            if rf.get(qn(a)) is not None:
                del rf.attrib[qn(a)]
    n = doc.styles["Normal"]
    n.font.name = TNR; n.font.size = Pt(14)


# ---------------------------------------------------------------- source parsing

def parse(src):
    lines = src.splitlines()
    blocks, i = [], 0
    while i < len(lines):
        ln = lines[i]
        if not ln.strip():
            i += 1; continue
        if ln.startswith("```"):
            j = i + 1
            while not lines[j].startswith("```"):
                j += 1
            blocks.append(("code", "\n".join(lines[i + 1:j]))); i = j + 1; continue
        if ln.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-+:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            blocks.append(("table", rows)); continue
        m = re.match(r"^(#{1,3}) (.*)$", ln)
        if m:
            blocks.append((f"h{len(m.group(1))}", m.group(2))); i += 1; continue
        m = re.match(r"^\[\[(\w+)\s*(.*?)\]\]$", ln)
        if m:
            blocks.append(("dir", m.group(1), m.group(2))); i += 1; continue
        if re.match(r"^- ", ln):
            items = []
            while i < len(lines) and re.match(r"^- ", lines[i]):
                items.append(lines[i][2:]); i += 1
            blocks.append(("ul", items)); continue
        if re.match(r"^\d+\) ", ln):
            items = []
            while i < len(lines) and re.match(r"^\d+\) ", lines[i]):
                items.append(lines[i]); i += 1
            blocks.append(("ol", items)); continue
        buf = [ln]; i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r"^(#|\||- |\d+\) |\[\[|```)", lines[i]):
            buf.append(lines[i]); i += 1
        blocks.append(("p", " ".join(s.strip() for s in buf)))
    return blocks


def number_refs(blocks):
    chap = 0
    cnt = {"fig": 0, "tab": 0, "lst": 0, "f": 0}
    labels = {}
    for b in blocks:
        if b[0] == "h1":
            m = re.match(r"(\d+) ", b[1])
            if m:
                chap = int(m.group(1)); cnt = {k: 0 for k in cnt}
            elif b[1].startswith("Додаток"):
                chap = b[1].split()[1].rstrip("."); cnt = {k: 0 for k in cnt}
        if b[0] == "dir" and b[1] in ("FIG", "TAB", "LST", "EQ"):
            kind = {"FIG": "fig", "TAB": "tab", "LST": "lst", "EQ": "f"}[b[1]]
            lab = b[2].split("|")[0].strip()
            cnt[kind] += 1
            labels[f"{kind}:{lab}"] = f"{chap}.{cnt[kind]}"
    return labels


def resolve(text, labels):
    return re.sub(r"@((?:fig|tab|lst|f):[\w-]+)", lambda m: labels[m.group(1)], text)


# ---------------------------------------------------------------- front matter

def title_page(doc, meta):
    def c(text, size=14, bold=False, before=0, after=0, align=WD_ALIGN_PARAGRAPH.CENTER, spacing=1.15):
        p = doc.add_paragraph(); pfmt(p, align=align, indent=0, spacing=spacing, before=before, after=after)
        set_font(p.add_run(text), size, bold=bold); return p
    c("Міністерство освіти і науки України")
    c("Львівський національний університет імені Івана Франка")
    c("Факультет електроніки та комп’ютерних технологій")
    c("Кафедра системного проектування")
    c("Курсова робота", size=16, bold=True, before=150)
    c(f"«{meta['title']}»", bold=True, before=12, spacing=1.3)
    R = WD_ALIGN_PARAGRAPH.RIGHT
    c("Виконала:", before=90, align=R)
    c("студентка групи ФеІ – 23", align=R)
    c("спеціальності F3 Комп’ютерні науки", align=R)
    c("______________ Шеремета А.І.", align=R, before=6)
    c("Науковий керівник:", before=18, align=R)
    c("__________ асист. Каськун О.Д.", align=R, before=6)
    c("«____» ___________2026 р.", before=18, align=R)
    c("Львів 2026", before=110)


def toc(doc, entries):
    heading_plain(doc, "ЗМІСТ", page_break=True)
    for level, text in entries:
        p = doc.add_paragraph()
        pfmt(p, align=WD_ALIGN_PARAGRAPH.LEFT, indent=0, spacing=1.5)
        p.paragraph_format.left_indent = Cm(0 if level == 1 else 0.75)
        p.paragraph_format.tab_stops.add_tab_stop(Cm(TEXT_W), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
        add_inline(p, text)
        set_font(p.add_run("\t" + str(toc_pages.get(text, ""))), 14)


def heading_plain(doc, text, page_break=False):
    p = doc.add_paragraph()
    pfmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5, after=12, keep_next=True, page_break=page_break)
    set_font(p.add_run(text), 14, bold=True)


def header_page_numbers(section):
    section.header.is_linked_to_previous = False
    hp = section.header.paragraphs[0]
    pfmt(hp, align=WD_ALIGN_PARAGRAPH.RIGHT, indent=0, spacing=1.0)
    field(hp, "PAGE")
    section.different_first_page_header_footer = True
    section.first_page_header.is_linked_to_previous = False


def setup_section(s):
    s.page_width, s.page_height = Cm(21), Cm(29.7)
    s.left_margin, s.right_margin = Cm(2), Cm(1)
    s.top_margin, s.bottom_margin = Cm(2), Cm(2)
    s.header_distance = Cm(1.0)


# ---------------------------------------------------------------- body

def render(doc, blocks, labels):
    first_h1 = True
    for b in blocks:
        kind = b[0]
        if kind == "h1":
            heading(doc, b[1], 1, page_break=True)
        elif kind == "h2":
            heading(doc, b[1], 2)
        elif kind == "h3":
            heading(doc, b[1], 3)
        elif kind == "p":
            para(doc, resolve(b[1], labels))
        elif kind == "ul":
            for it in b[1]:
                p = doc.add_paragraph(); pfmt(p)
                add_inline(p, "– " + resolve(it, labels))
        elif kind == "ol":
            for it in b[1]:
                p = doc.add_paragraph()
                is_ref = "URL:" in it or "Vol." in it or " P. " in it or " p." in it
                pfmt(p, align=WD_ALIGN_PARAGRAPH.LEFT if is_ref else WD_ALIGN_PARAGRAPH.JUSTIFY)
                text = resolve(it, labels)
                if is_ref:
                    text = re.sub(r"^(\d+)\) ", r"\1. ", text)
                m = re.search(r"https?://\S+?(?=\s\(дата|\s*$)", text)
                if m:
                    add_inline(p, text[:m.start()])
                    add_url(p, m.group(0))
                    add_inline(p, text[m.end():])
                else:
                    add_inline(p, text)
        elif kind == "table":
            add_table(doc, [[resolve(c, labels) for c in r] for r in b[1]], widths=pending.pop("widths", None))
        elif kind == "code":
            for k, line in enumerate(b[1].split("\n")):
                p = doc.add_paragraph(); pfmt(p, align=WD_ALIGN_PARAGRAPH.LEFT, indent=0, spacing=1.0)
                p.paragraph_format.left_indent = Cm(0.5)
                p.paragraph_format.keep_together = True
                p.paragraph_format.keep_with_next = True
                set_font(p.add_run(line if line else " "), 10, font="Courier New")
            sp = doc.add_paragraph(); pfmt(sp, indent=0, spacing=1.0)
        elif kind == "dir":
            d, arg = b[1], b[2]
            parts = [x.strip() for x in arg.split("|")]
            if d == "FIG":
                lab, fname, cap = parts[0], parts[1], parts[2]
                width = float(parts[3]) if len(parts) > 3 else 15
                p = doc.add_paragraph(); pfmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.0, before=6, keep_next=True)
                p.add_run().add_picture(str(FIG / fname), width=Cm(width))
                caption(doc, f"Рисунок {labels['fig:' + lab]} – {resolve(cap, labels)}", "fig")
            elif d == "TAB":
                lab, cap = parts[0], parts[1]
                if len(parts) > 2 and parts[2]:
                    pending["widths"] = [float(x) for x in parts[2].split(",")]
                caption(doc, f"Таблиця {labels['tab:' + lab]} – {resolve(cap, labels)}", "tab")
            elif d == "LST":
                lab, cap = parts[0], parts[1]
                caption(doc, f"Лістинг {labels['lst:' + lab]} – {resolve(cap, labels)}", "tab")
            elif d == "EQ":
                lab, formula = parts[0], parts[1]
                p = doc.add_paragraph(); pfmt(p, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5, before=6, after=6)
                p.paragraph_format.tab_stops.add_tab_stop(Cm(TEXT_W / 2), WD_TAB_ALIGNMENT.CENTER)
                p.paragraph_format.tab_stops.add_tab_stop(Cm(TEXT_W), WD_TAB_ALIGNMENT.RIGHT)
                p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
                add_inline(p, "\t" + formula)
                set_font(p.add_run(f"\t({labels['f:' + lab]})"), 14)
            elif d == "GEN":
                name, *args = parts
                for blk in parse(getattr(gen, name)(*args)):
                    render(doc, [blk], labels)
            elif d == "PAGEBREAK":
                p = doc.add_paragraph(); p.add_run().add_break(WD_BREAK.PAGE)


pending = {}


def main():
    meta = json.loads((HERE / "meta.json").read_text())
    front = (HERE / "text" / "00_front.md").read_text()
    body = "\n\n".join((HERE / "text" / f).read_text() for f in sorted(p.name for p in (HERE / "text").glob("*.md")) if not f.startswith("00"))
    # GEN blocks need to be expanded before numbering so their figures/tables count
    def expand(src):
        out = []
        for ln in src.splitlines():
            m = re.match(r"^\[\[GEN (.*?)\]\]$", ln)
            if m:
                name, *args = [x.strip() for x in m.group(1).split("|")]
                out.append(getattr(gen, name)(*args))
            else:
                out.append(ln)
        return "\n".join(out)
    body = expand(body)
    blocks = parse(body)
    labels = number_refs(blocks)

    doc = Document()
    style_headings(doc)
    s = doc.sections[0]; setup_section(s)

    title_page(doc, meta)
    fblocks = parse(front)
    # front: АНОТАЦІЯ / ABSTRACT / ПЕРЕЛІК — each "# " starts a new page, rendered without heading style
    for b in fblocks:
        if b[0] == "h1":
            heading_plain(doc, b[1], page_break=True)
        elif b[0] == "p":
            para(doc, b[1])
        elif b[0] == "table":
            add_table(doc, b[1], widths=[4.5, 12.5])
        elif b[0] == "ul":
            for it in b[1]:
                p = doc.add_paragraph(); pfmt(p); add_inline(p, "– " + it)
    entries = []
    for b in blocks:
        if b[0] in ("h1", "h2"):
            entries.append((1 if b[0] == "h1" else 2, b[1].upper() if b[0] == "h1" and not b[1].startswith("Додаток") else b[1]))
    toc(doc, entries)

    s2 = doc.add_section(WD_SECTION.NEW_PAGE); setup_section(s2)
    header_page_numbers(s2)
    # first heading of body must not add another page break
    render_body = blocks
    if render_body and render_body[0][0] == "h1":
        heading(doc, render_body[0][1], 1, page_break=False)
        render_body = render_body[1:]
    render(doc, render_body, labels)
    ORDER = ["tblStyle", "tblpPr", "tblOverlap", "bidiVisual", "tblStyleRowBandSize", "tblStyleColBandSize", "tblW", "jc",
             "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook", "tblCaption", "tblDescription"]
    for tblPr in doc.element.body.iter(qn("w:tblPr")):
        kids = list(tblPr)
        for k in kids: tblPr.remove(k)
        kids.sort(key=lambda e: ORDER.index(e.tag.split("}")[1]) if e.tag.split("}")[1] in ORDER else 99)
        for k in kids: tblPr.append(k)
    z = doc.settings.element.find(qn("w:zoom"))
    if z is not None: z.set(qn("w:percent"), "100")
    out = HERE / "out" / meta["file"]
    out.parent.mkdir(exist_ok=True)
    doc.save(out)
    (HERE / "out" / "toc_entries.json").write_text(json.dumps(entries, ensure_ascii=False))
    print("saved", out, "labels", len(labels))


if __name__ == "__main__":
    main()
