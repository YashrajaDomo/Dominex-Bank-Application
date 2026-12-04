'use strict';
const multer = require('multer');
const path = require('node:path');
const { BlobServiceClient } = require('@azure/storage-blob');
const { baseApp, finish, asyncHandler, errors, logger, requireRole, AppError } = require('./common');

const CONN = process.env.AZURE_STORAGE_CONNECTION_STRING;
const CONTAINER = process.env.AZURE_STORAGE_CONTAINER || 'bank-policies';
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain; charset=utf-8',
};

let container = null;
let ensured = false;
function getContainer() {
  if (!CONN) throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Azure Blob Storage is not configured (set AZURE_STORAGE_CONNECTION_STRING)');
  if (!container) container = BlobServiceClient.fromConnectionString(CONN).getContainerClient(CONTAINER);
  return container;
}
// The container is created on first use (storage may not be reachable at startup).
async function ensureContainer() {
  const c = getContainer();
  if (!ensured) {
    try { await c.createIfNotExists(); ensured = true; } catch (e) {
      logger.error('blob storage unreachable', { error: e.message });
      throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Azure Blob Storage is unreachable. Check the connection string and network.');
    }
  }
  return c;
}

const app = baseApp();
app.get('/health', async (_req, res) => {
  let blob = 'not_configured';
  if (CONN) { try { await getContainer().getProperties(); blob = 'up'; } catch { blob = 'down'; } }
  // The service itself is healthy even without storage configured, so the rest of the bank still starts.
  res.json({ status: 'healthy', service: 'document-service', checks: { blobStorage: blob, container: CONTAINER } });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED[ext]) return cb(errors.badRequest('Only PDF, DOCX and TXT documents are accepted'));
    cb(null, true);
  },
});

const safeName = (name) => path.basename(name).replace(/[^\w.\- ()&,]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150);
const toDoc = (b) => ({
  name: b.name, blobPath: `${CONTAINER}/${b.name}`, size: b.properties.contentLength, contentType: b.properties.contentType,
  lastModified: b.properties.lastModified, etag: b.properties.etag, uploadedBy: b.metadata?.uploadedby || null,
});

app.post('/documents', requireRole('ADMIN'), (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(errors.badRequest('File is larger than 10 MB'));
    next(err);
  });
}, asyncHandler(async (req, res) => {
  if (!req.file) throw errors.badRequest('Attach a document in the "file" form field');
  const name = safeName(req.file.originalname);
  if (!name) throw errors.badRequest('Invalid file name');
  const ext = path.extname(name).toLowerCase();
  const blob = (await ensureContainer()).getBlockBlobClient(name);
  await blob.uploadData(req.file.buffer, {
    blobHTTPHeaders: { blobContentType: ALLOWED[ext] },
    metadata: { uploadedby: req.user.email.replace(/[^\w@.\-]/g, ''), uploadedat: new Date().toISOString(), originalname: encodeURIComponent(req.file.originalname) },
  });
  const props = await blob.getProperties();
  logger.info('document uploaded to blob storage', { blobPath: `${CONTAINER}/${name}`, size: req.file.size });
  res.status(201).json({ name, blobPath: `${CONTAINER}/${name}`, size: props.contentLength, contentType: props.contentType, lastModified: props.lastModified, etag: props.etag });
}));

app.get('/documents', requireRole('ADMIN'), asyncHandler(async (_req, res) => {
  const out = [];
  for await (const b of (await ensureContainer()).listBlobsFlat({ includeMetadata: true })) out.push(toDoc(b));
  out.sort((a, b) => a.name.localeCompare(b.name));
  res.json(out);
}));

app.get('/documents/:name', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const blob = getContainer().getBlockBlobClient(safeName(req.params.name));
  if (!(await blob.exists())) throw errors.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
  const dl = await blob.download();
  res.setHeader('content-type', dl.contentType || 'application/octet-stream');
  res.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(blob.name)}`);
  dl.readableStreamBody.pipe(res);
}));

app.delete('/documents/:name', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const r = await getContainer().getBlockBlobClient(safeName(req.params.name)).deleteIfExists();
  if (!r.succeeded) throw errors.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
  logger.info('document deleted from blob storage', { name: req.params.name });
  res.status(204).end();
}));

(async () => {
  if (CONN) {
    ensureContainer().then(() => logger.info('blob container ready', { container: CONTAINER })).catch(() => logger.warn('blob container not verified at startup; will retry on first use'));
  } else {
    logger.warn('AZURE_STORAGE_CONNECTION_STRING not set; document endpoints will return 503');
  }
  finish(app, Number(process.env.PORT || 4007));
})();
