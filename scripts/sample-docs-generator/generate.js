#!/usr/bin/env node
/*
 * Dominex Bank sample document generator.
 *
 * Reads the Markdown sources in ./content and renders each one into the format
 * named in its front matter (pdf, docx or txt) under ../../sample-docs.
 *
 * Source conventions (see README.md):
 *   - front matter: title, file, format, optional dir, summary
 *   - "## " lines are section headings
 *   - "- " lines are bullet points
 *   - "|" lines form a table, rendered as text rows (separator rows are skipped)
 *   - "<!-- pagebreak -->" starts a new page in every output format
 */
'use strict';

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const docx = require('docx');

const CONTENT_DIR = path.join(__dirname, 'content');
const OUT_DIR = path.resolve(__dirname, '..', '..', 'sample-docs');
const MANIFEST = path.join(__dirname, 'output-manifest.json');
const BANK = 'Dominex Bank';
const PAGEBREAK = '<!-- pagebreak -->';

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function parseSource(raw) {
  const text = raw.replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('Missing front matter');
  const meta = {};
  for (const line of m[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx > 0) meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  for (const key of ['title', 'file', 'format']) {
    if (!meta[key]) throw new Error(`Front matter is missing "${key}"`);
  }
  const pages = m[2].split(PAGEBREAK).map(parseBlocks);
  return { meta, pages };
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

function parseBlocks(pageText) {
  const blocks = [];
  let table = null;
  for (const rawLine of pageText.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('|')) {
      if (/^\|[\s|:-]+\|$/.test(line)) continue; // markdown separator row
      if (!table) {
        table = { type: 'table', header: splitRow(line), rows: [] };
        blocks.push(table);
      } else {
        table.rows.push(splitRow(line));
      }
      continue;
    }
    table = null;
    if (!line) continue;
    if (line.startsWith('## ')) blocks.push({ type: 'heading', text: line.slice(3) });
    else if (line.startsWith('- ')) blocks.push({ type: 'bullet', text: line.slice(2) });
    else blocks.push({ type: 'para', text: line });
  }
  return blocks;
}

const rowText = (cells) => cells.join('  |  ');

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

function pickFonts() {
  const dir = process.env.DOMINEX_FONT_DIR || 'C:/Windows/Fonts';
  const candidates = [
    ['arial.ttf', 'arialbd.ttf'],
    ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'],
  ];
  const searchDirs = [dir, '/usr/share/fonts/truetype/dejavu', '/Library/Fonts'];
  for (const d of searchDirs) {
    for (const [reg, bold] of candidates) {
      const r = path.join(d, reg);
      const b = path.join(d, bold);
      if (fs.existsSync(r) && fs.existsSync(b)) return { regular: r, bold: b, unicode: true };
    }
  }
  // Built-in fonts cannot draw the rupee sign; text is rewritten to "Rs." instead.
  return { regular: 'Helvetica', bold: 'Helvetica-Bold', unicode: false };
}

function renderPdf(meta, pages, outPath, fonts) {
  return new Promise((resolve, reject) => {
    const MARGIN = { top: 82, bottom: 64, left: 62, right: 62 };
    const doc = new PDFDocument({ size: 'A4', margins: MARGIN, bufferPages: true, info: { Title: meta.title, Author: BANK } });
    doc.registerFont('R', fonts.regular);
    doc.registerFont('B', fonts.bold);
    const t = (s) => (fonts.unicode ? s : s.replace(/₹/g, 'Rs. '));
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    const width = doc.page.width - MARGIN.left - MARGIN.right;
    const headingPages = [];
    let overflowed = false;
    let currentLogical = 0;
    doc.on('pageAdded', () => {
      if (!doc._dominexExplicit) overflowed = true;
    });

    pages.forEach((blocks, i) => {
      if (i > 0) {
        doc._dominexExplicit = true;
        doc.addPage();
        doc._dominexExplicit = false;
      }
      currentLogical = i + 1;
      if (i === 0) {
        doc.font('B').fontSize(17).fillColor('#0b3d5c').text(t(meta.title), { width });
        doc.moveDown(0.5);
      }
      for (const b of blocks) {
        if (b.type === 'heading') {
          doc.moveDown(0.45);
          const physical = doc.bufferedPageRange().start + doc.bufferedPageRange().count;
          headingPages.push({ heading: b.text, page: physical });
          doc.font('B').fontSize(11.5).fillColor('#0b3d5c').text(t(b.text), { width });
          doc.moveDown(0.25);
        } else if (b.type === 'para') {
          doc.font('R').fontSize(9.6).fillColor('#222222').text(t(b.text), { width, lineGap: 1.2 });
          doc.moveDown(0.35);
        } else if (b.type === 'bullet') {
          doc.font('R').fontSize(9.6).fillColor('#222222').text(t('•  ' + b.text), MARGIN.left + 12, doc.y, { width: width - 12, lineGap: 1.2 });
          doc.x = MARGIN.left;
          doc.moveDown(0.2);
        } else if (b.type === 'table') {
          doc.moveDown(0.15);
          doc.font('B').fontSize(9).fillColor('#0b3d5c').text(t(rowText(b.header)), MARGIN.left + 8, doc.y, { width: width - 8 });
          const y = doc.y + 1;
          doc.moveTo(MARGIN.left + 8, y).lineTo(MARGIN.left + width, y).lineWidth(0.5).strokeColor('#8aa4b5').stroke();
          doc.y = y + 3;
          for (const r of b.rows) {
            doc.font('R').fontSize(9).fillColor('#222222').text(t(rowText(r)), MARGIN.left + 8, doc.y, { width: width - 8, lineGap: 1 });
            doc.moveDown(0.15);
          }
          doc.x = MARGIN.left;
          doc.moveDown(0.4);
        }
      }
    });

    // Header and footer on every page.
    const range = doc.bufferedPageRange();
    for (let p = range.start; p < range.start + range.count; p++) {
      doc.switchToPage(p);
      const saved = doc.page.margins;
      doc.page.margins = { top: 0, bottom: 0, left: 0, right: 0 };
      const pw = doc.page.width;
      const ph = doc.page.height;
      doc.font('B').fontSize(13).fillColor('#0b3d5c').text(BANK, MARGIN.left, 30, { width: 200, lineBreak: false });
      doc.font('R').fontSize(9).fillColor('#555555').text(t(meta.title), pw - MARGIN.right - 300, 34, { width: 300, align: 'right', lineBreak: false });
      doc.moveTo(MARGIN.left, 52).lineTo(pw - MARGIN.right, 52).lineWidth(1).strokeColor('#0b3d5c').stroke();
      doc.moveTo(MARGIN.left, ph - 46).lineTo(pw - MARGIN.right, ph - 46).lineWidth(0.5).strokeColor('#8aa4b5').stroke();
      doc.font('R').fontSize(8).fillColor('#555555').text(`${BANK} - ${t(meta.title)}`, MARGIN.left, ph - 38, { width: 300, lineBreak: false });
      doc.font('R').fontSize(9).fillColor('#222222').text(`Page ${p + 1}`, pw - MARGIN.right - 100, ph - 38, { width: 100, align: 'right', lineBreak: false });
      doc.page.margins = saved;
    }

    const pageCount = range.count;
    doc.end();
    stream.on('finish', () => resolve({ pageCount, headingPages, overflowed }));
    stream.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// DOCX
// ---------------------------------------------------------------------------

async function renderDocx(meta, pages, outPath) {
  const { Document, Packer, Paragraph, TextRun, Header, Footer, PageNumber, PageBreak, AlignmentType, BorderStyle } = docx;
  const children = [];
  const headingPages = [];
  const run = (text, opts = {}) => new TextRun({ text, font: 'Calibri', size: 20, ...opts });

  children.push(new Paragraph({ children: [run(meta.title, { bold: true, size: 32, color: '0B3D5C' })], spacing: { after: 160 } }));

  pages.forEach((blocks, i) => {
    if (i > 0) children.push(new Paragraph({ children: [new PageBreak()] }));
    for (const b of blocks) {
      if (b.type === 'heading') {
        headingPages.push({ heading: b.text, page: i + 1 });
        children.push(new Paragraph({ heading: docx.HeadingLevel.HEADING_2, children: [run(b.text, { bold: true, size: 23, color: '0B3D5C' })], spacing: { before: 160, after: 60 } }));
      } else if (b.type === 'para') {
        children.push(new Paragraph({ children: [run(b.text)], spacing: { after: 80 } }));
      } else if (b.type === 'bullet') {
        children.push(new Paragraph({ children: [run(b.text)], bullet: { level: 0 }, spacing: { after: 40 } }));
      } else if (b.type === 'table') {
        children.push(new Paragraph({
          children: [run(rowText(b.header), { bold: true, size: 19, color: '0B3D5C' })],
          indent: { left: 200 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '8AA4B5', space: 1 } },
          spacing: { before: 60, after: 40 },
        }));
        for (const r of b.rows) {
          children.push(new Paragraph({ children: [run(rowText(r), { size: 19 })], indent: { left: 200 }, spacing: { after: 30 } }));
        }
        children.push(new Paragraph({ children: [], spacing: { after: 60 } }));
      }
    }
  });

  const doc = new Document({
    creator: BANK,
    title: meta.title,
    sections: [{
      properties: { page: { margin: { top: 1100, bottom: 1000, left: 1150, right: 1150 } } },
      headers: {
        default: new Header({ children: [new Paragraph({
          children: [run(BANK, { bold: true, size: 24, color: '0B3D5C' }), run(`    ${meta.title}`, { size: 18, color: '555555' })],
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '0B3D5C', space: 2 } },
        })] }),
      },
      footers: {
        default: new Footer({ children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [run('Page ', { size: 18 }), new TextRun({ children: [PageNumber.CURRENT], font: 'Calibri', size: 18 })],
        })] }),
      },
      children,
    }],
  });
  fs.writeFileSync(outPath, await Packer.toBuffer(doc));
  return { pageCount: pages.length, headingPages, overflowed: false };
}

// ---------------------------------------------------------------------------
// TXT
// ---------------------------------------------------------------------------

function renderTxt(meta, pages, outPath) {
  const out = [];
  const headingPages = [];
  out.push(BANK.toUpperCase(), meta.title, '='.repeat(meta.title.length), '');
  pages.forEach((blocks, i) => {
    out.push(`=== Page ${i + 1} ===`, '');
    for (const b of blocks) {
      if (b.type === 'heading') {
        headingPages.push({ heading: b.text, page: i + 1 });
        out.push(b.text, '-'.repeat(b.text.length));
      } else if (b.type === 'para') out.push(b.text, '');
      else if (b.type === 'bullet') out.push(`  * ${b.text}`);
      else if (b.type === 'table') {
        out.push('', `  ${rowText(b.header)}`, `  ${'-'.repeat(rowText(b.header).length)}`);
        for (const r of b.rows) out.push(`  ${rowText(r)}`);
        out.push('');
      }
    }
    out.push('', `${BANK} - ${meta.title} - Page ${i + 1}`, '');
  });
  fs.writeFileSync(outPath, out.join('\n').replace(/\n{3,}/g, '\n\n'), 'utf8');
  return { pageCount: pages.length, headingPages, overflowed: false };
}

// ---------------------------------------------------------------------------

async function main() {
  const fonts = pickFonts();
  if (!fonts.unicode) console.warn('No TTF font with the rupee sign found; PDFs will use "Rs." instead of the rupee symbol.');
  const sources = fs.readdirSync(CONTENT_DIR).filter((f) => f.endsWith('.md')).sort();
  const manifest = [];
  let problems = 0;

  for (const src of sources) {
    const { meta, pages } = parseSource(fs.readFileSync(path.join(CONTENT_DIR, src), 'utf8'));
    const dir = meta.dir ? path.join(OUT_DIR, meta.dir) : OUT_DIR;
    fs.mkdirSync(dir, { recursive: true });
    const outPath = path.join(dir, meta.file);

    let result;
    if (meta.format === 'pdf') result = await renderPdf(meta, pages, outPath, fonts);
    else if (meta.format === 'docx') result = await renderDocx(meta, pages, outPath);
    else if (meta.format === 'txt') result = renderTxt(meta, pages, outPath);
    else throw new Error(`${src}: unknown format "${meta.format}"`);

    const size = fs.statSync(outPath).size;
    const rel = path.relative(OUT_DIR, outPath).replace(/\\/g, '/');
    if (result.overflowed || result.pageCount !== pages.length) {
      problems++;
      console.warn(`WARNING ${rel}: content overflowed (${result.pageCount} physical pages for ${pages.length} logical pages). Shorten a page in ${src}.`);
    }
    console.log(`${rel.padEnd(58)} ${meta.format.padEnd(5)} ${String(result.pageCount).padStart(2)} pages ${String(size).padStart(8)} bytes`);
    manifest.push({ source: `content/${src}`, output: rel, format: meta.format, title: meta.title, summary: meta.summary || '', pages: result.pageCount, bytes: size, sections: result.headingPages });
  }

  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nWrote ${manifest.length} documents to ${OUT_DIR}`);
  console.log(`Section-to-page map written to ${path.relative(process.cwd(), MANIFEST) || MANIFEST}`);
  if (problems) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
