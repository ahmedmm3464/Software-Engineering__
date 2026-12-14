import React, { useEffect, useState } from 'react';
import { Plus, Bell, Pencil, Trash2, CheckCheck, Settings2 } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import Modal from '../components/Modal';

export default function BudgetsAlertsPage() {
  const [budgets, setBudgets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [prefs, setPrefs] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ category_id: '', period: 'monthly', limit_amount: '', alert_threshold: 80 });
  const [error, setError] = useState('');

  const load = async () => {
    const [b, c, a, p] = await Promise.all([
      api.get('/api/budgets'),
      api.get('/api/categories'),
      api.get('/api/alerts'),
      api.get('/api/notifications/preferences'),
    ]);
    setBudgets(b);
    setCategories(c.filter((x) => x.type === 'expense'));
    setAlerts(a);
    setPrefs(p);
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setError('');
    setForm({ category_id: categories[0]?.id || '', period: 'monthly', limit_amount: '', alert_threshold: 80 });
    setModalOpen(true);
  };

  const openEdit = (b) => {
    setEditing(b);
    setError('');
    setForm({
      category_id: b.category_id,
      period: b.period,
      limit_amount: b.limit_amount,
      alert_threshold: b.alert_threshold,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        category_id: Number(form.category_id),
        period: form.period,
        limit_amount: Number(form.limit_amount),
        alert_threshold: Number(form.alert_threshold),
      };
      if (editing) {
        await api.put(`/api/budgets/${editing.id}`, payload);
      } else {
        await api.post('/api/budgets', payload);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this budget?')) return;
    await api.delete(`/api/budgets/${id}`);
    load();
  };

  const togglePref = async (key) => {
    const updated = {
      budget_alerts: Boolean(prefs.budget_alerts),
      anomaly_alerts: Boolean(prefs.anomaly_alerts),
      duplicate_alerts: Boolean(prefs.duplicate_alerts),
      shared_invites: Boolean(prefs.shared_invites),
      email_enabled: Boolean(prefs.email_enabled),
      [key]: !prefs[key],
    };
    const res = await api.put('/api/notifications/preferences', updated);
    setPrefs(res);
  };

  const markAllRead = async () => {
    await api.put('/api/alerts/read-all', {});
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Budgets & Alerts</h1>
          <p className="text-sm text-slate-500">Set category spending limits, monitor usage, and manage alert thresholds.</p>
        </div>
        <button onClick={openAdd} className="btn-primary">
          <Plus className="w-4 h-4" /> Create budget
        </button>
      </div>

      {/* Budgets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {budgets.map((b) => {
          const barColor =
            b.status === 'exceeded' ? 'bg-rose-500' : b.status === 'warning' ? 'bg-amber-500' : 'bg-emerald-500';
          const badgeColor =
            b.status === 'exceeded'
              ? 'bg-rose-50 text-rose-700'
              : b.status === 'warning'
              ? 'bg-amber-50 text-amber-700'
              : 'bg-emerald-50 text-emerald-700';

          return (
            <div key={b.id} className="card p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">{b.category_name}</h3>
                  <div className="text-xs text-slate-500 capitalize">
                    {b.period} · Alert at {b.alert_threshold}%
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => openEdit(b)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(b.id)} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-700">
                    Spent: {formatMoney(b.spent)}
                  </span>
                  <span className="text-slate-500">Limit: {formatMoney(b.limit_amount)}</span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(b.percent_used, 100)}%` }} />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className={`px-2.5 py-0.5 rounded-full font-semibold capitalize ${badgeColor}`}>
                  {b.status} ({b.percent_used}%)
                </span>
                <span className={b.remaining < 0 ? 'text-rose-600 font-semibold' : 'text-slate-600'}>
                  {b.remaining < 0
                    ? `Over by ${formatMoney(Math.abs(b.remaining))}`
                    : `${formatMoney(b.remaining)} left`}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Alerts + Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-emerald-600" />
              <h2 className="font-semibold text-slate-900">Recent Alerts & Notifications</h2>
            </div>
            <button onClick={markAllRead} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {alerts.map((a) => (
              <div
                key={a.id}
                className={`p-3.5 rounded-xl border text-sm ${
                  a.severity === 'danger'
                    ? 'bg-rose-50/70 border-rose-200'
                    : a.severity === 'warning'
                    ? 'bg-amber-50/70 border-amber-200'
                    : 'bg-slate-50 border-slate-200'
                } ${a.is_read ? 'opacity-65' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-900">{a.title}</div>
                  <span className="text-[11px] text-slate-400">{a.created_at?.slice(0, 16)}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{a.message}</p>
              </div>
            ))}
            {alerts.length === 0 && <div className="text-center text-xs text-slate-400 py-8">No alerts yet.</div>}
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-2 mb-4">
            <Settings2 className="w-5 h-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900">Notification Preferences</h2>
          </div>
          {prefs && (
            <div className="space-y-3">
              {[
                ['budget_alerts', 'Budget Threshold & Exceeded Alerts'],
                ['anomaly_alerts', 'Unusual Transaction (ML) Alerts'],
                ['duplicate_alerts', 'Duplicate Transaction Alerts'],
                ['shared_invites', 'Shared Budget Invitations'],
                ['email_enabled', 'Email Gateway Delivery'],
              ].map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-700">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[key])}
                    onChange={() => togglePref(key)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal open={modalOpen} title={editing ? 'Update Budget' : 'Create Budget'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Spending Category</label>
            <select
              required
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="input"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Spending Limit ($)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={form.limit_amount}
                onChange={(e) => setForm({ ...form, limit_amount: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Period</label>
              <select value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} className="input">
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Warning Threshold ({form.alert_threshold}%)
            </label>
            <input
              type="range"
              min="50"
              max="95"
              value={form.alert_threshold}
              onChange={(e) => setForm({ ...form, alert_threshold: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Save Changes' : 'Save Budget'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
