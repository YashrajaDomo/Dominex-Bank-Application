# Sample document generator

This generator renders the Dominex Bank demo policy documents into `../../sample-docs` as PDF, DOCX and TXT files.

## Regenerate

```bash
cd scripts/sample-docs-generator
npm install
node generate.js        # or: npm run generate
```

The script prints each output file with its format, page count and size. It also writes `output-manifest.json`, which maps every section heading to the page it appears on. Use the manifest when you update `expected_source` page references in `../../eval/evaluation-set.csv`.

It exits with code 1 if a PDF page overflows onto an extra page. When that happens, shorten the page or move a section to the next page so that page numbers stay predictable.

## Editing content

The content lives in `content/*.md`, one file per document:

```markdown
---
title: Savings Account Terms and Conditions
file: dominex-savings-account-terms.pdf     # output file name
format: pdf                                 # pdf | docx | txt
dir: demo-upload                            # optional sub-folder of sample-docs
summary: One-line summary
---
Intro paragraph.

## 1. Section heading
1.1 Paragraph text (each line is one paragraph).
- Bullet point
| Column A | Column B |
|---|---|
| value | value |

<!-- pagebreak -->
```

- `## ` lines become headings. Number sections in the text itself.
- Tables are rendered as text rows (`A  |  B  |  C`) in every format, with a bold header row, so that text extraction keeps each row together.
- `<!-- pagebreak -->` starts a new page. In PDFs this is a new page, in DOCX it is a real page break, and in TXT it is a `=== Page N ===` marker.
- Facts in `07-fd-premature-withdrawal-policy.md` (the live demo upload) must not be repeated in any other document.
- After changing any figures, update `../../eval/evaluation-set.csv` and `../../sample-docs/README.md` to match.

## Rendering details

- **PDF** (pdfkit): A4 pages with a "Dominex Bank" and document title header, and a "Page N" footer. The rupee sign (₹) needs a TrueType font. The script uses Arial from `C:/Windows/Fonts`, or DejaVu Sans on Linux and macOS. Set `DOMINEX_FONT_DIR` to use another folder. If no suitable font is found, the PDFs are rendered in Helvetica with `Rs.` in place of ₹.
- **DOCX** (docx): Calibri 10 pt, a header with the bank name and title, a `Page N` footer field, and real page breaks between pages.
- **TXT**: UTF-8 plain text with `=== Page N ===` markers at the start of each page.

`node_modules` stays inside this folder. Nothing outside `../../sample-docs` and this folder is written.
