# Kestrel Bank sample documents

These are the source documents for the Kestrel Bank document assistant demo. Kestrel Bank is a fictional Indian retail bank. All names, figures, phone numbers and email addresses (`*.kestrelbank.example`) are invented, and the figures are deliberately unusual so that answers can only come from these documents.

Do not edit these files by hand. They are generated from Markdown sources by `../scripts/sample-docs-generator` (see its README).

## Knowledge base documents (ingest at start-up)

| File | Format | Pages | Summary |
|---|---|---|---|
| `kestrel-savings-account-terms.pdf` | PDF | 3 | Savings account eligibility, minimum balance by branch category, interest slabs, debit card limits, dormancy, nomination and closure rules. |
| `kestrel-schedule-of-fees-and-charges.pdf` | PDF | 3 | Tariff tables (as text rows) for savings and current accounts, ATM and cash, debit cards, foreign currency markup, credit cards, disputes, remittances, cheques, personal loans and lockers. |
| `kestrel-personal-loan-eligibility-policy.docx` | DOCX | 4 | Personal loan age limits, income thresholds, FOIR, credit score, loan amount, tenure, interest bands by risk grade, fees, prepayment and required documents. |
| `kestrel-card-dispute-chargeback-procedure.txt` | TXT | 3 | How to raise card disputes, the 75-day window, temporary credit, customer liability for unauthorised transactions, ATM failures, chargeback stages and escalation. Page boundaries are marked with `=== Page N ===`. |
| `kestrel-customer-privacy-policy.pdf` | PDF | 3 | Personal data collected, purposes, sharing, data localisation, retention periods, security, rights under the DPDP Act and Data Protection Officer contact details. |
| `kestrel-current-account-terms.docx` | DOCX | 3 | Current account variants and AQB, free cash and cheque limits, required business documents, overdraft, digital services, inoperative status and closure. |

## Demo upload document (do not ingest at start-up)

| File | Format | Pages | Summary |
|---|---|---|---|
| `demo-upload/kestrel-fd-premature-withdrawal-policy.pdf` | PDF | 2 | Penalty for closing a fixed deposit early (1.15% general), 9-day lock-in, senior citizen concessions, partial withdrawal, exemptions and payout rules. |

This document is uploaded live during the demo. None of its facts appear in the other documents, so questions about it (Q22-Q25 in `../eval/evaluation-set.csv`) should return "not found" before the upload and a cited answer after it.

## Page numbers

PDF pages carry a "Kestrel Bank" header with the document title and a "Page N" footer. DOCX files contain real page breaks and a "Page N" footer field. The TXT file uses `=== Page N ===` markers. The generator writes `../scripts/sample-docs-generator/output-manifest.json`, which maps every section heading to its page.
