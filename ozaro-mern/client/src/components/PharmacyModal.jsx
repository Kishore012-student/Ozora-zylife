import React, { useEffect, useState } from 'react';
import { API_BASE, img } from '../api.js';
import { useRequirement } from './RequirementContext.jsx';
import { getLenis } from '../motion.js';

const IDEM_KEY_STORAGE = 'ozaro_req_idem_key';
const REC_SECRET_STORAGE = 'ozaro_req_rec_secret';

function randomHex(bytes = 32) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

export async function downloadPharmacyPdf(referenceNo, downloadToken) {
  const res = await fetch(`${API_BASE}/api/pharmacy-enquiries/${encodeURIComponent(referenceNo)}/pdf`, {
    method: 'GET',
    headers: { 'X-Download-Token': downloadToken, Accept: 'application/pdf' },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `PDF download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ozaro-Requirement-${referenceNo}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export default function PharmacyModal() {
  const { items, clearItems, modalOpen, setModalOpen } = useRequirement();
  const [f, setF] = useState({
    pharmacyName: '', drugLicenseNo: '', gstin: '', contactPerson: '',
    phone: '+91 ', email: '', street: '', city: '', state: '', pincode: '', generalNotes: '', website: '',
  });
  const [status, setStatus] = useState('idle');
  const [errMsg, setErrMsg] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!modalOpen) return;
    let key = sessionStorage.getItem(IDEM_KEY_STORAGE);
    let rec = sessionStorage.getItem(REC_SECRET_STORAGE);
    if (!key || !rec) {
      key = crypto.randomUUID();
      rec = randomHex(32);
      sessionStorage.setItem(IDEM_KEY_STORAGE, key);
      sessionStorage.setItem(REC_SECRET_STORAGE, rec);
    }
  }, [modalOpen]);

  useEffect(() => {
    const l = getLenis();
    if (modalOpen) l?.stop(); else l?.start();
    return () => l?.start();
  }, [modalOpen]);

  if (!modalOpen) return null;

  const set = k => e => {
    let val = e.target.value;
    if (k === 'phone') {
      const digits = val.replace(/[^\d]/g, '');
      const ten = digits.startsWith('91') ? digits.slice(2, 12) : digits.slice(0, 10);
      val = ten ? `+91 ${ten}` : '+91 ';
    } else if (k === 'pharmacyName' || k === 'contactPerson' || k === 'city' || k === 'state') {
      // Only letters, spaces, and standard punctuation (. , - ')
      val = val.replace(/[^a-zA-Z\s.,'-]/g, '');
    } else if (k === 'drugLicenseNo' || k === 'pincode') {
      // Only numbers
      val = val.replace(/[^\d]/g, '');
    }
    setF(s => ({ ...s, [k]: val }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus('sending');
    setErrMsg('');
    const idemKey = sessionStorage.getItem(IDEM_KEY_STORAGE) || crypto.randomUUID();
    const recSecret = sessionStorage.getItem(REC_SECRET_STORAGE) || randomHex(32);

    try {
      const res = await fetch(`${API_BASE}/api/pharmacy-enquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idemKey,
          'X-Recovery-Secret': recSecret,
        },
        body: JSON.stringify({
          pharmacyName: f.pharmacyName,
          drugLicenseNo: f.drugLicenseNo,
          gstin: f.gstin,
          contactPerson: f.contactPerson,
          phone: f.phone,
          email: f.email,
          address: { street: f.street, city: f.city, state: f.state, pincode: f.pincode },
          generalNotes: f.generalNotes,
          website: f.website,
          items: items.map(it => ({
            productId: it.productId,
            productForm: it.productForm,
            strength: it.strength,
            potency: it.potency,
            variant: it.variant,
            variantSize: it.variantSize,
            packUnit: it.packUnit,
            packSize: it.packSize,
            quantity: it.quantity,
            notes: it.notes,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Submission failed (${res.status})`);
      sessionStorage.removeItem(IDEM_KEY_STORAGE);
      sessionStorage.removeItem(REC_SECRET_STORAGE);
      clearItems();
      setResult(data);
      setStatus('ok');
    } catch (err) {
      setStatus('error');
      setErrMsg(err.message);
    }
  };

  return (
    <div className="req-backdrop" role="dialog" aria-modal="true" aria-label="Pharmacy Details" onClick={e => e.target === e.currentTarget && setModalOpen(false)}>
      <div className="req-modal" data-lenis-prevent>
        {status === 'ok' && result ? (
          <div className="req-modal__done">
            <h2>Requirement Submitted</h2>
            <p className="lede">Reference Number: <strong>{result.referenceNo}</strong></p>
            <p className="amuted">A valid Drug License must be verified before commercial quotation and dispatch.</p>
            <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn--solid" onClick={() => { setResult(null); setStatus('idle'); setModalOpen(false); }}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="req-modal__form">
            <div className="req-drawer__head">
              <h2>Pharmacy &amp; Institution Details</h2>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>Close</button>
            </div>
            <p className="amuted" style={{ marginBottom: '1rem' }}>
              A valid Drug License must be verified before commercial quotation and dispatch.
            </p>
            {items.length > 0 && (
              <div className="req-modal__items-preview">
                <span className="req-modal__preview-label">Requested Products ({items.length})</span>
                <div className="req-modal__preview-list">
                  {items.map((it, idx) => (
                    <div key={`${it.productId}-${idx}`} className="req-preview-chip">
                      {it.image ? (
                        <div className="req-preview-chip__thumb">
                          <img src={img(it.image)} alt={it.productName} />
                        </div>
                      ) : (
                        <div className="req-preview-chip__thumb req-item__thumb--empty">📦</div>
                      )}
                      <div className="req-preview-chip__text">
                        <span className="req-preview-chip__name" title={it.productName}>{it.productName}</span>
                        <span className="req-preview-chip__meta">{it.packUnit}: {it.packSize} · Qty: <strong>{it.quantity}</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="eform__grid">
              <label className="fld">
                <span>Pharmacy / Institution Name *</span>
                <input
                  required
                  maxLength={160}
                  pattern="[A-Za-z\s.,'-]+"
                  title="Please enter letters only"
                  value={f.pharmacyName}
                  onChange={set('pharmacyName')}
                />
              </label>
              <label className="fld">
                <span>Contact Person *</span>
                <input
                  required
                  maxLength={120}
                  pattern="[A-Za-z\s.,'-]+"
                  title="Please enter letters only"
                  value={f.contactPerson}
                  onChange={set('contactPerson')}
                />
              </label>
              <label className="fld">
                <span>Phone Number *</span>
                <input required maxLength={14} value={f.phone} onChange={set('phone')} />
              </label>
              <label className="fld">
                <span>Email Address *</span>
                <input type="email" required maxLength={160} value={f.email} onChange={set('email')} />
              </label>
              <label className="fld">
                <span>Drug License No. (Optional)</span>
                <input
                  inputMode="numeric"
                  pattern="\d*"
                  title="Please enter numbers only"
                  maxLength={100}
                  value={f.drugLicenseNo}
                  onChange={set('drugLicenseNo')}
                  placeholder="Verified prior to dispatch"
                />
              </label>
              <label className="fld">
                <span>GSTIN (Optional)</span>
                <input maxLength={20} value={f.gstin} onChange={set('gstin')} />
              </label>
              <label className="fld">
                <span>Street Address *</span>
                <input required maxLength={250} value={f.street} onChange={set('street')} />
              </label>
              <label className="fld">
                <span>City *</span>
                <input
                  required
                  maxLength={100}
                  pattern="[A-Za-z\s.,'-]+"
                  title="Please enter letters only"
                  value={f.city}
                  onChange={set('city')}
                />
              </label>
              <label className="fld">
                <span>State *</span>
                <input
                  required
                  maxLength={100}
                  pattern="[A-Za-z\s.,'-]+"
                  title="Please enter letters only"
                  value={f.state}
                  onChange={set('state')}
                />
              </label>
              <label className="fld">
                <span>PIN Code *</span>
                <input
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  title="Please enter a valid 6-digit PIN code"
                  maxLength={6}
                  value={f.pincode}
                  onChange={set('pincode')}
                />
              </label>
            </div>
            <label className="fld" style={{ marginTop: '0.75rem' }}>
              <span>Additional Enquiry Notes</span>
              <textarea rows={3} maxLength={1000} value={f.generalNotes} onChange={set('generalNotes')} />
            </label>
            <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" />
            {status === 'error' && <p className="form-err" role="alert">{errMsg}</p>}
            <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button type="submit" className="btn btn--solid" disabled={status === 'sending'}>
                {status === 'sending' ? 'Submitting…' : 'Submit Requirement'} <span className="arr">→</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
