import React, { useEffect, useState } from 'react';
import { Routes, Route, NavLink, Link } from 'react-router-dom';
import { api, setToken, getToken } from '../api.js';
import { stopLenis } from '../motion.js';
import { UiProvider } from './ui.jsx';
import Dashboard from './Dashboard.jsx';
import { ProductList, ProductForm } from './Products.jsx';
import Credentials from './Credentials.jsx';
import Enquiries from './Enquiries.jsx';
import PharmacyEnquiries from './PharmacyEnquiries.jsx';
import ContentEditor from './ContentEditor.jsx';
import Account from './Account.jsx';
import { PAGES } from './schemas.js';
import logoImg from '../assets/Ozora Zylife Horizontal Logo Transparent1.webp';
import './admin.css';

export default function AdminApp() {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    stopLenis();
    document.title = 'Admin | Ozora Zylife';
    document.documentElement.classList.add('is-admin');

    // On mount, check if there is an existing valid JWT token
    const token = getToken();
    if (token) {
      api('/auth/me', { auth: true })
        .then(res => {
          if (res?.admin) {
            setAdmin(res.admin);
          } else {
            setToken(null);
            setAdmin(null);
          }
        })
        .catch(() => {
          setToken(null);
          setAdmin(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }

    return () => document.documentElement.classList.remove('is-admin');
  }, []);

  const logout = () => {
    setToken(null);
    setAdmin(null);
  };

  if (loading) {
    return (
      <div className="alogin" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="amuted">Validating session…</p>
      </div>
    );
  }

  return (
    <UiProvider>
      {admin ? <Shell admin={admin} onAdminUpdate={setAdmin} onLogout={logout} /> : <Login onLogin={setAdmin} />}
    </UiProvider>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const r = await api('/auth/login', { method: 'POST', body: { email, password } }); setToken(r.token); onLogin(r.admin); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className="alogin">
      <form className="alogin__box" onSubmit={submit}>
        <div className="abrand abrand--center"><img src={logoImg} alt="Ozora Zylife" className="abrand__img abrand__img--login" /></div>
        <h1>Admin sign in</h1>
        <label className="afld"><span className="afld__l">Email</span><input className="ainp" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label className="afld"><span className="afld__l">Password</span><input className="ainp" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {err && <p className="aerr" role="alert">{err}</p>}
        <button className="abtn abtn--primary abtn--block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <Link to="/" className="alogin__back">← Back to website</Link>
      </form>
    </div>
  );
}

function Shell({ admin, onAdminUpdate, onLogout }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className={`ashell ${open ? 'is-open' : ''}`}>
      <aside className="aside">
        <div className="abrand">
          <img src={logoImg} alt="Ozora Zylife" className="abrand__img" />
          <small>Admin</small>
        </div>
        <nav onClick={close}>
          <NavLink end to="/admin">Dashboard</NavLink>
          <NavLink to="/admin/products">Products</NavLink>
          <NavLink to="/admin/certifications">Certifications &amp; Licences</NavLink>
          <NavLink to="/admin/enquiries">Enquiries</NavLink>
          <NavLink to="/admin/pharmacy-enquiries">Pharmacy Bulk</NavLink>
          <p className="aside__h">Pages</p>
          {PAGES.map(p => <NavLink key={p.key} to={`/admin/pages/${p.key}`}>{p.label}</NavLink>)}
          <p className="aside__h">Account</p>
          <NavLink to="/admin/account">Profile &amp; Password</NavLink>
        </nav>
        <div className="aside__foot">
          <span className="amuted">{admin.email}</span>
          <Link className="abtn abtn--sm abtn--ghost" to="/" target="_blank" rel="noreferrer">View site ↗</Link>
          <button className="abtn abtn--sm" onClick={onLogout}>Log out</button>
        </div>
      </aside>
      <div className="amain">
        <header className="atop">
          <button className="atop__menu" onClick={() => setOpen(o => !o)} aria-label="Toggle menu">☰</button>
          <span className="abrand"><img src={logoImg} alt="Ozora Zylife" className="abrand__img" style={{ height: '26px' }} /><small>Admin</small></span>
        </header>
        <div className="acontent">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="products" element={<ProductList />} />
            <Route path="products/new" element={<ProductForm />} />
            <Route path="products/:id" element={<ProductForm />} />
            <Route path="certifications" element={<Credentials />} />
            <Route path="enquiries" element={<Enquiries />} />
            <Route path="pharmacy-enquiries" element={<PharmacyEnquiries />} />
            <Route path="pages/:key" element={<ContentEditor />} />
            <Route path="account" element={<Account admin={admin} onAdminUpdate={onAdminUpdate} />} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Routes>
        </div>
      </div>
      {open && <div className="ascrim" onClick={close} />}
    </div>
  );
}
