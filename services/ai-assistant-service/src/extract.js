'use strict';
// Text extraction from blobs, page by page, so citations can carry a page number.
const path = require('node:path');

async function extractPdf(buffer) {
  const pdfParse = require('pdf-parse/lib/pdf-parse.js'); // avoid the package's debug entrypoint
  const pages = [];
  await pdfParse(buffer, {
    pagerender: async (page) => {
      const tc = await page.getTextContent({ normalizeWhitespace: true });
      let lastY; let text = '';
      for (const item of tc.items) {
        if (lastY !== undefined && Math.abs(item.transform[5] - lastY) > 2) text += '\n';
        else if (text && !text.endsWith(' ')) text += ' ';
        text += item.str;
        lastY = item.transform[5];
      }
      pages.push(text); // pdf-parse renders pages sequentially
      return text;
    },
  });
  return pages.map((text, i) => ({ page: i + 1, text: text || '' }));
}

async function extractDocx(buffer) {
  // DOCX has no fixed pages; explicit page breaks (<w:br w:type="page"/>) are used as page boundaries.
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml').async('string');
  const PAGE = '\u000c';
  const text = xml
    .replace(/<w:br [^>]*w:type="page"[^>]*\/>/g, PAGE)
    .replace(/<w:lastRenderedPageBreak\/>/g, '')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return text.split(PAGE).map((t, i) => ({ page: i + 1, text: t }));
}

function extractTxt(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  // Supports "=== Page N ===" markers or form feeds as page boundaries.
  const parts = text.split(/^\s*=+\s*Page\s+\d+\s*=+\s*$|\f/im);
  return parts.map((t, i) => ({ page: i + 1, text: t })).filter((p) => p.text.trim());
}

async function extract(name, buffer) {
  const ext = path.extname(name).toLowerCase();
  let pages;
  if (ext === '.pdf') pages = await extractPdf(buffer);
  else if (ext === '.docx') pages = await extractDocx(buffer);
  else if (ext === '.txt' || ext === '.md') pages = extractTxt(buffer);
  else throw new Error(`Unsupported document type: ${ext}`);
  return pages
    .map((p) => ({ page: p.page, text: p.text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() }))
    .filter((p) => p.text.length > 0);
}

module.exports = { extract };
