import mongoose from 'mongoose';

const slugify = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export const ACTIVE_CATEGORIES = ['Allopathy', 'Homeopathy', 'Personal Care'];
export const CATEGORIES = ['Allopathy', 'Homeopathy', 'Personal Care', 'Ayurveda'];
export const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Ointment', 'Injection', 'Drops', 'Dilution', 'Mother Tincture', 'Trituration Tablet', 'Globules', 'Oil', 'Powder', 'Soap', 'Shampoo', 'Cream', 'Lotion', 'Face Wash', 'Gel', 'Serum', 'Other'];
export const ENQUIRY_TYPES = ['Product enquiry', 'Pharmacy or bulk supply', 'General question'];
export const PHARMACY_ENQUIRY_STATUSES = ['new', 'under_review', 'quoted', 'contacted', 'closed'];
export const DRUG_LICENSE_STATUSES = ['not_provided', 'pending_verification', 'verified', 'rejected'];
export const PACK_UNITS = ['Strip', 'Box / Carton', 'Bottle', 'Blister Pack', 'Vial / Ampoule', 'Tube', 'Jar', 'Bar / Piece', 'Unit / Nos'];

/* ---------- Product ---------- */
const packConfigSchema = new mongoose.Schema({
  packUnit: { type: String, enum: PACK_UNITS, required: true },
  packSize: { type: String, required: true, trim: true, maxlength: 60 },
}, { _id: false });

const productSchema = new mongoose.Schema({
  name:                  { type: String, required: true, trim: true, maxlength: 140 },
  slug:                  { type: String, unique: true, index: true },
  productCode:           { type: String, trim: true, default: '', maxlength: 50 },
  category:              { type: String, enum: CATEGORIES, required: true },
  shortDescription:      { type: String, trim: true, default: '', maxlength: 400 },
  description:           { type: String, trim: true, default: '', maxlength: 4000 },
  composition:           { type: String, trim: true, default: '', maxlength: 800 },
  dosageForm:            { type: String, enum: FORMS, default: 'Tablet' },
  packSize:              { type: String, trim: true, default: '', maxlength: 100 },
  availableDosageForms:  { type: [String], default: [] },
  availableProductForms: { type: [String], default: [] },
  availableStrengths:    { type: [String], default: [] },
  availablePotencies:    { type: [String], default: [] },
  availableVariants:     { type: [String], default: [] },
  availableVariantSizes: { type: [String], default: [] },
  packConfigurations:    { type: [packConfigSchema], default: [] },
  storage:               { type: String, trim: true, default: '', maxlength: 200 },
  prescription:          { type: String, enum: ['Required', 'Not required'], default: 'Required' },
  images:                { type: [String], default: [] },
  featured:              { type: Boolean, default: false },
  status:                { type: String, enum: ['published', 'draft'], default: 'published' },
  order:                 { type: Number, default: 0 },
}, { timestamps: true });

productSchema.pre('validate', async function () {
  if (!this.isModified('name') && this.slug) return;
  const base = slugify(this.name) || 'product';
  let slug = base, n = 1;
  while (await mongoose.models.Product.exists({ slug, _id: { $ne: this._id } })) slug = `${base}-${++n}`;
  this.slug = slug;
});
export const Product = mongoose.model('Product', productSchema);

/* ---------- Certifications & licences ---------- */
const credentialSchema = new mongoose.Schema({
  kind:       { type: String, enum: ['certificate', 'licence'], required: true },
  title:      { type: String, required: true, trim: true },   // certificate name / licence type
  number:     { type: String, trim: true, default: '' },      // licence number
  issuedBy:   { type: String, trim: true, default: '' },
  validUntil: { type: String, trim: true, default: '' },
  file:       { type: String, default: '' },                  // image or PDF path
  status:     { type: String, enum: ['published', 'draft'], default: 'published' },
  order:      { type: Number, default: 0 },
}, { timestamps: true });
export const Credential = mongoose.model('Credential', credentialSchema);

/* ---------- Enquiries ---------- */
const enquirySchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true, maxlength: 120 },
  phone:    { type: String, required: true, trim: true, maxlength: 30 },
  email:    { type: String, required: true, trim: true, lowercase: true, maxlength: 160, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  business: { type: String, trim: true, default: '', maxlength: 160 },
  type:     { type: String, enum: ENQUIRY_TYPES, required: true },
  product:  { type: String, trim: true, default: '', maxlength: 160 },
  message:  { type: String, required: true, trim: true, maxlength: 4000 },
  status:   { type: String, enum: ['new', 'contacted', 'closed'], default: 'new' },
  notes:    { type: String, default: '' },
}, { timestamps: true });
export const Enquiry = mongoose.model('Enquiry', enquirySchema);

/* ---------- Editable page content (one document per key) ---------- */
const contentSchema = new mongoose.Schema({
  key:  { type: String, required: true, unique: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true, minimize: false });
export const Content = mongoose.model('Content', contentSchema);

/* ---------- Admin users ---------- */
const adminSchema = new mongoose.Schema({
  email:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  name:         { type: String, default: 'Admin' },
  passwordHash: { type: String, required: true },
}, { timestamps: true });
export const Admin = mongoose.model('Admin', adminSchema);


/* ---------- Pharmacy Bulk Enquiries ---------- */
const requirementItemSnapshotSchema = new mongoose.Schema({
  productId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
  productName: { type: String, required: true, trim: true, maxlength: 140, immutable: true },
  category:    { type: String, enum: ACTIVE_CATEGORIES, required: true, immutable: true },
  productCode: { type: String, trim: true, default: '', maxlength: 50, immutable: true },
  productForm: { type: String, required: true, trim: true, maxlength: 60, immutable: true },
  strength:    { type: String, trim: true, default: '', maxlength: 80, immutable: true },
  potency:     { type: String, trim: true, default: '', maxlength: 80, immutable: true },
  variant:     { type: String, trim: true, default: '', maxlength: 80, immutable: true },
  variantSize: { type: String, trim: true, default: '', maxlength: 80, immutable: true },
  packUnit:    { type: String, enum: PACK_UNITS, required: true, immutable: true },
  packSize:    { type: String, required: true, trim: true, maxlength: 60, immutable: true },
  quantity:    { type: Number, required: true, min: 1, max: 1000000, immutable: true },
  notes:       { type: String, trim: true, default: '', maxlength: 500, immutable: true },
}, { _id: true });

const pharmacyEnquirySchema = new mongoose.Schema({
  referenceNo:            { type: String, required: true, immutable: true },
  idempotencyKey:         { type: String, required: true, immutable: true },
  requestFingerprint:     { type: String, required: true, immutable: true },
  recoveryTokenHash:      { type: String, default: null },
  pharmacyName:           { type: String, required: true, trim: true, maxlength: 160, immutable: true },
  drugLicenseNo:          { type: String, trim: true, default: '', maxlength: 100, immutable: true },
  drugLicenseStatus:      { type: String, enum: DRUG_LICENSE_STATUSES, default: 'not_provided' },
  drugLicenseVerifiedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  drugLicenseVerifiedAt:  { type: Date, default: null },
  drugLicenseNotes:       { type: String, default: '', maxlength: 500 },
  gstin:                  { type: String, trim: true, default: '', maxlength: 20, immutable: true },
  contactPerson:          { type: String, required: true, trim: true, maxlength: 120, immutable: true },
  phone:                  { type: String, required: true, trim: true, maxlength: 30, immutable: true },
  email:                  { type: String, required: true, trim: true, lowercase: true, maxlength: 160, immutable: true },
  address: {
    street:               { type: String, required: true, trim: true, maxlength: 250, immutable: true },
    city:                 { type: String, required: true, trim: true, maxlength: 100, immutable: true },
    state:                { type: String, required: true, trim: true, maxlength: 100, immutable: true },
    pincode:              { type: String, required: true, trim: true, maxlength: 12, immutable: true },
  },
  items:                  { type: [requirementItemSnapshotSchema], validate: [a => a.length >= 1 && a.length <= 30, 'Items must be between 1 and 30'], immutable: true },
  generalNotes:           { type: String, trim: true, default: '', maxlength: 1000, immutable: true },
  status:                 { type: String, enum: PHARMACY_ENQUIRY_STATUSES, default: 'new' },
  internalNotes:          { type: String, default: '', maxlength: 4000 },
  downloadTokenHash:      { type: String, default: null },
  encryptedDownloadToken: { type: String, default: null },
  encryptionKeyVersion:   { type: String, default: 'v1' },
  downloadTokenExpiresAt: { type: Date, default: null },
  tokenRevokedAt:         { type: Date, default: null },
  tokenVersion:           { type: Number, default: 1 },
  isArchived:             { type: Boolean, default: false },
  archivedAt:             { type: Date, default: null },
  archivedBy:             { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
}, { timestamps: true });

pharmacyEnquirySchema.index({ referenceNo: 1 }, { unique: true });
pharmacyEnquirySchema.index({ idempotencyKey: 1 }, { unique: true });
pharmacyEnquirySchema.index({ downloadTokenHash: 1 });
pharmacyEnquirySchema.index({ status: 1, createdAt: -1 });
pharmacyEnquirySchema.index({ isArchived: 1, createdAt: -1 });
export const PharmacyEnquiry = mongoose.model('PharmacyEnquiry', pharmacyEnquirySchema);

/* ---------- Enquiry Audit Trail ---------- */
const enquiryAuditSchema = new mongoose.Schema({
  enquiryId:     { type: mongoose.Schema.Types.ObjectId, ref: 'PharmacyEnquiry', required: true },
  action:        { type: String, enum: ['status_change', 'notes_updated', 'token_revoked', 'archived', 'license_verified', 'license_rejected'], required: true },
  performedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  previousValue: { type: String, default: '' },
  newValue:      { type: String, default: '' },
  txKey:         { type: String, required: true },
}, { timestamps: true });

enquiryAuditSchema.index({ enquiryId: 1, createdAt: -1 });
enquiryAuditSchema.index({ txKey: 1 }, { unique: true });
export const EnquiryAudit = mongoose.model('EnquiryAudit', enquiryAuditSchema);

/* ---------- Product Reclassification Audit ---------- */
const productReclassificationAuditSchema = new mongoose.Schema({
  auditRef:    { type: String, required: true },
  productId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  fromCategory:{ type: String, required: true },
  toCategory:  { type: String, enum: ACTIVE_CATEGORIES, required: true },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  performedAt: { type: Date, default: Date.now },
  rationale:   { type: String, required: true, trim: true, maxlength: 500 },
  prevVersion: { type: Number, required: true },
  newVersion:  { type: Number, required: true },
});

productReclassificationAuditSchema.index({ productId: 1, performedAt: -1 });
productReclassificationAuditSchema.index({ auditRef: 1 }, { unique: true });
export const ProductReclassificationAudit = mongoose.model('ProductReclassificationAudit', productReclassificationAuditSchema);
