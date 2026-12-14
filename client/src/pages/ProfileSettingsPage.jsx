import React, { useEffect, useState } from 'react';
import { User, Lock, Download, Upload, Mail, CheckCircle2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    preferred_currency: user?.preferred_currency || 'USD',
    reporting_period: user?.reporting_period || 'monthly',
    data_sharing_enabled: Boolean(user?.data_sharing_enabled),
  });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [emails, setEmails] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get('/api/notifications/emails').then(setEmails).catch(() => {});
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      await api.put('/api/profile', profile);
      await refreshUser();
      setMsg('Profile and financial preferences updated successfully.');
    } catch (e) {
      setErr(e.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const res = await api.post('/api/profile/change-password', pwForm);
      setMsg(res.message);
      setPwForm({ current_password: '', new_password: '' });
    } catch (e) {
      setErr(e.message);
    }
  };

  const handleBackup = async () => {
    const data = await api.get('/api/data/backup');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart_budget_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg('Backup file generated and downloaded.');
  };

  const handleRestore = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api.post('/api/data/restore', json);
      setMsg(`${res.message} Restored: ${JSON.stringify(res.restored)}`);
    } catch (e) {
      setErr('Invalid or corrupted backup file.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Profile & Settings</h1>
        <p className="text-sm text-slate-500">Manage personal details, currency preferences, security, and data backups.</p>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {err && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile Form */}
        <form onSubmit={handleSaveProfile} className="card p-6 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <User className="w-5 h-5 text-emerald-600" /> Profile & Financial Preferences
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input
              type="email"
              required
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              className="input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Preferred Currency</label>
              <select
                value={profile.preferred_currency}
                onChange={(e) => setProfile({ ...profile, preferred_currency: e.target.value })}
                className="input"
              >
                <option>USD</option>
                <option>EGP</option>
                <option>EUR</option>
                <option>GBP</option>
                <option>SAR</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Default Reporting Period</label>
              <select
                value={profile.reporting_period}
                onChange={(e) => setProfile({ ...profile, reporting_period: e.target.value })}
                className="input"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={profile.data_sharing_enabled}
              onChange={(e) => setProfile({ ...profile, data_sharing_enabled: e.target.checked })}
              className="accent-emerald-600"
            />
            Allow optional anonymized data sharing to improve ML categorization
          </label>
          <button type="submit" className="btn-primary">Save Changes</button>
        </form>

        {/* Password & Backup */}
        <div className="space-y-6">
          <form onSubmit={handleChangePassword} className="card p-6 space-y-4">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Lock className="w-5 h-5 text-emerald-600" /> Change Password
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.current_password}
                onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">New Password</label>
              <input
                type="password"
                required
                value={pwForm.new_password}
                onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                className="input"
              />
            </div>
            <button type="submit" className="btn-primary">Update Password</button>
          </form>

          <div className="card p-6 space-y-4">
            <div className="font-semibold text-slate-900">Backup & Restore Financial Data (FR-08 / FR-24)</div>
            <div className="flex flex-wrap gap-3">
              <button onClick={handleBackup} className="btn-secondary">
                <Download className="w-4 h-4" /> Download JSON Backup
              </button>
              <label className="btn-secondary cursor-pointer">
                <Upload className="w-4 h-4" /> Restore from Backup
                <input type="file" accept=".json" onChange={handleRestore} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Email Delivery Log */}
      <div className="card p-6">
        <div className="flex items-center gap-2 font-semibold text-slate-900 mb-4">
          <Mail className="w-5 h-5 text-emerald-600" /> Email Gateway Delivery Log
        </div>
        <div className="space-y-2 max-h-56 overflow-y-auto">
          {emails.map((em) => (
            <div key={em.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
              <div className="flex justify-between font-semibold text-slate-800">
                <span>{em.subject}</span>
                <span className="text-slate-400">{em.sent_at}</span>
              </div>
              <div className="text-slate-600 mt-1">{em.body}</div>
            </div>
          ))}
          {emails.length === 0 && <div className="text-xs text-slate-400">No emails logged yet.</div>}
        </div>
      </div>
    </div>
  );
}
