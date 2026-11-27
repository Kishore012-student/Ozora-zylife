import { Router } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import {
  Product, Content, PharmacyEnquiry, EnquiryAudit, ProductReclassificationAudit,
  ACTIVE_CATEGORIES, PHARMACY_ENQUIRY_STATUSES, PACK_UNITS,
} from './models.js';
import { CONTENT_DEFAULTS } from './defaults.js';
import {
  assertEnquiryEncryptionSecret, sha256Hex, computeRequestFingerprint,
  encryptTokenEnvelope, decryptTokenEnvelope, generateReferenceCandidate,
} from './enquirySecurity.js';
import { streamRequirementPdf } from './pdfService.js';

export function createPharmacyRouter(requireAuth) {
  const r = Router();
  const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  /** Runs fn inside a MongoDB transaction when on a replica set; falls back cleanly on standalone MongoDB. */
  async function withOptionalTx(fn) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => fn(session));
    } catch (err) {
      if (err?.code === 20 || /replica set|mongos/i.test(err?.message || '')) {
        await fn(null);
      } else {
        throw err;
      }
    } finally {
      await session.endSession();
    }
  }

  const subHits = new Map();
  const dlHits = new Map();
  const checkLimit = (map, ip, max, windowMs) => {
    const now = Date.now();
    const list = (map.get(ip) || []).filter(t => now - t < windowMs);
    if (list.length >= max) return false;
    map.set(ip, [...list, now]);
    return true;
  };

  const toAdminListDto = doc => ({
    id: doc._id,
    referenceNo: doc.referenceNo,
    pharmacyName: doc.pharmacyName,
    city: doc.address?.city,
    state: doc.address?.state,
    phone: doc.phone,
    drugLicenseStatus: doc.drugLicenseStatus,
    itemCount: doc.items?.length || 0,
    totalQuantity: (doc.items || []).reduce((s, it) => s + (it.quantity || 0), 0),
    status: doc.status,
    isArchived: doc.isArchived,
    createdAt: doc.createdAt,
  });

  const toAdminDetailDto = (doc, audits = []) => ({
    id: doc._id,
    referenceNo: doc.referenceNo,
    pharmacyName: doc.pharmacyName,
    drugLicenseNo: doc.drugLicenseNo,
    drugLicenseStatus: doc.drugLicenseStatus,
    drugLicenseVerifiedBy: doc.drugLicenseVerifiedBy,
    drugLicenseVerifiedAt: doc.drugLicenseVerifiedAt,
    drugLicenseNotes: doc.drugLicenseNotes,
    gstin: doc.gstin,
    contactPerson: doc.contactPerson,
    phone: doc.phone,
    email: doc.email,
    address: doc.address,
    items: doc.items,
    generalNotes: doc.generalNotes,
    status: doc.status,
    internalNotes: doc.internalNotes,
    tokenRevokedAt: doc.tokenRevokedAt,
    downloadTokenExpiresAt: doc.downloadTokenExpiresAt,
    isArchived: doc.isArchived,
    archivedAt: doc.archivedAt,
    createdAt: doc.createdAt,
    audits,
  });

  /* ---------- Public: Submit Pharmacy Bulk Enquiry ---------- */
  r.post('/pharmacy-enquiries', wrap(async (req, res) => {
    assertEnquiryEncryptionSecret();
    if (req.body?.website) return res.status(201).json({ ok: true }); // honeypot

    const ip = req.ip || 'x';
    if (!checkLimit(subHits, ip, 5, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many submissions. Please try again later.' });
    }

    const idemKey = String(req.headers['idempotency-key'] || '').trim();
    if (!idemKey || idemKey.length < 16 || idemKey.length > 128) {
      return res.status(400).json({ error: 'Valid Idempotency-Key header is required' });
    }

    const body = req.body || {};
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length < 1 || rawItems.length > 30) {
      return res.status(400).json({ error: 'Enquiry must contain between 1 and 30 products' });
    }

    // Validate phone
    const rawDigits = String(body.phone || '').replace(/[^\d]/g, '');
    const mobileDigits = rawDigits.startsWith('91') ? rawDigits.slice(2) : rawDigits;
    if (mobileDigits.length !== 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
    }

    const pharmacyName = String(body.pharmacyName || '').trim();
    if (!pharmacyName || !/^[A-Za-z\s.,'-]+$/.test(pharmacyName)) {
      return res.status(400).json({ error: 'Pharmacy / Institution Name must contain letters only' });
    }

    const contactPerson = String(body.contactPerson || '').trim();
    if (!contactPerson || !/^[A-Za-z\s.,'-]+$/.test(contactPerson)) {
      return res.status(400).json({ error: 'Contact Person must contain letters only' });
    }

    const city = String(body.address?.city || '').trim();
    if (!city || !/^[A-Za-z\s.,'-]+$/.test(city)) {
      return res.status(400).json({ error: 'City must contain letters only' });
    }

    const state = String(body.address?.state || '').trim();
    if (!state || !/^[A-Za-z\s.,'-]+$/.test(state)) {
      return res.status(400).json({ error: 'State must contain letters only' });
    }

    const pincode = String(body.address?.pincode || '').trim();
    if (!pincode || !/^\d{6}$/.test(pincode)) {
      return res.status(400).json({ error: 'Please enter a valid 6-digit PIN code (numbers only)' });
    }

    const drugLicenseNo = String(body.drugLicenseNo || '').trim();
    if (drugLicenseNo && !/^\d+$/.test(drugLicenseNo)) {
      return res.status(400).json({ error: 'Drug License No. must contain numbers only' });
    }

    const fingerprint = computeRequestFingerprint(body);

    // Check existing idempotency record
    const existing = await PharmacyEnquiry.findOne({ idempotencyKey: idemKey });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return res.status(409).json({ error: 'Idempotency key reused with different request payload' });
      }
      if (existing.tokenRevokedAt || !existing.downloadTokenHash || !existing.encryptedDownloadToken) {
        return res.status(410).json({ error: 'Enquiry download access has been revoked' });
      }
      if (existing.downloadTokenExpiresAt && existing.downloadTokenExpiresAt <= new Date()) {
        return res.status(410).json({ error: 'Download token has expired' });
      }
      const recovered = decryptTokenEnvelope(existing.encryptedDownloadToken, existing.referenceNo, existing.idempotencyKey);
      return res.status(200).json({
        ok: true,
        referenceNo: existing.referenceNo,
        downloadToken: recovered,
        expiresAt: existing.downloadTokenExpiresAt,
      });
    }

    // Validate products against catalogue
    const productIds = [...new Set(rawItems.map(it => String(it.productId || '')))];
    const products = await Product.find({ _id: { $in: productIds }, status: 'published' }).lean();
    const productMap = new Map(products.map(p => [String(p._id), p]));

    const snapshotItems = [];
    for (const it of rawItems) {
      const p = productMap.get(String(it.productId));
      if (!p) return res.status(400).json({ error: 'One or more selected products are unavailable' });
      if (!ACTIVE_CATEGORIES.includes(p.category)) {
        return res.status(400).json({ error: `Product "${p.name}" is under category review and cannot be added` });
      }
      const qty = Number(it.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) {
        return res.status(400).json({ error: `Invalid quantity for "${p.name}". Must be a positive integer.` });
      }
      const packUnit = String(it.packUnit || '').trim();
      const packSize = String(it.packSize || '').trim();
      if (!PACK_UNITS.includes(packUnit) || !packSize) {
        return res.status(400).json({ error: `Valid packUnit and packSize are required for "${p.name}"` });
      }
      if (p.packConfigurations?.length) {
        const validPair = p.packConfigurations.some(c => c.packUnit === packUnit && c.packSize === packSize);
        if (!validPair) {
          return res.status(400).json({ error: `Incompatible packUnit/packSize combination for "${p.name}"` });
        }
      }

      snapshotItems.push({
        productId: p._id,
        productName: p.name,
        category: p.category,
        productCode: p.productCode || '',
        productForm: String(it.productForm || p.dosageForm || 'Other').trim(),
        strength: p.category === 'Allopathy' ? String(it.strength || '').trim() : '',
        potency: p.category === 'Homeopathy' ? String(it.potency || '').trim() : '',
        variant: p.category === 'Personal Care' ? String(it.variant || '').trim() : '',
        variantSize: p.category === 'Personal Care' ? String(it.variantSize || '').trim() : '',
        packUnit,
        packSize,
        quantity: qty,
        notes: String(it.notes || '').trim().slice(0, 500),
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 3600 * 1000);
    const recSecret = String(req.headers['x-recovery-secret'] || '').trim();
    const recoveryTokenHash = recSecret.length >= 32 ? sha256Hex(recSecret) : null;

    const MAX_REF_RETRIES = 5;
    for (let attempt = 1; attempt <= MAX_REF_RETRIES; attempt++) {
      const referenceNo = generateReferenceCandidate();
      const { envelope, keyVersion } = encryptTokenEnvelope(rawToken, referenceNo, idemKey);
      try {
        const doc = await PharmacyEnquiry.create({
          referenceNo,
          idempotencyKey: idemKey,
          requestFingerprint: fingerprint,
          recoveryTokenHash,
          pharmacyName: String(body.pharmacyName || '').trim(),
          drugLicenseNo,
          drugLicenseStatus: drugLicenseNo ? 'pending_verification' : 'not_provided',
          gstin: String(body.gstin || '').trim().toUpperCase(),
          contactPerson: String(body.contactPerson || '').trim(),
          phone: `+91 ${mobileDigits}`,
          email: String(body.email || '').trim().toLowerCase(),
          address: {
            street: String(body.address?.street || '').trim(),
            city: String(body.address?.city || '').trim(),
            state: String(body.address?.state || '').trim(),
            pincode: String(body.address?.pincode || '').trim(),
          },
          items: snapshotItems,
          generalNotes: String(body.generalNotes || '').trim(),
          downloadTokenHash: tokenHash,
          encryptedDownloadToken: envelope,
          encryptionKeyVersion: keyVersion,
          downloadTokenExpiresAt: expiresAt,
        });
        return res.status(201).json({
          ok: true,
          referenceNo: doc.referenceNo,
          downloadToken: rawToken,
          expiresAt: doc.downloadTokenExpiresAt,
        });
      } catch (err) {
        if (err.code === 11000 && err.keyPattern?.referenceNo && attempt < MAX_REF_RETRIES) continue;
        if (err.code === 11000 && err.keyPattern?.idempotencyKey) {
          const winner = await PharmacyEnquiry.findOne({ idempotencyKey: idemKey });
          if (winner && winner.requestFingerprint === fingerprint && !winner.tokenRevokedAt && winner.encryptedDownloadToken) {
            const recovered = decryptTokenEnvelope(winner.encryptedDownloadToken, winner.referenceNo, winner.idempotencyKey);
            return res.status(200).json({ ok: true, referenceNo: winner.referenceNo, downloadToken: recovered, expiresAt: winner.downloadTokenExpiresAt });
          }
          return res.status(409).json({ error: 'Idempotency conflict' });
        }
        throw err;
      }
    }
    return res.status(500).json({ error: 'Unable to allocate unique reference number' });
  }));

  /* ---------- Public: Refresh Recovery ---------- */
  r.post('/pharmacy-enquiries/recover', wrap(async (req, res) => {
    assertEnquiryEncryptionSecret();
    const idemKey = String(req.body?.idempotencyKey || '').trim();
    const recSecret = String(req.headers['x-recovery-secret'] || '').trim();
    if (!idemKey || recSecret.length < 32) return res.status(400).json({ error: 'Recovery credentials required' });

    const doc = await PharmacyEnquiry.findOne({ idempotencyKey: idemKey, recoveryTokenHash: sha256Hex(recSecret) });
    if (!doc) return res.status(404).json({ error: 'Enquiry not found or recovery unauthorized' });
    if (doc.tokenRevokedAt || !doc.encryptedDownloadToken) return res.status(410).json({ error: 'Access revoked' });
    if (doc.downloadTokenExpiresAt && doc.downloadTokenExpiresAt <= new Date()) return res.status(410).json({ error: 'Token expired' });

    const downloadToken = decryptTokenEnvelope(doc.encryptedDownloadToken, doc.referenceNo, doc.idempotencyKey);
    res.json({ ok: true, referenceNo: doc.referenceNo, downloadToken, expiresAt: doc.downloadTokenExpiresAt });
  }));

  /* ---------- Public: Header-Only PDF Download ---------- */
  r.get('/pharmacy-enquiries/:ref/pdf', wrap(async (req, res) => {
    const ip = req.ip || 'x';
    if (!checkLimit(dlHits, ip, 20, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many download requests' });
    }
    const rawToken = String(req.headers['x-download-token'] || '').trim();
    if (!rawToken || rawToken.length !== 64) {
      return res.status(401).json({ error: 'Valid X-Download-Token header required' });
    }
    const enquiry = await PharmacyEnquiry.findOne({
      referenceNo: req.params.ref,
      downloadTokenHash: sha256Hex(rawToken),
      tokenRevokedAt: null,
      downloadTokenExpiresAt: { $gt: new Date() },
      isArchived: false,
    }).lean();
    if (!enquiry) return res.status(403).json({ error: 'Invalid, expired, or revoked download token' });

    const settingsDoc = await Content.findOne({ key: 'settings' }).lean();
    const companyInfo = { ...CONTENT_DEFAULTS.settings, ...(settingsDoc?.data || {}) };
    return streamRequirementPdf(req, res, enquiry, companyInfo);
  }));

  /* ---------- Admin: List & Detail ---------- */
  r.get('/admin/pharmacy-enquiries', requireAuth, wrap(async (req, res) => {
    const filter = {};
    if (req.query.archived === '1') filter.isArchived = true;
    else filter.isArchived = false;
    if (req.query.status && PHARMACY_ENQUIRY_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const skip = Math.max(0, Number(req.query.skip) || 0);
    const docs = await PharmacyEnquiry.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
    res.json(docs.map(toAdminListDto));
  }));

  r.get('/admin/pharmacy-enquiries/:id', requireAuth, wrap(async (req, res) => {
    const doc = await PharmacyEnquiry.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ error: 'Enquiry not found' });
    const audits = await EnquiryAudit.find({ enquiryId: doc._id }).sort({ createdAt: -1 }).limit(50).populate('performedBy', 'name email').lean();
    res.json(toAdminDetailDto(doc, audits));
  }));

  r.get('/admin/pharmacy-enquiries/:id/pdf', requireAuth, wrap(async (req, res) => {
    const enquiry = await PharmacyEnquiry.findById(req.params.id).lean();
    if (!enquiry) return res.status(404).json({ error: 'Enquiry not found' });
    const settingsDoc = await Content.findOne({ key: 'settings' }).lean();
    const companyInfo = { ...CONTENT_DEFAULTS.settings, ...(settingsDoc?.data || {}) };
    return streamRequirementPdf(req, res, enquiry, companyInfo);
  }));

  /* ---------- Admin: Atomic Status, License, Revoke, Archive ---------- */
  r.put('/admin/pharmacy-enquiries/:id', requireAuth, wrap(async (req, res) => {
    const { status, internalNotes } = req.body || {};
    if (status !== undefined && !PHARMACY_ENQUIRY_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }
    let updated;
    await withOptionalTx(async (session) => {
      const opt = session ? { session } : {};
      const doc = await PharmacyEnquiry.findById(req.params.id, null, opt);
      if (!doc) throw Object.assign(new Error('Enquiry not found'), { statusCode: 404 });
      if (status && status !== doc.status) {
        await EnquiryAudit.create([{
          enquiryId: doc._id,
          action: 'status_change',
          performedBy: req.admin.id,
          previousValue: doc.status,
          newValue: status,
          txKey: crypto.randomUUID(),
        }], opt);
        doc.status = status;
      }
      if (typeof internalNotes === 'string' && internalNotes !== doc.internalNotes) {
        await EnquiryAudit.create([{
          enquiryId: doc._id,
          action: 'notes_updated',
          performedBy: req.admin.id,
          previousValue: '',
          newValue: 'Updated internal notes',
          txKey: crypto.randomUUID(),
        }], opt);
        doc.internalNotes = internalNotes.slice(0, 4000);
      }
      updated = await doc.save(opt);
    });
    res.json(toAdminDetailDto(updated));
  }));

  r.post('/admin/pharmacy-enquiries/:id/revoke-token', requireAuth, wrap(async (req, res) => {
    await withOptionalTx(async (session) => {
      const opt = session ? { session, new: true } : { new: true };
      const doc = await PharmacyEnquiry.findOneAndUpdate(
        { _id: req.params.id, tokenRevokedAt: null },
        { $set: { downloadTokenHash: null, encryptedDownloadToken: null, recoveryTokenHash: null, tokenRevokedAt: new Date() }, $inc: { tokenVersion: 1 } },
        opt
      );
      if (!doc) throw Object.assign(new Error('Enquiry not found or already revoked'), { statusCode: 404 });
      await EnquiryAudit.create([{
        enquiryId: doc._id,
        action: 'token_revoked',
        performedBy: req.admin.id,
        previousValue: 'active',
        newValue: 'revoked',
        txKey: crypto.randomUUID(),
      }], session ? { session } : {});
    });
    res.json({ ok: true });
  }));

  r.post('/admin/pharmacy-enquiries/:id/archive', requireAuth, wrap(async (req, res) => {
    await withOptionalTx(async (session) => {
      const opt = session ? { session, new: true } : { new: true };
      const doc = await PharmacyEnquiry.findOneAndUpdate(
        { _id: req.params.id, isArchived: false },
        { $set: { isArchived: true, archivedAt: new Date(), archivedBy: req.admin.id } },
        opt
      );
      if (!doc) throw Object.assign(new Error('Enquiry not found or already archived'), { statusCode: 404 });
      await EnquiryAudit.create([{
        enquiryId: doc._id,
        action: 'archived',
        performedBy: req.admin.id,
        previousValue: 'active',
        newValue: 'archived',
        txKey: crypto.randomUUID(),
      }], session ? { session } : {});
    });
    res.json({ ok: true });
  }));

  r.post('/admin/pharmacy-enquiries/:id/verify-license', requireAuth, wrap(async (req, res) => {
    await withOptionalTx(async (session) => {
      const opt = session ? { session } : {};
      const doc = await PharmacyEnquiry.findById(req.params.id, null, opt);
      if (!doc) throw Object.assign(new Error('Enquiry not found'), { statusCode: 404 });
      const prev = doc.drugLicenseStatus;
      doc.drugLicenseStatus = 'verified';
      doc.drugLicenseVerifiedBy = req.admin.id;
      doc.drugLicenseVerifiedAt = new Date();
      doc.drugLicenseNotes = String(req.body?.notes || '').slice(0, 500);
      await doc.save(opt);
      await EnquiryAudit.create([{
        enquiryId: doc._id,
        action: 'license_verified',
        performedBy: req.admin.id,
        previousValue: prev,
        newValue: 'verified',
        txKey: crypto.randomUUID(),
      }], opt);
    });
    res.json({ ok: true });
  }));

  r.post('/admin/pharmacy-enquiries/:id/reject-license', requireAuth, wrap(async (req, res) => {
    await withOptionalTx(async (session) => {
      const opt = session ? { session } : {};
      const doc = await PharmacyEnquiry.findById(req.params.id, null, opt);
      if (!doc) throw Object.assign(new Error('Enquiry not found'), { statusCode: 404 });
      const prev = doc.drugLicenseStatus;
      doc.drugLicenseStatus = 'rejected';
      doc.drugLicenseVerifiedBy = req.admin.id;
      doc.drugLicenseVerifiedAt = new Date();
      doc.drugLicenseNotes = String(req.body?.notes || 'Rejected by admin').slice(0, 500);
      await doc.save(opt);
      await EnquiryAudit.create([{
        enquiryId: doc._id,
        action: 'license_rejected',
        performedBy: req.admin.id,
        previousValue: prev,
        newValue: 'rejected',
        txKey: crypto.randomUUID(),
      }], opt);
    });
    res.json({ ok: true });
  }));

  /* ---------- Admin: Legacy Ayurveda Reclassification ---------- */
  r.get('/admin/products/legacy-ayurveda', requireAuth, wrap(async (req, res) => {
    const items = await Product.find({ category: 'Ayurveda' }).sort({ createdAt: -1 }).lean();
    res.json(items);
  }));

  r.post('/admin/products/:id/reclassify-ayurveda', requireAuth, wrap(async (req, res) => {
    const { toCategory, rationale, expectedVersion } = req.body || {};
    if (!ACTIVE_CATEGORIES.includes(toCategory)) {
      return res.status(400).json({ error: 'Target category must be Allopathy, Homeopathy, or Personal Care' });
    }
    if (!rationale || String(rationale).trim().length < 3) {
      return res.status(400).json({ error: 'Reclassification rationale is required' });
    }
    const session = await mongoose.startSession();
    let updated;
    await session.withTransaction(async () => {
      const filter = { _id: req.params.id, category: 'Ayurveda' };
      if (typeof expectedVersion === 'number') filter.__v = expectedVersion;
      updated = await Product.findOneAndUpdate(
        filter,
        { $set: { category: toCategory }, $inc: { __v: 1 } },
        { session, new: true }
      );
      if (!updated) throw Object.assign(new Error('Product not found, already reclassified, or version conflict'), { statusCode: 409 });
      await ProductReclassificationAudit.create([{
        auditRef: `RECLASS-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        productId: updated._id,
        fromCategory: 'Ayurveda',
        toCategory,
        performedBy: req.admin.id,
        rationale: String(rationale).trim().slice(0, 500),
        prevVersion: updated.__v - 1,
        newVersion: updated.__v,
      }], { session });
    });
    session.endSession();
    res.json({ ok: true, product: updated });
  }));

  return r;
}
