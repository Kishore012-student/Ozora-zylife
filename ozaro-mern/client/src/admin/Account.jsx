import React, { useState, useEffect } from 'react';
import { api, setToken } from '../api.js';
import { useUi, Field } from './ui.jsx';

export default function Account({ admin, onAdminUpdate }) {
  const [profile, setProfile] = useState({
    name: admin?.name || '',
    email: admin?.email || '',
    currentPassword: ''
  });
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const [busyProfile, setBusyProfile] = useState(false);
  const [busyPw, setBusyPw] = useState(false);
  const { toast } = useUi();

  useEffect(() => {
    if (admin) {
      setProfile(p => ({ ...p, name: admin.name || '', email: admin.email || '' }));
    }
  }, [admin]);

  const saveProfile = async e => {
    e.preventDefault();
    if (!profile.email) {
      toast('Email cannot be empty', 'err');
      return;
    }
    if (!profile.currentPassword) {
      toast('Please enter your current password to confirm email change', 'err');
      return;
    }
    setBusyProfile(true);
    try {
      const res = await api('/auth/profile', {
        method: 'PUT',
        auth: true,
        body: {
          name: profile.name,
          email: profile.email,
          currentPassword: profile.currentPassword
        }
      });
      if (res.token) setToken(res.token);
      if (onAdminUpdate && res.admin) onAdminUpdate(res.admin);
      toast('Email and profile updated successfully');
      setProfile(p => ({ ...p, currentPassword: '' }));
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusyProfile(false);
    }
  };

  const savePw = async e => {
    e.preventDefault();
    if (pw.next !== pw.again) {
      toast('New passwords do not match', 'err');
      return;
    }
    setBusyPw(true);
    try {
      await api('/auth/password', {
        method: 'POST',
        auth: true,
        body: { current: pw.current, next: pw.next }
      });
      toast('Password updated successfully');
      setPw({ current: '', next: '', again: '' });
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusyPw(false);
    }
  };

  return (
    <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* Email / Profile Section */}
      <form onSubmit={saveProfile}>
        <div className="ahead"><h1>Admin Profile</h1></div>
        <section className="acard">
          <div className="aform aform--1">
            <Field label="Admin Name" wide>
              <input
                className="ainp"
                type="text"
                value={profile.name}
                onChange={e => setProfile(p => ({ ...p, name: e.target.value }))}
                required
              />
            </Field>
            <Field label="Admin Email" wide hint="This email will be used for signing in to the admin panel">
              <input
                className="ainp"
                type="email"
                value={profile.email}
                onChange={e => setProfile(p => ({ ...p, email: e.target.value }))}
                required
              />
            </Field>
            <Field label="Current Password" wide hint="Enter password to confirm email modification">
              <input
                className="ainp"
                type="password"
                value={profile.currentPassword}
                onChange={e => setProfile(p => ({ ...p, currentPassword: e.target.value }))}
                required
                autoComplete="current-password"
                placeholder="Enter current password"
              />
            </Field>
            <button className="abtn abtn--primary" disabled={busyProfile}>
              {busyProfile ? 'Updating email…' : 'Update Email'}
            </button>
          </div>
        </section>
      </form>

      {/* Change Password Section */}
      <form onSubmit={savePw}>
        <div className="ahead"><h1>Change Password</h1></div>
        <section className="acard">
          <div className="aform aform--1">
            <Field label="Current password" wide>
              <input
                className="ainp"
                type="password"
                value={pw.current}
                onChange={e => setPw(s => ({ ...s, current: e.target.value }))}
                required
                autoComplete="current-password"
              />
            </Field>
            <Field label="New password" wide hint="At least 8 characters">
              <input
                className="ainp"
                type="password"
                value={pw.next}
                onChange={e => setPw(s => ({ ...s, next: e.target.value }))}
                required
                minLength={8}
                autoComplete="new-password"
              />
            </Field>
            <Field label="Repeat new password" wide>
              <input
                className="ainp"
                type="password"
                value={pw.again}
                onChange={e => setPw(s => ({ ...s, again: e.target.value }))}
                required
                autoComplete="new-password"
              />
            </Field>
            <button className="abtn abtn--primary" disabled={busyPw}>
              {busyPw ? 'Updating password…' : 'Update Password'}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
