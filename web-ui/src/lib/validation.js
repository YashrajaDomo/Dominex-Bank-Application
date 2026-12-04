export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim());
export const isPhone = (v) => /^\+?[0-9][0-9\s-]{8,14}$/.test(String(v).trim());

/** Valid positive rupee amount with at most 2 decimals. */
export function amountError(raw, { max } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return 'Enter an amount';
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return 'Use a number with up to 2 decimals';
  const n = Number(s);
  if (n <= 0) return 'Amount must be greater than zero';
  if (n > 10000000) return 'Amount is above the ₹1,00,00,000 per-transaction limit';
  if (max != null && n > max) return 'Amount exceeds the available balance';
  return null;
}

export function dobError(v) {
  if (!v) return 'Enter your date of birth';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return 'Enter a valid date';
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  if (d > now) return 'Date of birth cannot be in the future';
  if (age < 18) return 'You must be at least 18 years old';
  if (age > 120) return 'Enter a valid date of birth';
  return null;
}

export const KYC_DOCS = {
  AADHAAR: { label: 'Aadhaar', pattern: /^\d{12}$/, hint: '12 digits', placeholder: '1234 5678 9012' },
  PAN: { label: 'PAN', pattern: /^[A-Z]{5}\d{4}[A-Z]$/, hint: 'Format ABCDE1234F', placeholder: 'ABCDE1234F' },
  PASSPORT: { label: 'Passport', pattern: /^[A-Z][0-9]{7}$/, hint: 'Letter + 7 digits, e.g. K1234567', placeholder: 'K1234567' },
};

export function normalizeDocNumber(type, v) {
  const s = String(v || '').toUpperCase().replace(/[\s-]/g, '');
  return type === 'AADHAAR' ? s.replace(/\D/g, '') : s;
}

export function kycError(type, v) {
  const s = normalizeDocNumber(type, v);
  if (!s) return 'Enter your document number';
  const spec = KYC_DOCS[type];
  if (spec && !spec.pattern.test(s)) return `Invalid ${spec.label} number (${spec.hint})`;
  return null;
}
