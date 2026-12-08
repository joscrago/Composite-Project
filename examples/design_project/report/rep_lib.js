// Helpers for the design-project report (docx-js).
const fs = require("fs");
const d = require("docx");
const { Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, AlignmentType, ImageRun,
        HeadingLevel, TabStopType, VerticalAlign } = d;

const FONT = "Times New Roman";
const R = (text, o = {}) => new TextRun(Object.assign({ text, font: FONT }, o));

// rich text: "plain *italic* **bold** _{sub} ^{sup}"
function rich(s, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|_\{[^}]*\}|\^\{[^}]*\})/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(R(s.slice(last, m.index), base));
    const t = m[0];
    if (t.startsWith("**")) out.push(...rich(t.slice(2, -2), Object.assign({}, base, { bold: true })));
    else if (t.startsWith("*")) out.push(...rich(t.slice(1, -1), Object.assign({}, base, { italics: true })));
    else if (t.startsWith("_{")) out.push(R(t.slice(2, -1), Object.assign({}, base, { subScript: true })));
    else out.push(R(t.slice(2, -1), Object.assign({}, base, { superScript: true })));
    last = m.index + t.length;
  }
  if (last < s.length) out.push(R(s.slice(last), base));
  return out;
}

const P = (lead, text, o = {}) => new Paragraph(Object.assign({
  children: [...(lead ? [R(lead + " ", { bold: true })] : []), ...rich(text)],
  alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 264 } }, o));
const T = (text, o = {}) => P(null, text, o);
const H1 = text => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [R(text)], pageBreakBefore: true });
const H1np = text => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [R(text)] });
const H2 = text => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [R(text)] });
const H3 = text => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [R(text)] });
const bullet = (text, lvl = 0) => new Paragraph({ numbering: { reference: "bullets", level: lvl }, children: rich(text),
  spacing: { after: 60, line: 252 }, alignment: AlignmentType.LEFT });
const numbered = (text, ref = "steps") => new Paragraph({ numbering: { reference: ref, level: 0 }, children: rich(text),
  spacing: { after: 60, line: 252 } });

// equation line: centered math, number at the right margin
const EQ = (math, num) => new Paragraph({
  tabStops: [{ type: TabStopType.CENTER, position: 4680 }, { type: TabStopType.RIGHT, position: 9360 }],
  children: [R("\t"), ...rich(math, { italics: false }), ...(num ? [R(`\t(${num})`)] : [])],
  spacing: { before: 60, after: 100 } });

let tabN = {}, figN = {};
function tableCaption(ch, title) {
  tabN[ch] = (tabN[ch] || 0) + 1;
  return new Paragraph({ style: "TableCaption", children: [R(`Table ${ch}:${tabN[ch]}  `, { italics: true, bold: true }), ...rich(title, { italics: true })], keepNext: true });
}
function figCaption(ch, title) {
  figN[ch] = (figN[ch] || 0) + 1;
  return new Paragraph({ style: "FigureCaption", children: [R(`Figure ${ch}:${figN[ch]}  `, { italics: true, bold: true }), ...rich(title, { italics: true })] });
}
const nextTab = ch => `Table ${ch}:${(tabN[ch] || 0) + 1}`;
const nextFig = ch => `Figure ${ch}:${(figN[ch] || 0) + 1}`;

const border = { style: BorderStyle.SINGLE, size: 4, color: "808080" };
const borders = { top: border, bottom: border, left: border, right: border };
const noBorders = { top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } };

// table: headers [..], rows [[..]], widths in inches (sum ≤ 6.5); cell text supports rich markup
function table(headers, rows, widths, o = {}) {
  const tw = widths.reduce((a, b) => a + b, 0), dx = widths.map(w => Math.round(w * 1440));
  const size = o.size || 18;
  const cell = (txt, i, head, shade) => new TableCell({
    borders: o.noBorders ? noBorders : borders, width: { size: dx[i], type: WidthType.DXA },
    shading: head ? { fill: "D9E2EC", type: ShadingType.CLEAR, color: "auto" } : (shade ? { fill: shade, type: ShadingType.CLEAR, color: "auto" } : undefined),
    margins: { top: 40, bottom: 40, left: 80, right: 80 }, verticalAlign: VerticalAlign.CENTER,
    children: String(txt).split("\n").map(line => new Paragraph({
      alignment: (o.align && o.align[i]) || ((i === 0 && !o.center0) || (o.left && o.left.includes(i)) ? AlignmentType.LEFT : AlignmentType.CENTER),
      children: rich(line, { size, bold: head || undefined }), spacing: { after: 0 } })) });
  const trs = [];
  if (headers) trs.push(new TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, i, true)) }));
  rows.forEach((r, k) => trs.push(new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false, o.shadeRows && o.shadeRows(k) ? "F2F2F2" : null)) })));
  return new Table({ width: { size: Math.round(tw * 1440), type: WidthType.DXA }, columnWidths: dx, rows: trs,
    alignment: AlignmentType.CENTER });
}
const spacer = (after = 120) => new Paragraph({ children: [], spacing: { after } });

function pngSize(file) { const b = fs.readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; }
function image(file, widthIn = 6.5) {
  const [w, h] = pngSize(file), W = widthIn * 96;
  return new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 60, after: 40 },
    children: [new ImageRun({ type: "png", data: fs.readFileSync(file), transformation: { width: W, height: W * h / w } })] });
}

const f = (v, n = 3) => v == null ? "—" : (!isFinite(v) ? "∞" : Number(v).toFixed(n));
const sci = v => { const [m, e] = Number(v).toExponential(1).split('e'); return `${m} × 10^{${e.replace('-', '−').replace('+', '')}}`; };
const fc = (v, n = 0) => Number(v).toLocaleString("en-US", { minimumFractionDigits: n, maximumFractionDigits: n });

module.exports = { d, R, rich, P, T, H1, H1np, H2, H3, bullet, numbered, EQ, tableCaption, figCaption, nextTab, nextFig,
  table, spacer, image, f, fc, sci, FONT, borders, noBorders };
