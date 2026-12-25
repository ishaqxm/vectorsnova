require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { requireAuth } = require('./auth');
const { enquirySchema, statusSchema } = require('./validation');
const { sendEnquiryNotification } = require('./mailer');

const app = express();
const PORT = Number(process.env.PORT || 4000);
const siteRoot = path.resolve(__dirname, '../..');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.warn('WARNING: JWT_SECRET is missing or shorter than 32 characters. Set a strong secret before production.');
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(compression());
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    const allowed = (process.env.CORS_ORIGIN || '').split(',').map(v => v.trim()).filter(Boolean);
    if (!allowed.length || allowed.includes(origin)) return cb(null, true);
    return cb(new Error('CORS origin not allowed'));
  },
  methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false });
const enquiryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many enquiries from this address. Please try again later.' } });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false });
app.use('/api', apiLimiter);

function hashIp(ip) { return crypto.createHash('sha256').update(String(ip || '')).digest('hex'); }
function clean(value) { return typeof value === 'string' ? value.trim() : ''; }

app.get('/api/health', (req, res) => {
  const row = db.prepare('SELECT 1 AS ok').get();
  res.json({ status: row?.ok === 1 ? 'ok' : 'degraded', service: 'vectors-nova-api', time: new Date().toISOString() });
});

app.post('/api/enquiries', enquiryLimiter, async (req, res, next) => {
  try {
    const parsed = enquirySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please check the form fields and try again.', fields: parsed.error.flatten().fieldErrors });
    if (clean(parsed.data.website)) return res.status(200).json({ ok: true, message: 'Enquiry received.' });

    const data = parsed.data;
    const result = db.prepare(`INSERT INTO enquiries (name,email,company,service,deadline,budget,message,ip_hash,user_agent) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      data.name, data.email.toLowerCase(), data.company || null, data.service || null, data.deadline || null, data.budget || null, data.message,
      hashIp(req.ip), req.get('user-agent')?.slice(0, 500) || null
    );
    const enquiry = { id: Number(result.lastInsertRowid), ...data };
    try { await sendEnquiryNotification(enquiry); } catch (mailError) { console.error('Email notification failed:', mailError.message); }
    res.status(201).json({ ok: true, id: enquiry.id, message: 'Thanks — your project enquiry has been received.' });
  } catch (err) { next(err); }
});

app.post('/api/admin/login', loginLimiter, (req, res) => {
  const email = clean(req.body?.email).toLowerCase();
  const password = String(req.body?.password || '');
  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email);
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) return res.status(401).json({ error: 'Invalid email or password.' });
  db.prepare("UPDATE admins SET last_login_at = datetime('now') WHERE id = ?").run(admin.id);
  const token = jwt.sign({ sub: admin.id, email: admin.email }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, admin: { id: admin.id, email: admin.email } });
});

app.get('/api/admin/me', requireAuth, (req, res) => res.json({ admin: req.admin }));

app.get('/api/admin/enquiries', requireAuth, (req, res) => {
  const status = clean(req.query.status);
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;
  const where = status && ['new', 'in_progress', 'replied', 'closed', 'spam'].includes(status) ? 'WHERE status = ?' : '';
  const params = where ? [status] : [];
  const total = db.prepare(`SELECT COUNT(*) AS count FROM enquiries ${where}`).get(...params).count;
  const rows = db.prepare(`SELECT id,name,email,company,service,deadline,budget,message,status,source,created_at,updated_at FROM enquiries ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ data: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

app.patch('/api/admin/enquiries/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const parsed = statusSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id < 1 || !parsed.success) return res.status(400).json({ error: 'Invalid enquiry or status.' });
  const result = db.prepare("UPDATE enquiries SET status = ?, updated_at = datetime('now') WHERE id = ?").run(parsed.data.status, id);
  if (!result.changes) return res.status(404).json({ error: 'Enquiry not found.' });
  res.json({ ok: true });
});

app.get('/api/admin/stats', requireAuth, (req, res) => {
  const counts = db.prepare('SELECT status, COUNT(*) AS count FROM enquiries GROUP BY status').all();
  const total = db.prepare('SELECT COUNT(*) AS count FROM enquiries').get().count;
  res.json({ total, byStatus: Object.fromEntries(counts.map(x => [x.status, x.count])) });
});

// Serve the existing static website and the admin console.
app.use('/admin', express.static(path.join(siteRoot, 'backend/public/admin')));
app.use(express.static(siteRoot, { extensions: ['html'] }));

app.use((err, req, res, next) => {
  console.error(err);
  if (err.message === 'CORS origin not allowed') return res.status(403).json({ error: err.message });
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

app.listen(PORT, () => console.log(`Vectors Nova backend running at http://localhost:${PORT}`));
