"""Fill the Table of Contents and the Lists of Figures and Tables with entries and page numbers taken from a
LibreOffice rendering, inside the TOC fields (Word still updates them on opening)."""
import html
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import shutil, tempfile
SOFFICE = shutil.which("soffice") or shutil.which("libreoffice")
SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
WORK = Path(tempfile.mkdtemp(prefix="tocwork"))
WORK.mkdir(exist_ok=True)


def paragraphs(xml):
    for m in re.finditer(r"<w:p>.*?</w:p>|<w:p [^>]*>.*?</w:p>", xml, flags=re.S):
        p = m.group(0)
        st = re.search(r'<w:pStyle w:val="([^"]+)"/>', p)
        text = html.unescape("".join(re.findall(r"<w:t(?: [^>]*)?>([^<]*)</w:t>", p)))
        yield (st.group(1) if st else None), text


def render(docx):
    pdf_dir = WORK / "pdf"
    pdf_dir.mkdir(exist_ok=True)
    if not SOFFICE:
        raise SystemExit("LibreOffice (soffice) is needed to number the table of contents")
    subprocess.run([SOFFICE, "--headless", "--convert-to", "pdf", "--outdir", str(pdf_dir), str(docx)], check=True, capture_output=True)
    pdf = pdf_dir / (docx.stem + ".pdf")
    n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True).stdout).group(1))
    pages = []
    for i in range(1, n + 1):
        t = subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), "-layout", str(pdf), "-"], capture_output=True, text=True).stdout
        lines = [ln.strip() for ln in t.splitlines() if ln.strip()]
        label = lines[-1] if lines else ""
        pages.append((label, [re.sub(r"\s+", " ", ln) for ln in lines]))
    return pages


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def find_page(pages, key, kind):
    k = norm(key)
    for label, lines in pages:
        roman = bool(re.fullmatch(r"[ivxlc]+", label))
        if kind == "front" and not roman:
            continue
        if kind != "front" and roman:
            continue
        for ln in lines:
            if kind in ("front", "head"):
                if ln == k or ln.startswith(k + " ") and len(ln) < len(k) + 3:
                    return label
            elif ln.startswith(k):
                return label
    return "?"


def entry_xml(text, page, indent=0):
    t = html.escape(text, quote=False)
    return ('<w:p><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9350"/></w:tabs>'
            f'<w:spacing w:after="60"/><w:ind w:left="{indent}" w:right="600" w:hanging="0"/></w:pPr>'
            f'<w:r><w:t xml:space="preserve">{t}</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>{page}</w:t></w:r></w:p>')


def fill(xml, pages):
    heads, figs, tabs = [], [], []
    for st, text in paragraphs(xml):
        if st in ("Heading1", "Heading2") and text:
            heads.append((st, text))
        elif st == "FigureCaption":
            figs.append(text)
        elif st == "TableCaption":
            tabs.append(text)
    front = {"Acknowledgments", "List of Figures", "List of Tables", "List of Symbols"}
    toc = []
    for st, text in heads:
        kind = "front" if text in front else "head"
        toc.append(entry_xml(text, find_page(pages, text, kind), 0 if st == "Heading1" else 360))
    def cap_entries(caps):
        out = []
        for text in caps:
            m = re.match(r"((?:Table|Figure) [0-9A-Z]+:\d+)\s+(.*)", text)
            label, title = m.group(1), m.group(2)
            key = label + " " + " ".join(title.split()[:2])
            out.append(entry_xml(f"{label}  {title}", find_page(pages, key, "cap"), 0))
        return out
    lists = {"TOC \\h \\o": toc, "FigureCaption": cap_entries(figs), "TableCaption": cap_entries(tabs)}
    # empty any previous cached entries, then insert
    def repl(m):
        instr = m.group(2)
        key = next(k for k in lists if k in html.unescape(instr))
        ents = list(lists[key])
        if not ents:
            return m.group(0)
        # the field's begin/separate runs open the first entry and its end run closes the last, so no empty
        # paragraphs are left around the list
        begin = re.search(r"<w:p>(<w:r>.*</w:r>)</w:p>", m.group(1), re.S).group(1)
        ents[0] = ents[0].replace("</w:pPr>", "</w:pPr>" + begin, 1)
        ents[-1] = ents[-1][: -len("</w:p>")] + '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
        return "".join(ents)
    pat = re.compile(r'(<w:p><w:r><w:fldChar w:fldCharType="begin"[^>]*/><w:instrText xml:space="preserve">(TOC [^<]*)</w:instrText>'
                     r'<w:fldChar w:fldCharType="separate"/></w:r></w:p>)(.*?)(<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>)', re.S)
    new, n = pat.subn(repl, xml)
    assert n == 3, n
    return new, sum(1 for e in toc + lists["FigureCaption"] + lists["TableCaption"] if ">?<" in e)


def write(src_zip, xml, dst):
    with zipfile.ZipFile(src_zip) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename.endswith("/"):
                continue
            data = xml.encode("utf-8") if item.filename == "word/document.xml" else zin.read(item.filename)
            zout.writestr(item, data)


xml0 = zipfile.ZipFile(SRC).read("word/document.xml").decode("utf-8")
cur = SRC
for it in range(3):
    pages = render(cur)
    xml, missing = fill(xml0, pages)
    tmp = WORK / f"pass{it}.docx"
    write(SRC, xml, tmp)
    cur = tmp
    print(f"pass {it}: {len(pages)} pages, {missing} entries without a page")
write(SRC, xml, OUT)
print("wrote", OUT)
