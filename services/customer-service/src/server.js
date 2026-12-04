'use strict';
const { z } = require('zod');
const { baseApp, finish, createDb, healthRoute, asyncHandler, errors, logger, requireUser, requireRole, randomUUID } = require('./common');

const db = createDb();
const MIGRATION = `
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (kyc_status IN ('PENDING','VERIFIED','REJECTED')),
  kyc_document_type TEXT,
  kyc_document_last4 TEXT,
  kyc_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);`;

const app = baseApp();
healthRoute(app, { database: () => db.query('SELECT 1') });

const toProfile = (r) => ({
  id: r.id, userId: r.user_id, email: r.email, fullName: r.full_name, phone: r.phone,
  dateOfBirth: r.date_of_birth instanceof Date ? r.date_of_birth.toISOString().slice(0, 10) : r.date_of_birth,
  address: r.address, city: r.city, kycStatus: r.kyc_status, kycDocumentType: r.kyc_document_type,
  kycDocumentLast4: r.kyc_document_last4, kycVerifiedAt: r.kyc_verified_at, createdAt: r.created_at, updatedAt: r.updated_at,
});

const phone = z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');
const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone,
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD').refine((d) => {
    const age = (Date.now() - new Date(d).getTime()) / (365.25 * 24 * 3600 * 1000);
    return age >= 18 && age <= 120;
  }, 'Customer must be at least 18 years old'),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(80),
});
const kycSchema = z.discriminatedUnion('documentType', [
  z.object({ documentType: z.literal('AADHAAR'), documentNumber: z.string().transform((s) => s.replace(/\s/g, '')).pipe(z.string().regex(/^[2-9]\d{11}$/, 'Aadhaar must be 12 digits')) }),
  z.object({ documentType: z.literal('PAN'), documentNumber: z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN format is ABCDE1234F')) }),
  z.object({ documentType: z.literal('PASSPORT'), documentNumber: z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z]\d{7}$/, 'Passport format is A1234567')) }),
]);
function parse(schema, body) {
  const r = schema.safeParse(body || {});
  if (!r.success) throw errors.badRequest(r.error.issues[0].message, r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  return r.data;
}

app.post('/customers', requireUser, asyncHandler(async (req, res) => {
  const p = parse(profileSchema, req.body);
  const { rows } = await db.query(
    `INSERT INTO customers (id,user_id,email,full_name,phone,date_of_birth,address,city)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (user_id) DO NOTHING RETURNING *`,
    [randomUUID(), req.user.sub, req.user.email, p.fullName, p.phone, p.dateOfBirth, p.address, p.city]);
  if (!rows.length) throw errors.conflict('A profile already exists for this user', 'PROFILE_EXISTS');
  logger.info('customer profile created');
  res.status(201).json(toProfile(rows[0]));
}));

app.get('/customers/me', requireUser, asyncHandler(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM customers WHERE user_id=$1', [req.user.sub]);
  if (!rows.length) throw errors.notFound('No customer profile yet', 'PROFILE_NOT_FOUND');
  res.json(toProfile(rows[0]));
}));

app.put('/customers/me', requireUser, asyncHandler(async (req, res) => {
  const p = parse(profileSchema.pick({ fullName: true, phone: true, address: true, city: true }).partial(), req.body);
  const { rows } = await db.query(
    `UPDATE customers SET full_name=COALESCE($2,full_name), phone=COALESCE($3,phone), address=COALESCE($4,address),
       city=COALESCE($5,city), updated_at=now() WHERE user_id=$1 RETURNING *`,
    [req.user.sub, p.fullName ?? null, p.phone ?? null, p.address ?? null, p.city ?? null]);
  if (!rows.length) throw errors.notFound('No customer profile yet', 'PROFILE_NOT_FOUND');
  res.json(toProfile(rows[0]));
}));

// Simulated e-KYC: format validation only. Only the last 4 characters of the document are stored.
app.post('/customers/me/kyc', requireUser, asyncHandler(async (req, res) => {
  const k = parse(kycSchema, req.body);
  const { rows } = await db.query(
    `UPDATE customers SET kyc_status='VERIFIED', kyc_document_type=$2, kyc_document_last4=$3, kyc_verified_at=now(), updated_at=now()
     WHERE user_id=$1 RETURNING *`, [req.user.sub, k.documentType, k.documentNumber.slice(-4)]);
  if (!rows.length) throw errors.notFound('Create a profile before submitting KYC', 'PROFILE_NOT_FOUND');
  logger.info('kyc verified', { documentType: k.documentType });
  res.json(toProfile(rows[0]));
}));

app.get('/customers', requireRole('ADMIN'), asyncHandler(async (_req, res) => {
  const { rows } = await db.query('SELECT * FROM customers ORDER BY created_at DESC LIMIT 500');
  res.json(rows.map(toProfile));
}));

// Internal: used by account-service when opening an account.
app.get('/internal/customers/by-user/:userId', asyncHandler(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM customers WHERE user_id=$1', [req.params.userId]);
  if (!rows.length) throw errors.notFound('No customer profile yet', 'PROFILE_NOT_FOUND');
  res.json(toProfile(rows[0]));
}));

(async () => {
  await db.waitAndMigrate(MIGRATION);
  finish(app, Number(process.env.PORT || 4002));
})().catch((e) => { logger.error('startup failed', { error: e.message }); process.exit(1); });
