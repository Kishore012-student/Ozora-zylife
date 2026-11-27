import PDFDocument from 'pdfkit';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FONT_REGULAR = path.resolve(__dirname, 'fonts', 'NotoSans-Regular.ttf');
const FONT_BOLD = path.resolve(__dirname, 'fonts', 'NotoSans-Bold.ttf');
const LOGO_HEADER = path.resolve(__dirname, 'assets', 'logo-horizontal.png');
const LOGO_FOOTER = path.resolve(__dirname, 'assets', 'logomark.png');

const PRIMARY = '#42887b';
const SECONDARY = '#f48c27';
const DARK = '#182c25';
const MUTED = '#62756e';
const BG_ALT = '#f5f8f6';
const BORDER = '#d4dfda';

const MAX_PDF_BYTES = 512 * 1024;
const MAX_PDF_PAGES = 10;
const PDF_TIMEOUT_MS = 5000;
const MAX_CONCURRENT_PDF_JOBS = 5;

let activePdfJobs = 0;

export function acquirePdfSlot() {
  if (activePdfJobs >= MAX_CONCURRENT_PDF_JOBS) return false;
  activePdfJobs++;
  return true;
}

export function releasePdfSlot() {
  activePdfJobs = Math.max(0, activePdfJobs - 1);
}

class ByteLimitTransform extends Transform {
  constructor(maxBytes) {
    super();
    this.maxBytes = maxBytes;
    this.totalBytes = 0;
  }
  _transform(chunk, _encoding, callback) {
    this.totalBytes += chunk.length;
    if (this.totalBytes > this.maxBytes) {
      return callback(new Error('PDF_SIZE_LIMIT_EXCEEDED'));
    }
    callback(null, chunk);
  }
}

function sanitizeText(str) {
  if (!str) return '';
  return String(str)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[^\u0020-\u007E\u00A0-\u024F\u20B9\u2010-\u2022\n]/g, '?');
}

function formatIst(dateVal) {
  return new Date(dateVal).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }) + ' IST';
}

function licenseLabel(enquiry) {
  const num = sanitizeText(enquiry.drugLicenseNo);
  switch (enquiry.drugLicenseStatus) {
    case 'verified': return `Verified (${num}) — Confirmed by Ozaro Team`;
    case 'rejected': return `Rejected (${num || 'N/A'}) — Verification Failed`;
    case 'pending_verification': return `Provided (${num}) — Pending Ozaro Verification`;
    default: return 'Not Provided — Verification Required Before Dispatch';
  }
}

function drawHeader(doc, enquiry, companyInfo) {
  // Dual-tone top bar (#42887b + #f48c27)
  doc.rect(40, 32, 386, 5).fill(PRIMARY);
  doc.rect(426, 32, 129.28, 5).fill(SECONDARY);

  if (fs.existsSync(LOGO_HEADER)) {
    doc.image(LOGO_HEADER, 40, 42, { height: 28 });
  } else {
    doc.font('NotoSans-Bold').fontSize(17).fillColor(PRIMARY).text('OZARO ZYLIFE', 40, 46);
  }
  doc.font('NotoSans').fontSize(7.5).fillColor(MUTED)
    .text(sanitizeText(companyInfo?.address || '2/178 Nagal Nagar, Dindigul · www.ozorazylife.com'), 40, 76, { width: 260 });

  doc.font('NotoSans-Bold').fontSize(10.5).fillColor(DARK)
    .text('PHARMACY PRODUCT REQUIREMENT / ENQUIRY', 295, 46, { width: 260, align: 'right' });

  // Reference pill (#fff5eb fill, #f48c27 border)
  doc.roundedRect(395, 62, 160.28, 18, 3).fillAndStroke('#fff5eb', SECONDARY);
  doc.font('NotoSans-Bold').fontSize(8.5).fillColor('#c7690f')
    .text(`REF: ${sanitizeText(enquiry.referenceNo)}`, 395, 66, { width: 160.28, align: 'center' });

  doc.font('NotoSans').fontSize(8).fillColor(MUTED)
    .text(`Date: ${formatIst(enquiry.createdAt)}`, 295, 84, { width: 260, align: 'right' });

  doc.moveTo(40, 100).lineTo(555.28, 100).strokeColor(BORDER).lineWidth(1).stroke();
}

function drawTableHeader(doc, y) {
  doc.rect(40, y, 515.28, 22).fill(PRIMARY);
  doc.font('NotoSans-Bold').fontSize(7.5).fillColor('#ffffff');
  doc.text('#', 44, y + 7, { width: 18 });
  doc.text('Product & Notes', 64, y + 7, { width: 145 });
  doc.text('Category', 212, y + 7, { width: 62 });
  doc.text('Form', 276, y + 7, { width: 55 });
  doc.text('Spec / Variant', 333, y + 7, { width: 85 });
  doc.text('Pack', 420, y + 7, { width: 85 });
  doc.text('Qty', 508, y + 7, { width: 42, align: 'right' });
  return y + 22;
}

function buildPdfLayout(doc, enquiry, companyInfo) {
  doc.registerFont('NotoSans', FONT_REGULAR);
  doc.registerFont('NotoSans-Bold', FONT_BOLD);

  drawHeader(doc, enquiry, companyInfo);

  // 2-Column Info Cards
  let y = 112;
  doc.roundedRect(40, y, 275, 92, 5).fillAndStroke('#f6faf8', '#dce6e1');
  doc.roundedRect(325, y, 230.28, 92, 5).fillAndStroke('#f6faf8', '#dce6e1');

  doc.font('NotoSans-Bold').fontSize(8).fillColor(PRIMARY).text('PHARMACY / INSTITUTION DETAILS', 50, y + 10);
  const addr = enquiry.address || {};
  const fullAddr = [addr.street, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
  doc.font('NotoSans').fontSize(8).fillColor(DARK)
    .text(`Pharmacy: ${sanitizeText(enquiry.pharmacyName)}`, 50, y + 24, { width: 255 })
    .text(`Contact: ${sanitizeText(enquiry.contactPerson)}`, 50, y + 36, { width: 255 })
    .text(`Phone: ${sanitizeText(enquiry.phone)}`, 50, y + 48, { width: 255 })
    .text(`Email: ${sanitizeText(enquiry.email)}`, 50, y + 60, { width: 255 })
    .text(`Address: ${sanitizeText(fullAddr)}`, 50, y + 72, { width: 255 });

  const totalQty = (enquiry.items || []).reduce((s, it) => s + (it.quantity || 0), 0);
  doc.font('NotoSans-Bold').fontSize(8).fillColor(PRIMARY).text('REGULATORY & ENQUIRY STATUS', 335, y + 10);
  doc.font('NotoSans').fontSize(8).fillColor(DARK)
    .text(`Drug License: ${sanitizeText(enquiry.drugLicenseNo || 'Not Provided')}`, 335, y + 24, { width: 210 })
    .text(`Status: ${licenseLabel(enquiry)}`, 335, y + 38, { width: 210 })
    .text(`GSTIN: ${sanitizeText(enquiry.gstin || 'Not Provided')}`, 335, y + 58, { width: 210 })
    .text(`Total Items: ${enquiry.items?.length || 0} (${totalQty} Units)`, 335, y + 72, { width: 210 });

  y += 106;
  doc.font('NotoSans-Bold').fontSize(9).fillColor(PRIMARY).text('PRODUCT REQUIREMENTS SCHEDULE', 40, y);
  y += 14;
  y = drawTableHeader(doc, y);

  let pageCount = 1;
  const pageBottom = 755;

  enquiry.items.forEach((it, idx) => {
    const specParts = [it.strength, it.potency, it.variant, it.variantSize].filter(Boolean).join(' / ') || 'Standard';
    const packStr = `${it.packUnit} (${it.packSize})`;
    const nameBlock = it.notes ? `${sanitizeText(it.productName)}\nNote: ${sanitizeText(it.notes)}` : sanitizeText(it.productName);

    doc.font('NotoSans').fontSize(8);
    const hName = doc.heightOfString(nameBlock, { width: 145 });
    const hSpec = doc.heightOfString(sanitizeText(specParts), { width: 85 });
    const hPack = doc.heightOfString(sanitizeText(packStr), { width: 85 });
    const rowH = Math.max(22, hName + 8, hSpec + 8, hPack + 8);

    if (y + rowH > pageBottom) {
      pageCount++;
      if (pageCount > MAX_PDF_PAGES) throw new Error('PDF_PAGE_LIMIT_EXCEEDED');
      doc.addPage();
      drawHeader(doc, enquiry, companyInfo);
      y = drawTableHeader(doc, 108);
    }

    if (idx % 2 === 1) doc.rect(40, y, 515.28, rowH).fill(BG_ALT);
    doc.font('NotoSans').fontSize(8).fillColor(DARK);
    doc.text(String(idx + 1).padStart(2, '0'), 44, y + 5, { width: 18 });
    doc.text(nameBlock, 64, y + 5, { width: 145 });
    doc.text(sanitizeText(it.category), 212, y + 5, { width: 62 });
    doc.text(sanitizeText(it.productForm), 276, y + 5, { width: 55 });
    doc.text(sanitizeText(specParts), 333, y + 5, { width: 85 });
    doc.text(sanitizeText(packStr), 420, y + 5, { width: 85 });
    doc.font('NotoSans-Bold').text(String(it.quantity), 508, y + 5, { width: 42, align: 'right' });

    y += rowH;
    doc.moveTo(40, y).lineTo(555.28, y).strokeColor(BORDER).lineWidth(0.4).stroke();
  });

  if (enquiry.generalNotes) {
    if (y + 50 > pageBottom) {
      pageCount++;
      if (pageCount > MAX_PDF_PAGES) throw new Error('PDF_PAGE_LIMIT_EXCEEDED');
      doc.addPage();
      drawHeader(doc, enquiry, companyInfo);
      y = 108;
    }
    y += 14;
    const noteText = sanitizeText(enquiry.generalNotes);
    const noteH = Math.max(36, doc.heightOfString(noteText, { width: 495 }) + 22);
    doc.rect(40, y, 515.28, noteH).fill('#fffaf5');
    doc.rect(40, y, 3.5, noteH).fill(SECONDARY);
    doc.font('NotoSans-Bold').fontSize(8).fillColor('#c7690f').text('ADDITIONAL ENQUIRY NOTES', 50, y + 7);
    doc.font('NotoSans').fontSize(8).fillColor(DARK).text(noteText, 50, y + 19, { width: 495 });
  }

  // Two-pass footers with page numbering & mandatory disclaimers
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc.moveTo(40, 770).lineTo(555.28, 770).strokeColor(BORDER).lineWidth(0.5).stroke();
    if (fs.existsSync(LOGO_FOOTER)) {
      doc.image(LOGO_FOOTER, 40, 775, { height: 18 });
    }
    const textX = fs.existsSync(LOGO_FOOTER) ? 64 : 40;
    doc.font('NotoSans-Bold').fontSize(7).fillColor(SECONDARY)
      .text('A valid Drug License must be verified before commercial quotation and dispatch.', textX, 775, { width: 395 });
    doc.font('NotoSans').fontSize(6.8).fillColor(MUTED)
      .text('NOTICE: B2B Requirement Schedule & Enquiry Only. Not a Purchase Order, Tax Invoice, or Confirmed Contract.', textX, 786, { width: 395 });
    doc.font('NotoSans').fontSize(7.5).fillColor(MUTED)
      .text(`Page ${i + 1} of ${range.count}`, 465, 780, { width: 90, align: 'right' });
  }
}

/** Streams branded PDF to HTTP response with ByteLimitTransform & single cleanup. */
export function streamRequirementPdf(req, res, enquiry, companyInfo) {
  if (!acquirePdfSlot()) {
    res.setHeader('Retry-After', '5');
    return res.status(503).json({ error: 'PDF service busy. Please retry in a few seconds.' });
  }

  let slotReleased = false;
  const releaseOnce = () => {
    if (!slotReleased) {
      slotReleased = true;
      releasePdfSlot();
    }
  };

  let doc;
  let limiter;
  const timeoutId = setTimeout(() => {
    if (doc) doc.destroy(new Error('PDF_TIMEOUT'));
  }, PDF_TIMEOUT_MS);

  const cleanup = () => {
    clearTimeout(timeoutId);
    releaseOnce();
  };

  const onStreamError = (err) => {
    cleanup();
    if (doc) doc.destroy();
    if (limiter) limiter.destroy();
    if (!res.headersSent) {
      res.status(500).json({ error: 'PDF generation failed' });
    } else {
      res.destroy(err);
    }
  };

  res.on('close', () => {
    if (!res.writableFinished) {
      if (doc) doc.destroy();
      if (limiter) limiter.destroy();
      cleanup();
    }
  });
  res.on('finish', cleanup);
  res.on('error', onStreamError);

  try {
    limiter = new ByteLimitTransform(MAX_PDF_BYTES);
    doc = new PDFDocument({ size: 'A4', bufferPages: true, margin: 40 });

    doc.on('error', onStreamError);
    limiter.on('error', onStreamError);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Ozaro-Requirement-${enquiry.referenceNo}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    doc.pipe(limiter).pipe(res);
    buildPdfLayout(doc, enquiry, companyInfo);
    doc.end();
  } catch (err) {
    onStreamError(err);
  }
}
