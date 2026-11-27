import crypto from 'node:crypto';

const getRawSecret = () => process.env.ENQUIRY_ENCRYPTION_SECRET || '';
const getActiveVersion = () => process.env.ACTIVE_ENQUIRY_KEY_VERSION || 'v1';

/** Fail-fast key check: must be called at server startup. */
export function assertEnquiryEncryptionSecret() {
  const raw = getRawSecret();
  if (!raw || Buffer.byteLength(raw, 'utf8') < 32) {
    throw new Error('FATAL: ENQUIRY_ENCRYPTION_SECRET must be set and at least 32 bytes.');
  }
}

function getEncryptionKey(version = getActiveVersion()) {
  const keyMap = process.env.ENQUIRY_ENCRYPTION_KEYS;
  let secret = getRawSecret();
  if (keyMap) {
    const entries = Object.fromEntries(keyMap.split(',').map(p => p.split(':').map(s => s.trim())));
    if (entries[version]) secret = entries[version];
  }
  return Buffer.from(crypto.hkdfSync('sha256', secret, `ozaro-zylife-enc-salt-${version}`, `enquiry-token-envelope-${version}`, 32));
}

function getFingerprintKey() {
  return Buffer.from(crypto.hkdfSync('sha256', getRawSecret(), 'ozaro-zylife-fp-salt-v1', 'enquiry-canonical-fingerprint-v1', 32));
}

export function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

const norm = v => String(v ?? '').trim().normalize('NFC');

/** Canonical HMAC-SHA256 fingerprint covering all business & item fields. */
export function computeRequestFingerprint(body) {
  const items = (Array.isArray(body?.items) ? body.items : []).map(it => ({
    productId: norm(it.productId),
    productForm: norm(it.productForm),
    strength: norm(it.strength),
    potency: norm(it.potency),
    variant: norm(it.variant),
    variantSize: norm(it.variantSize),
    packUnit: norm(it.packUnit),
    packSize: norm(it.packSize),
    quantity: Number(it.quantity),
    notes: norm(it.notes),
  }));

  items.sort((a, b) =>
    a.productId.localeCompare(b.productId) ||
    a.productForm.localeCompare(b.productForm) ||
    a.strength.localeCompare(b.strength) ||
    a.potency.localeCompare(b.potency) ||
    a.variant.localeCompare(b.variant) ||
    a.variantSize.localeCompare(b.variantSize) ||
    a.packUnit.localeCompare(b.packUnit) ||
    a.packSize.localeCompare(b.packSize) ||
    (a.quantity - b.quantity) ||
    a.notes.localeCompare(b.notes)
  );

  const canonical = {
    pharmacyName: norm(body?.pharmacyName),
    drugLicenseNo: norm(body?.drugLicenseNo),
    gstin: norm(body?.gstin).toUpperCase(),
    contactPerson: norm(body?.contactPerson),
    phone: norm(body?.phone),
    email: norm(body?.email).toLowerCase(),
    address: {
      street: norm(body?.address?.street),
      city: norm(body?.address?.city),
      state: norm(body?.address?.state),
      pincode: norm(body?.address?.pincode),
    },
    generalNotes: norm(body?.generalNotes),
    items,
  };

  return crypto.createHmac('sha256', getFingerprintKey()).update(JSON.stringify(canonical)).digest('hex');
}

/** AES-256-GCM envelope encryption bound to enquiry identity via AAD. */
export function encryptTokenEnvelope(rawToken, referenceNo, idempotencyKey) {
  const ver = getActiveVersion();
  const key = getEncryptionKey(ver);
  const iv = crypto.randomBytes(12);
  const aad = Buffer.from(`${referenceNo}:${idempotencyKey}`, 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  let enc = cipher.update(rawToken, 'utf8', 'hex');
  enc += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');
  return {
    envelope: `${ver}:${iv.toString('hex')}:${tag}:${enc}`,
    keyVersion: ver,
  };
}

export function decryptTokenEnvelope(envelopeStr, referenceNo, idempotencyKey) {
  const [version, ivHex, tagHex, encHex] = String(envelopeStr || '').split(':');
  if (!version || !ivHex || !tagHex || !encHex) throw new Error('Malformed token envelope');
  const key = getEncryptionKey(version);
  const aad = Buffer.from(`${referenceNo}:${idempotencyKey}`, 'utf8');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAAD(aad);
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  let dec = decipher.update(encHex, 'hex', 'utf8');
  dec += decipher.final('utf8');
  return dec;
}

/** IST-dated unique reference candidate (OZ-REQ-YYYYMM-XXXXXX). */
export function generateReferenceCandidate() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const ym = `${ist.getUTCFullYear()}${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `OZ-REQ-${ym}-${suffix}`;
}
