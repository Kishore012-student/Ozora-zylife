import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, img } from '../api.js';
import { useUi, Field, Gallery } from './ui.jsx';
import { CATEGORIES, FORMS, CATEGORY_TONE } from '../constants.js';
import CustomSelect from '../components/CustomSelect.jsx';
const EMPTY = { name: '', category: 'Allopathy', shortDescription: '', description: '', composition: '', dosageForm: 'Tablet', packSize: '', storage: '', prescription: 'Required', images: [], featured: false, status: 'published', order: 0 };

export function ProductList() {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const { toast, confirm } = useUi();
  const load = () => api('/products?all=1', { auth: true }).then(setItems).catch(e => toast(e.message, 'err'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => (items || []).filter(p => (!cat || p.category === cat) && p.name.toLowerCase().includes(q.toLowerCase())), [items, q, cat]);
  const featuredCount = useMemo(() => (items || []).filter(p => p.featured).length, [items]);

  const remove = async p => {
    if (!(await confirm({ title: `Delete “${p.name}”?`, text: 'This removes the product from the website permanently.', ok: 'Delete', danger: true }))) return;
    try { await api(`/products/${p._id}`, { method: 'DELETE', auth: true }); toast('Product deleted'); load(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const toggle = async (p, patch) => {
    if (patch.featured && !p.featured && featuredCount >= 5) {
      toast('Maximum 5 products can be featured on the home page. Please unfeature another product first.', 'err');
      return;
    }
    try { await api(`/products/${p._id}`, { method: 'PUT', auth: true, body: patch }); load(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return (
    <div>
      <div className="ahead">
        <div>
          <h1>Products</h1>
          <p className="amuted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
            Featured on home: <strong>{featuredCount} / 5</strong> max
          </p>
        </div>
        <Link className="abtn abtn--primary" to="/admin/products/new">+ Add product</Link>
      </div>
      <div className="afilters">
        <input className="ainp" placeholder="Search by product name" value={q} onChange={e => setQ(e.target.value)} aria-label="Search products" />
        <div style={{ minWidth: 200 }}>
          <CustomSelect
            value={cat}
            onChange={e => setCat(e.target.value)}
            options={[{ value: '', label: 'All categories' }, ...CATEGORIES]}
            ariaLabel="Category filter"
          />
        </div>
      </div>
      {!items ? <p className="amuted">Loading…</p> : list.length === 0 ? <div className="acard"><p>No products found.</p></div> : (
        <div className="acard acard--flush">
          <table className="atable">
            <thead>
              <tr>
                <th style={{ minWidth: 260 }}>Product</th>
                <th>Category</th>
                <th>Form · Pack</th>
                <th className="atable-center">Featured</th>
                <th className="atable-center">Status</th>
                <th className="atable-center">Order</th>
                <th aria-label="Actions" style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map(p => (
                <tr key={p._id}>
                  <td>
                    <div className="aprod">
                      {p.images?.[0] ? <img src={img(p.images[0])} alt="" /> : <span className="aprod__ph" />}
                      <Link to={`/admin/products/${p._id}`}>{p.name}</Link>
                    </div>
                  </td>
                  <td><span className={`apill apill--${CATEGORY_TONE[p.category] || 'allo'}`}>{p.category}</span></td>
                  <td className="atable-nowrap">{[p.dosageForm, p.packSize].filter(Boolean).join(' · ')}</td>
                  <td className="atable-center">
                    <button className={`aswitch ${p.featured ? 'is-on' : ''}`} onClick={() => toggle(p, { featured: !p.featured })} aria-pressed={p.featured} aria-label="Featured on home page"><i /></button>
                  </td>
                  <td className="atable-center">
                    <button className={`apill apill--${p.status}`} onClick={() => toggle(p, { status: p.status === 'published' ? 'draft' : 'published' })} title="Click to toggle">{p.status}</button>
                  </td>
                  <td className="atable-center" style={{ fontWeight: 600 }}>{p.order}</td>
                  <td className="aact">
                    <Link className="abtn abtn--sm" to={`/admin/products/${p._id}`}>Edit</Link>
                    <button className="abtn abtn--sm abtn--danger" onClick={() => remove(p)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ProductForm() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const { toast, confirm } = useUi();
  const [f, setF] = useState(isNew ? EMPTY : null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (isNew) { setF(EMPTY); return; }
    api(`/admin/products/${id}`, { auth: true }).then(p => setF({ ...EMPTY, ...p })).catch(e => setErr(e.message));
  }, [id, isNew]);

  if (err) return <p className="aerr">{err}</p>;
  if (!f) return <p className="amuted">Loading…</p>;
  const set = k => e => setF(s => ({ ...s, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));

  const save = async e => {
    e.preventDefault();
    if (!f.name.trim()) { toast('Product name is required', 'err'); return; }
    if (f.name.length > 140) { toast('Product name cannot exceed 140 characters', 'err'); return; }
    if (f.shortDescription?.length > 400) { toast('Short description cannot exceed 400 characters', 'err'); return; }
    if (f.composition?.length > 800) { toast('Composition cannot exceed 800 characters', 'err'); return; }
    if (f.description?.length > 4000) { toast('Full description cannot exceed 4000 characters', 'err'); return; }
    if (f.packSize?.length > 100) { toast('Pack size cannot exceed 100 characters', 'err'); return; }
    if (f.storage?.length > 200) { toast('Storage cannot exceed 200 characters', 'err'); return; }
    setSaving(true);
    try {
      const body = { ...f, order: Number(f.order) || 0 };
      const r = isNew ? await api('/products', { method: 'POST', auth: true, body }) : await api(`/products/${id}`, { method: 'PUT', auth: true, body });
      toast(isNew ? 'Product created' : 'Changes saved');
      if (isNew) nav(`/admin/products/${r._id}`, { replace: true }); else setF({ ...EMPTY, ...r });
    } catch (e2) { toast(e2.message, 'err'); } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Delete “${f.name}”?`, text: 'This removes the product from the website permanently.', ok: 'Delete', danger: true }))) return;
    try { await api(`/products/${id}`, { method: 'DELETE', auth: true }); toast('Product deleted'); nav('/admin/products'); } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <form onSubmit={save}>
      <div className="ahead">
        <div><Link to="/admin/products" className="aback">← Products</Link><h1>{isNew ? 'Add product' : f.name || 'Edit product'}</h1></div>
        <div className="ahead__btns">
          {!isNew && f.slug && <Link className="abtn abtn--ghost" to={`/products/${f.slug}`} target="_blank">Preview ↗</Link>}
          {!isNew && <button type="button" className="abtn abtn--danger" onClick={remove}>Delete</button>}
          <button className="abtn abtn--primary" disabled={saving}>{saving ? 'Saving…' : isNew ? 'Create product' : 'Save changes'}</button>
        </div>
      </div>
      <div className="agrid2">
        <section className="acard">
          <h2>Product details</h2>
          <div className="aform">
            <Field label="Product name *" wide count={f.name?.length || 0} max={140}><input className="ainp" value={f.name} onChange={set('name')} maxLength={140} required /></Field>
            <Field label="Category">
              <CustomSelect
                value={f.category}
                options={CATEGORIES}
                onChange={e => {
                  const cat = e.target.value;
                  setF(s => ({
                    ...s,
                    category: cat,
                    dosageForm: cat === 'Personal Care' && (s.dosageForm === 'Tablet' || s.dosageForm === 'Capsule') ? 'Shampoo' : s.dosageForm,
                    prescription: cat === 'Personal Care' ? 'Not required' : s.prescription,
                  }));
                }}
              />
            </Field>
            <Field label="Dosage form">
              <CustomSelect
                value={f.dosageForm}
                options={FORMS}
                onChange={e => set('dosageForm')(e)}
              />
            </Field>
            <Field label={f.category === 'Homeopathy' ? 'Potency' : f.category === 'Personal Care' ? 'Variant / Size' : 'Strength'} hint={f.category === 'Homeopathy' ? 'e.g. 30C, 200C' : f.category === 'Personal Care' ? 'e.g. 100 ml, 75 g' : 'e.g. 500 mg, 650 mg'}>
              <input
                className="ainp"
                value={(f.category === 'Homeopathy' ? f.availablePotencies?.[0] : f.category === 'Personal Care' ? f.availableVariantSizes?.[0] : f.availableStrengths?.[0]) || ''}
                onChange={e => {
                  const v = e.target.value ? [e.target.value] : [];
                  if (f.category === 'Homeopathy') setF(s => ({ ...s, availablePotencies: v }));
                  else if (f.category === 'Personal Care') setF(s => ({ ...s, availableVariantSizes: v }));
                  else setF(s => ({ ...s, availableStrengths: v }));
                }}
                maxLength={80}
              />
            </Field>
            <Field
              label="Pack size"
              hint={
                ['Shampoo', 'Syrup', 'Suspension', 'Oil', 'Lotion', 'Face Wash', 'Drops', 'Dilution', 'Mother Tincture', 'Serum'].includes(f.dosageForm)
                  ? 'e.g. 100 ml, 200 ml, 500 ml'
                  : ['Cream', 'Ointment', 'Gel', 'Soap', 'Powder'].includes(f.dosageForm)
                  ? 'e.g. 50 g, 75 g, 100 g'
                  : ['Tablet', 'Capsule'].includes(f.dosageForm)
                  ? 'e.g. 10 x 10, 10 Tablets, 15 Tabs'
                  : 'e.g. 10 x 10, 100 ml'
              }
              count={f.packSize?.length || 0}
              max={100}
            >
              <input className="ainp" value={f.packSize} onChange={set('packSize')} maxLength={100} />
            </Field>
            <Field label="Prescription">
              <CustomSelect
                value={f.prescription}
                options={['Required', 'Not required']}
                onChange={e => set('prescription')(e)}
              />
            </Field>
            <Field label="Short description" wide hint="Shown under the product name" count={f.shortDescription?.length || 0} max={400}><textarea className="ainp" rows={2} value={f.shortDescription} onChange={set('shortDescription')} maxLength={400} /></Field>
            <Field label="Composition" wide hint="Active ingredients & strengths" count={f.composition?.length || 0} max={800}><textarea className="ainp" rows={2} value={f.composition} onChange={set('composition')} maxLength={800} /></Field>
            <Field label="Storage" wide count={f.storage?.length || 0} max={200}><input className="ainp" value={f.storage} onChange={set('storage')} maxLength={200} /></Field>
            <Field label="Full description" wide hint="Use a blank line to start a new paragraph" count={f.description?.length || 0} max={4000}><textarea className="ainp" rows={7} value={f.description} onChange={set('description')} maxLength={4000} /></Field>
          </div>
        </section>
        <div>
          <section className="acard">
            <h2>Image gallery</h2>
            <p className="amuted">The first image is the main image. Use the arrows to reorder.</p>
            <Gallery value={f.images} onChange={set('images')} fit="square" />
          </section>
          <section className="acard">
            <h2>Visibility</h2>
            <div className="aform">
              <Field label="Status">
                <CustomSelect
                  value={f.status}
                  options={[
                    { value: 'published', label: 'Published' },
                    { value: 'draft', label: 'Draft (hidden)' }
                  ]}
                  onChange={e => set('status')(e)}
                />
              </Field>
              <Field label="Display order" hint="Lower numbers show first"><input className="ainp" type="number" value={f.order} onChange={set('order')} /></Field>
              <label className="acheck afld--wide">
                <input type="checkbox" checked={f.featured} onChange={set('featured')} />
                Show in “Featured products” on the home page (Max 5)
              </label>
            </div>
          </section>
        </div>
      </div>
    </form>
  );
}
