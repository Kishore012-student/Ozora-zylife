import React, { useEffect, useState } from 'react';
import { api, API_BASE, getToken } from '../api.js';
import { useUi } from './ui.jsx';
import CustomSelect from '../components/CustomSelect.jsx';

const STATUSES = ['new', 'under_review', 'quoted', 'contacted', 'closed'];

export default function PharmacyEnquiries() {
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('');
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState(null);
  const { toast, confirm } = useUi();

  const load = () => {
    const qs = new URLSearchParams();
    if (filter) qs.set('status', filter);
    if (archived) qs.set('archived', '1');
    api(`/admin/pharmacy-enquiries?${qs.toString()}`, { auth: true })
      .then(setItems)
      .catch(e => toast(e.message, 'err'));
  };

  useEffect(() => { load(); }, [filter, archived]); // eslint-disable-line react-hooks/exhaustive-deps

  const openDetail = async (id) => {
    try {
      const detail = await api(`/admin/pharmacy-enquiries/${id}`, { auth: true });
      setOpen(detail);
    } catch (e) { toast(e.message, 'err'); }
  };

  const update = async (id, patch) => {
    try {
      const r = await api(`/admin/pharmacy-enquiries/${id}`, { method: 'PUT', auth: true, body: patch });
      setOpen(r);
      load();
      toast('Updated');
    } catch (e) { toast(e.message, 'err'); }
  };

  const downloadPdf = async (id, refNo) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/pharmacy-enquiries/${id}/pdf`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('Failed to download PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Ozaro-Requirement-${refNo}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    } catch (e) { toast(e.message, 'err'); }
  };

  const verifyLicense = async (id, action) => {
    try {
      await api(`/admin/pharmacy-enquiries/${id}/${action}-license`, { method: 'POST', auth: true, body: {} });
      openDetail(id);
      load();
      toast(`License ${action === 'verify' ? 'verified' : 'rejected'}`);
    } catch (e) { toast(e.message, 'err'); }
  };

  const revokeToken = async (id) => {
    if (!(await confirm({ title: 'Revoke customer PDF access?', text: 'The customer download link will stop working immediately.', ok: 'Revoke', danger: true }))) return;
    try {
      await api(`/admin/pharmacy-enquiries/${id}/revoke-token`, { method: 'POST', auth: true });
      openDetail(id);
      toast('Token revoked');
    } catch (e) { toast(e.message, 'err'); }
  };

  const archiveEnquiry = async (id) => {
    if (!(await confirm({ title: 'Archive this enquiry?', text: 'Archived enquiries are moved out of the active queue.', ok: 'Archive' }))) return;
    try {
      await api(`/admin/pharmacy-enquiries/${id}/archive`, { method: 'POST', auth: true });
      setOpen(null);
      load();
      toast('Archived');
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <div>
      <div className="ahead">
        <h1>Pharmacy Bulk Enquiries</h1>
        <button className={`achip ${archived ? 'is-on' : ''}`} onClick={() => setArchived(a => !a)}>
          {archived ? 'Viewing Archived' : 'Show Archived'}
        </button>
      </div>

      <div className="afilters">
        {['', ...STATUSES].map(s => (
          <button key={s} className={`achip ${filter === s ? 'is-on' : ''}`} onClick={() => setFilter(s)}>
            {s ? s.replace('_', ' ') : 'All'}
          </button>
        ))}
      </div>

      {!items ? <p className="amuted">Loading…</p> : items.length === 0 ? <div className="acard"><p>No pharmacy enquiries found.</p></div> : (
        <div className="acard acard--flush">
          <table className="atable">
            <thead>
              <tr><th>Reference</th><th>Pharmacy</th><th>Location</th><th>Items</th><th>License</th><th>Status</th><th aria-label="Actions" /></tr>
            </thead>
            <tbody>
              {items.map(e => (
                <tr key={e.id} className={e.status === 'new' ? 'is-new' : ''}>
                  <td><button className="alink" onClick={() => openDetail(e.id)}>{e.referenceNo}</button><div className="amuted">{new Date(e.createdAt).toLocaleDateString()}</div></td>
                  <td><strong>{e.pharmacyName}</strong><div className="amuted">{e.phone}</div></td>
                  <td>{e.city}, {e.state}</td>
                  <td>{e.itemCount} ({e.totalQuantity} units)</td>
                  <td>{e.drugLicenseStatus?.replace('_', ' ')}</td>
                  <td>{e.status?.replace('_', ' ')}</td>
                  <td className="aact">
                    <button className="abtn abtn--sm" onClick={() => downloadPdf(e.id, e.referenceNo)}>PDF</button>
                    <button className="abtn abtn--sm" onClick={() => openDetail(e.id)}>Open</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <div className="adm-modal" role="dialog" aria-modal="true" onClick={ev => ev.target === ev.currentTarget && setOpen(null)}>
          <div className="adm-modal__box adm-modal__box--lg">
            <h3>{open.pharmacyName} — {open.referenceNo}</h3>
            <dl className="adl">
              <div><dt>Contact</dt><dd>{open.contactPerson} ({open.phone})</dd></div>
              <div><dt>Email</dt><dd><a href={`mailto:${open.email}`}>{open.email}</a></dd></div>
              <div><dt>Address</dt><dd>{open.address?.street}, {open.address?.city}, {open.address?.state} - {open.address?.pincode}</dd></div>
              <div><dt>Drug License</dt><dd>{open.drugLicenseNo || 'Not provided'} ({open.drugLicenseStatus})</dd></div>
            </dl>

            <div style={{ display: 'flex', gap: '0.5rem', margin: '0.75rem 0', flexWrap: 'wrap' }}>
              <button className="abtn abtn--sm" onClick={() => verifyLicense(open.id, 'verify')}>Verify License</button>
              <button className="abtn abtn--sm abtn--danger" onClick={() => verifyLicense(open.id, 'reject')}>Reject License</button>
              <button className="abtn abtn--sm" onClick={() => downloadPdf(open.id, open.referenceNo)}>Download PDF</button>
              {!open.isArchived && <button className="abtn abtn--sm" onClick={() => archiveEnquiry(open.id)}>Archive</button>}
            </div>

            <table className="atable" style={{ marginTop: '0.75rem' }}>
              <thead><tr><th>Product</th><th>Category</th><th>Form</th><th>Spec</th><th>Pack</th><th>Qty</th></tr></thead>
              <tbody>
                {(open.items || []).map((it, i) => (
                  <tr key={i}>
                    <td>{it.productName}{it.notes && <div className="amuted">{it.notes}</div>}</td>
                    <td>{it.category}</td>
                    <td>{it.productForm}</td>
                    <td>{[it.strength, it.potency, it.variant, it.variantSize].filter(Boolean).join(' / ') || '—'}</td>
                    <td>{it.packUnit} ({it.packSize})</td>
                    <td>{it.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {open.generalNotes && <p className="amsg" style={{ marginTop: '0.75rem' }}>{open.generalNotes}</p>}

            <div className="afld" style={{ marginTop: '0.75rem' }}>
              <span className="afld__l">Status</span>
              <CustomSelect
                value={open.status}
                options={STATUSES.map(s => ({ value: s, label: s.replace('_', ' ') }))}
                onChange={ev => update(open.id, { status: ev.target.value })}
                ariaLabel="Enquiry status"
              />
            </div>

            <label className="afld">
              <span className="afld__l">Internal notes</span>
              <textarea className="ainp" rows={2} defaultValue={open.internalNotes} onBlur={ev => ev.target.value !== open.internalNotes && update(open.id, { internalNotes: ev.target.value })} />
            </label>

            <div className="adm-modal__btns">
              <span style={{ flex: 1 }} />
              <button className="abtn abtn--primary" onClick={() => setOpen(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
