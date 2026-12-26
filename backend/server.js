import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const siteUrl = process.env.SITE_URL || `http://localhost:${port}`;
const dbPath = path.resolve(process.env.DB_PATH || './data/vectors-nova.sqlite');
const trustProxy = process.env.TRUST_PROXY === '1';

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  service TEXT,
  deadline TEXT,
  budget TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_progress','completed','archived')),
  source TEXT NOT NULL DEFAULT 'website',
  ip_hash TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON inquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  inquiry_id INTEGER,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(inquiry_id) REFERENCES inquiries(id) ON DELETE SET NULL
);
`);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', trustProxy);
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: false, limit: '32kb' }));

const globalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 200, standardHeaders: 'draft-8', legacyHeaders: false });
const contactLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many enquiries. Please try again later.' } });
app.use('/api', globalLimiter);
// Lock out repeated wrong admin passwords (successful requests are not counted).
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401 });
app.use(['/admin', '/api/admin'], loginLimiter);

const services = ['Logo & Brand Identity','Posters','Banners','Mockups','Typography','Social Media','Business Cards','Websites','Custom project'];
const budgets = ['Under ₹5,000','₹5,000–₹15,000','₹15,000–₹30,000','₹30,000+','Prefer to discuss'];
const inquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  company: z.string().trim().max(150).optional().default(''),
  service: z.string().trim().max(80).optional().default(''),
  deadline: z.string().trim().max(100).optional().default(''),
  budget: z.string().trim().max(60).optional().default(''),
  message: z.string().trim().min(10).max(5000),
  _website: z.string().max(200).optional().default('')
}).superRefine((v, ctx) => {
  if (v.service && !services.includes(v.service)) ctx.addIssue({ code: 'custom', path: ['service'], message: 'Invalid service.' });
  if (v.budget && !budgets.includes(v.budget)) ctx.addIssue({ code: 'custom', path: ['budget'], message: 'Invalid budget.' });
});

function sameOrigin(req) {
  const origin = req.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(siteUrl).origin; } catch { return false; }
}
function clientIp(req) { return req.ip || req.socket.remoteAddress || 'unknown'; }
function hashIp(ip) { return crypto.createHash('sha256').update(`${ip}|${process.env.ADMIN_PASSWORD || 'vectors-nova'}`).digest('hex'); }
// A leading apostrophe stops Excel treating visitor text as a formula.
function escapeCsv(value) {
  let v = String(value ?? '');
  if (/^\s*[=+\-@]|^[\t\r]/.test(v)) v = `'${v}`;
  return `"${v.replaceAll('"', '""')}"`;
}
function safeEqual(a, b) {
  const hash = x => crypto.createHash('sha256').update(x).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}
function adminAuth(req, res, next) {
  const header = req.get('authorization') || '';
  if (!header.startsWith('Basic ')) return res.status(401).set('WWW-Authenticate', 'Basic realm="Vectors Nova Admin"').json({ error: 'Authentication required.' });
  let decoded = '';
  try { decoded = Buffer.from(header.slice(6), 'base64').toString('utf8'); } catch {}
  const idx = decoded.indexOf(':');
  const user = idx >= 0 ? decoded.slice(0, idx) : '';
  const pass = idx >= 0 ? decoded.slice(idx + 1) : '';
  const expected = process.env.ADMIN_PASSWORD || '';
  const userOk = safeEqual(user, process.env.ADMIN_USERNAME || '');
  const passOk = safeEqual(pass, expected);
  const valid = userOk && passOk && !expected.startsWith('change-this');
  if (!valid || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16) return res.status(401).set('WWW-Authenticate', 'Basic realm="Vectors Nova Admin"').json({ error: 'Invalid credentials.' });
  next();
}
function audit(action, inquiryId, details = '') {
  db.prepare('INSERT INTO audit_log(action, inquiry_id, details) VALUES(?,?,?)').run(action, inquiryId ?? null, details);
}

let transporter = null;
if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE).toLowerCase() === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}
async function notifyByEmail(inquiry) {
  if (!transporter || !process.env.MAIL_TO) return { sent: false, reason: 'SMTP not configured' };
  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: process.env.MAIL_TO,
    replyTo: inquiry.email,
    subject: `New Vectors Nova enquiry #${inquiry.id} — ${inquiry.service || 'General'}`,
    text: [
      `New project enquiry #${inquiry.id}`,
      `Name: ${inquiry.name}`,
      `Email: ${inquiry.email}`,
      `Company: ${inquiry.company || '—'}`,
      `Service: ${inquiry.service || '—'}`,
      `Deadline: ${inquiry.deadline || '—'}`,
      `Budget: ${inquiry.budget || '—'}`,
      '', inquiry.message
    ].join('\n')
  });
  return { sent: true };
}

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'vectors-nova-backend', time: new Date().toISOString() }));

app.post('/api/contact', contactLimiter, async (req, res) => {
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Invalid request origin.' });
  const parsed = inquirySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please check the highlighted fields and try again.', fields: parsed.error.flatten().fieldErrors });
  const data = parsed.data;
  // Honeypot: silently accept bot submissions without storing them.
  if (data._website) return res.status(201).json({ ok: true, message: 'Thank you. Your enquiry has been received.' });

  const stmt = db.prepare(`INSERT INTO inquiries(name,email,company,service,deadline,budget,message,ip_hash,user_agent) VALUES(?,?,?,?,?,?,?,?,?)`);
  const result = stmt.run(data.name, data.email, data.company, data.service, data.deadline, data.budget, data.message, hashIp(clientIp(req)), (req.get('user-agent') || '').slice(0, 500));
  const inquiry = db.prepare('SELECT id,name,email,company,service,deadline,budget,message,status,source,created_at,updated_at FROM inquiries WHERE id=?').get(result.lastInsertRowid);
  audit('inquiry_created', inquiry.id, `source=${inquiry.source}`);

  let emailNotice = { sent: false };
  try { emailNotice = await notifyByEmail(inquiry); } catch (err) { console.error('SMTP notification failed:', err.message); }
  res.status(201).json({ ok: true, inquiryId: inquiry.id, message: 'Thank you. Your project enquiry has been received.', notification: emailNotice.sent ? 'email_sent' : 'stored' });
});

app.get('/api/admin/inquiries', adminAuth, (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
  const offset = Math.max(Number(req.query.offset || 0), 0);
  const status = req.query.status;
  const rows = status ? db.prepare('SELECT id,name,email,company,service,deadline,budget,message,status,source,created_at,updated_at FROM inquiries WHERE status=? ORDER BY id DESC LIMIT ? OFFSET ?').all(status, limit, offset)
    : db.prepare('SELECT id,name,email,company,service,deadline,budget,message,status,source,created_at,updated_at FROM inquiries ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, offset);
  const total = status ? db.prepare('SELECT COUNT(*) AS n FROM inquiries WHERE status=?').get(status).n : db.prepare('SELECT COUNT(*) AS n FROM inquiries').get().n;
  res.json({ data: rows, total, limit, offset });
});

app.patch('/api/admin/inquiries/:id', adminAuth, (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!Number.isInteger(id) || !['new','in_progress','completed','archived'].includes(status)) return res.status(400).json({ error: 'Invalid inquiry or status.' });
  const result = db.prepare("UPDATE inquiries SET status=?, updated_at=datetime('now') WHERE id=?").run(status, id);
  if (!result.changes) return res.status(404).json({ error: 'Inquiry not found.' });
  audit('status_changed', id, `status=${status}`);
  res.json({ ok: true });
});

app.get('/api/admin/export.csv', adminAuth, (req, res) => {
  const rows = db.prepare('SELECT id,name,email,company,service,deadline,budget,message,status,source,created_at,updated_at FROM inquiries ORDER BY id DESC').all();
  const headers = ['id','name','email','company','service','deadline','budget','message','status','source','created_at','updated_at'];
  const csv = [headers.join(','), ...rows.map(r => headers.map(h => escapeCsv(r[h])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="vectors-nova-inquiries.csv"');
  res.send(csv);
});

app.get('/admin/admin.js', adminAuth, (req, res) => res.sendFile(path.join(root, 'public/admin/admin.js')));
app.get('/admin', adminAuth, (req, res) => res.sendFile(path.join(root, 'public/admin/index.html')));
// Serve only public files. Never expose the project root (database, source code, configuration).
const staticOptions = { maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0 };
for (const dir of ['assets', 'css', 'js']) app.use(`/${dir}`, express.static(path.join(root, dir), staticOptions));
const publicFiles = new Map([['/', 'index.html'], ['/robots.txt', 'robots.txt'], ['/sitemap.xml', 'sitemap.xml']]);
for (const file of fs.readdirSync(root).filter(name => name.endsWith('.html'))) {
  publicFiles.set(`/${file}`, file);
  publicFiles.set(`/${file.slice(0, -5)}`, file);
}
app.get([...publicFiles.keys()], (req, res, next) => {
  const file = publicFiles.get(req.path);
  return file ? res.sendFile(path.join(root, file), staticOptions) : next();
});
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint not found.' });
  res.status(404).sendFile(path.join(root, '404.html'));
});

app.listen(port, host, () => console.log(`Vectors Nova backend running at ${siteUrl}`));
