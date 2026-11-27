import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Product, Content, Admin, Credential, Enquiry, CATEGORIES, FORMS, ENQUIRY_TYPES } from './models.js';
import { CONTENT_DEFAULTS } from './defaults.js';
import { createPharmacyRouter } from './pharmacyRoutes.js';

const router = Router();
const JWT_SECRET = () => process.env.JWT_SECRET || 'change-this-secret-in-production';
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const pickFrom = fields => body => Object.fromEntries(fields.filter(k => body?.[k] !== undefined).map(k => [k, body[k]]));
const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ---------- auth ---------- */
// In-memory sliding window rate limiter for login attempts
const loginAttempts = new Map(); // tracks: { attempts: [timestamp, ...], lockUntil: timestamp }
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 mins window
const LOCKOUT_MS = 15 * 60 * 1000; // 15 mins lockout

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return String(forwarded).split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET());
    req.admin = decoded;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}
const isAdmin = req => {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) return false;
    return !!jwt.verify(h.slice(7).trim(), JWT_SECRET());
  } catch {
    return false;
  }
};

router.post('/auth/login', wrap(async (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  let record = loginAttempts.get(ip);
  if (!record) {
    record = { attempts: [], lockUntil: 0 };
    loginAttempts.set(ip, record);
  }

  // Check if IP is currently locked out
  if (record.lockUntil > now) {
    const waitMins = Math.ceil((record.lockUntil - now) / 60000);
    return res.status(429).json({
      error: `Too many failed attempts. Login is locked for this IP. Please try again after ${waitMins} minute${waitMins > 1 ? 's' : ''}.`
    });
  }

  // Clean up attempts older than WINDOW_MS
  record.attempts = (record.attempts || []).filter(t => now - t < WINDOW_MS);

  const { email = '', password = '' } = req.body || {};
  const cleanEmail = String(email).toLowerCase().trim();
  const cleanPassword = String(password);

  const admin = await Admin.findOne({ email: cleanEmail });
  const isMatch = admin && (await bcrypt.compare(cleanPassword, admin.passwordHash));

  if (!admin || !isMatch) {
    record.attempts.push(now);
    const failedCount = record.attempts.length;
    if (failedCount >= MAX_ATTEMPTS) {
      record.lockUntil = now + LOCKOUT_MS;
      record.attempts = [];
      return res.status(429).json({
        error: 'Too many failed login attempts. Access locked for 15 minutes.'
      });
    }
    const remaining = MAX_ATTEMPTS - failedCount;
    return res.status(401).json({
      error: `Invalid email or password. (${remaining} attempt${remaining > 1 ? 's' : ''} remaining)`
    });
  }

  // Login successful -> clear tracking for this IP
  loginAttempts.delete(ip);

  // Issue JWT valid for 7 days
  const token = jwt.sign(
    { id: admin._id, email: admin.email, name: admin.name },
    JWT_SECRET(),
    { expiresIn: '7d' }
  );

  res.json({
    token,
    admin: { email: admin.email, name: admin.name }
  });
}));

router.get('/auth/me', requireAuth, wrap(async (req, res) => {
  const admin = await Admin.findById(req.admin.id).select('email name').lean();
  if (!admin) return res.status(404).json({ error: 'Admin account not found' });
  res.json({ admin });
}));

router.put('/auth/profile', requireAuth, wrap(async (req, res) => {
  const { email = '', name = '', currentPassword = '' } = req.body || {};
  const cleanEmail = String(email).toLowerCase().trim();
  const cleanName = String(name).trim();

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }

  const admin = await Admin.findById(req.admin.id);
  if (!admin) return res.status(404).json({ error: 'Admin account not found' });

  // Require current password for security verification when changing email
  if (!currentPassword || !(await bcrypt.compare(String(currentPassword), admin.passwordHash))) {
    return res.status(400).json({ error: 'Current password is required and must be correct to update email' });
  }

  // Check if another admin already uses this email
  const existing = await Admin.findOne({ email: cleanEmail, _id: { $ne: admin._id } });
  if (existing) {
    return res.status(400).json({ error: 'This email is already in use by another account' });
  }

  admin.email = cleanEmail;
  if (cleanName) admin.name = cleanName;
  await admin.save();

  // Issue new refreshed token with updated email
  const token = jwt.sign(
    { id: admin._id, email: admin.email, name: admin.name },
    JWT_SECRET(),
    { expiresIn: '7d' }
  );

  res.json({
    ok: true,
    token,
    admin: { email: admin.email, name: admin.name }
  });
}));

router.post('/auth/password', requireAuth, wrap(async (req, res) => {
  const { current, next: nextPw } = req.body || {};
  const admin = await Admin.findById(req.admin.id);
  if (!admin || !(await bcrypt.compare(String(current || ''), admin.passwordHash))) return res.status(400).json({ error: 'Current password is incorrect' });
  if (!nextPw || String(nextPw).length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  admin.passwordHash = await bcrypt.hash(String(nextPw), 10); await admin.save();
  res.json({ ok: true });
}));

/* ---------- meta ---------- */
router.get('/meta', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
  res.json({ categories: CATEGORIES, forms: FORMS, enquiryTypes: ENQUIRY_TYPES });
});

/* ---------- products ---------- */
const pickProduct = pickFrom(['name', 'category', 'shortDescription', 'description', 'composition', 'dosageForm', 'packSize', 'availableStrengths', 'availablePotencies', 'availableVariantSizes', 'storage', 'prescription', 'images', 'featured', 'status', 'order']);

router.get('/products', wrap(async (req, res) => {
  const { category, featured, q } = req.query;
  const filter = {};
  const adminReq = req.query.all === '1' && isAdmin(req);
  if (!adminReq) {
    filter.status = 'published';
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  }
  if (category && CATEGORIES.includes(category)) filter.category = category;
  if (featured === '1') {
    filter.featured = true;
    return res.json(await Product.find(filter).sort({ order: 1, createdAt: -1 }).limit(5).lean());
  }
  if (q) filter.name = { $regex: escapeRe(q), $options: 'i' };
  res.json(await Product.find(filter).sort({ order: 1, createdAt: -1 }).lean());
}));
router.get('/products/:slug', wrap(async (req, res) => {
  const p = await Product.findOne({ slug: req.params.slug }).lean();
  if (!p || (p.status !== 'published' && !isAdmin(req))) return res.status(404).json({ error: 'Product not found' });
  const related = await Product.find({ category: p.category, _id: { $ne: p._id }, status: 'published' }).sort({ order: 1 }).limit(3).lean();
  res.json({ ...p, related });
}));
router.get('/admin/products/:id', requireAuth, wrap(async (req, res) => {
  const p = await Product.findById(req.params.id).lean();
  if (!p) return res.status(404).json({ error: 'Product not found' });
  res.json(p);
}));
router.post('/products', requireAuth, wrap(async (req, res) => {
  const data = pickProduct(req.body);
  if (data.featured) {
    const featuredCount = await Product.countDocuments({ featured: true });
    if (featuredCount >= 5) {
      return res.status(400).json({ error: 'Maximum 5 products can be featured on the home page. Please unfeature another product first.' });
    }
  }
  res.status(201).json(await Product.create(data));
}));
router.put('/products/:id', requireAuth, wrap(async (req, res) => {
  const p = await Product.findById(req.params.id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  const data = pickProduct(req.body);
  if (data.featured && !p.featured) {
    const featuredCount = await Product.countDocuments({ featured: true, _id: { $ne: p._id } });
    if (featuredCount >= 5) {
      return res.status(400).json({ error: 'Maximum 5 products can be featured on the home page. Please unfeature another product first.' });
    }
  }
  Object.assign(p, data); await p.save(); res.json(p);
}));
router.delete('/products/:id', requireAuth, wrap(async (req, res) => {
  const r = await Product.findByIdAndDelete(req.params.id);
  if (!r) return res.status(404).json({ error: 'Product not found' });
  res.json({ ok: true });
}));

/* ---------- certifications & licences ---------- */
const pickCred = pickFrom(['kind', 'title', 'number', 'issuedBy', 'validUntil', 'file', 'status', 'order']);
router.get('/credentials', wrap(async (req, res) => {
  const filter = req.query.all === '1' && isAdmin(req) ? {} : { status: 'published' };
  res.json(await Credential.find(filter).sort({ kind: 1, order: 1, createdAt: 1 }).lean());
}));
router.post('/credentials', requireAuth, wrap(async (req, res) => res.status(201).json(await Credential.create(pickCred(req.body)))));
router.put('/credentials/:id', requireAuth, wrap(async (req, res) => {
  const c = await Credential.findById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  Object.assign(c, pickCred(req.body)); await c.save(); res.json(c);
}));
router.delete('/credentials/:id', requireAuth, wrap(async (req, res) => {
  if (!(await Credential.findByIdAndDelete(req.params.id))) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));

/* ---------- enquiries ---------- */
const hits = new Map(); // simple per-IP rate limit for the public form
router.post('/enquiries', wrap(async (req, res) => {
  const ip = req.ip || 'x', now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (list.length >= 8) return res.status(429).json({ error: 'Too many enquiries. Please try again later or call us directly.' });
  hits.set(ip, [...list, now]);
  const body = pickFrom(['name', 'phone', 'email', 'business', 'type', 'product', 'message'])(req.body);
  if (req.body?.website) return res.status(201).json({ ok: true }); // honeypot
  if (body.phone) {
    const rawDigits = body.phone.replace(/[^\d]/g, '');
    const mobileDigits = rawDigits.startsWith('91') ? rawDigits.slice(2) : rawDigits;
    if (mobileDigits.length !== 10) return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
    body.phone = `+91 ${mobileDigits}`;
  }
  const e = await Enquiry.create(body);
  res.status(201).json({ ok: true, id: e._id });
}));
router.get('/enquiries', requireAuth, wrap(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  res.json(await Enquiry.find(filter).sort({ createdAt: -1 }).limit(500).lean());
}));
router.put('/enquiries/:id', requireAuth, wrap(async (req, res) => {
  const e = await Enquiry.findById(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  Object.assign(e, pickFrom(['status', 'notes'])(req.body)); await e.save(); res.json(e);
}));
router.delete('/enquiries/:id', requireAuth, wrap(async (req, res) => {
  if (!(await Enquiry.findByIdAndDelete(req.params.id))) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));

/* ---------- page content ---------- */
const CONTENT_KEYS = Object.keys(CONTENT_DEFAULTS);
router.get('/content', wrap(async (req, res) => { // all pages in one call (used on boot)
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  const docs = await Content.find({ key: { $in: CONTENT_KEYS } }).lean();
  res.json(Object.fromEntries(CONTENT_KEYS.map(k => [k, { ...CONTENT_DEFAULTS[k], ...(docs.find(d => d.key === k)?.data || {}) }])));
}));
router.get('/content/:key', wrap(async (req, res) => {
  if (!CONTENT_KEYS.includes(req.params.key)) return res.status(404).json({ error: 'Unknown page' });
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  const doc = await Content.findOne({ key: req.params.key }).lean();
  res.json({ ...CONTENT_DEFAULTS[req.params.key], ...(doc?.data || {}), _updatedAt: doc?.updatedAt });
}));
router.put('/content/:key', requireAuth, wrap(async (req, res) => {
  if (!CONTENT_KEYS.includes(req.params.key)) return res.status(404).json({ error: 'Unknown page' });
  const { _updatedAt, ...data } = req.body || {};
  const doc = await Content.findOneAndUpdate({ key: req.params.key }, { data }, { new: true, upsert: true });
  res.json({ ...doc.data, _updatedAt: doc.updatedAt });
}));
router.post('/content/:key/reset', requireAuth, wrap(async (req, res) => {
  if (!CONTENT_KEYS.includes(req.params.key)) return res.status(404).json({ error: 'Unknown page' });
  const doc = await Content.findOneAndUpdate({ key: req.params.key }, { data: CONTENT_DEFAULTS[req.params.key] }, { new: true, upsert: true });
  res.json({ ...doc.data, _updatedAt: doc.updatedAt });
}));

/* ---------- dashboard stats ---------- */
router.get('/stats', requireAuth, wrap(async (req, res) => {
  const [total, published, featured, byCat, newEnq, totalEnq, creds, recentEnq] = await Promise.all([
    Product.countDocuments(), Product.countDocuments({ status: 'published' }), Product.countDocuments({ featured: true }),
    Product.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Enquiry.countDocuments({ status: 'new' }), Enquiry.countDocuments(), Credential.countDocuments(),
    Enquiry.find().sort({ createdAt: -1 }).limit(5).select('name type product status createdAt').lean(),
  ]);
  res.json({ total, published, drafts: total - published, featured, byCategory: byCat, newEnquiries: newEnq, enquiries: totalEnq, credentials: creds, recentEnquiries: recentEnq });
}));

/* ---------- file upload (Cloudinary Cloud Storage with Local Fallback) ---------- */
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Configure Cloudinary if credentials are provided in env
const useCloudinary = Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
if (useCloudinary) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // allow up to 15MB input for compression
  fileFilter: (req, file, cb) => cb(/^(image\/(png|jpe?g|webp|gif|avif)|application\/pdf)$/.test(file.mimetype) ? null : new Error('Only image or PDF files are allowed'), true),
});

/* Product packshots are shown inside 1:1 cards, so a wide or tall upload used
   to get cropped by object-fit. With fit=square the image is rotated upright,
   fitted inside a square canvas at its own resolution (never upscaled) and
   padded transparently — the card then shows the whole pack, whatever the
   source ratio is. Other uploads keep the old 2000px-inside behaviour. */
const SQUARE_MAX = 1200;

async function toWebp(buffer, { square = false } = {}) {
  const { data, info } = await sharp(buffer).rotate().toBuffer({ resolveWithObject: true });
  const pipeline = square
    ? sharp(data).resize({
        width: Math.min(SQUARE_MAX, Math.max(info.width, info.height)),
        height: Math.min(SQUARE_MAX, Math.max(info.width, info.height)),
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 0 },
      })
    : sharp(data).resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true });
  return pipeline.webp({ quality: 82, effort: 4 }).toBuffer();
}

router.post('/upload', requireAuth, upload.single('file'), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file received' });

  const isPdf = req.file.mimetype === 'application/pdf';
  const square = req.body?.fit === 'square';
  const baseName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  // If Cloudinary is configured, upload directly to Cloudinary cloud
  if (useCloudinary) {
    let uploadBuffer = req.file.buffer;
    let resourceType = isPdf ? 'raw' : 'image';
    let format = isPdf ? 'pdf' : 'webp';

    if (!isPdf) uploadBuffer = await toWebp(req.file.buffer, { square });

    const uploadPromise = new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'ozora',
          public_id: baseName,
          resource_type: resourceType,
          format: format,
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      );
      stream.end(uploadBuffer);
    });

    const result = await uploadPromise;
    return res.status(201).json({ url: result.secure_url, type: isPdf ? 'application/pdf' : 'image/webp' });
  }

  // Fallback to local server disk storage if Cloudinary env is not set
  if (isPdf) {
    const filename = `${baseName}.pdf`;
    const targetPath = path.join(UPLOAD_DIR, filename);
    await fs.promises.writeFile(targetPath, req.file.buffer);
    return res.status(201).json({ url: `uploads/${filename}`, type: 'application/pdf' });
  }

  // Compress and convert all images to optimized WebP locally
  const filename = `${baseName}.webp`;
  const targetPath = path.join(UPLOAD_DIR, filename);

  await fs.promises.writeFile(targetPath, await toWebp(req.file.buffer, { square }));

  res.status(201).json({ url: `uploads/${filename}`, type: 'image/webp' });
}));

router.use(createPharmacyRouter(requireAuth));

export default router;
