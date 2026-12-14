import React, { useEffect, useState } from 'react';
import { Plus, PiggyBank, CheckCircle2, Trash2, Coins } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import Modal from '../components/Modal';

export default function SavingsGoalsPage() {
  const [goals, setGoals] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [contribGoal, setContribGoal] = useState(null);
  const [contribAmount, setContribAmount] = useState('');
  const [form, setForm] = useState({ name: '', target_amount: '', current_amount: '0', target_date: '' });
  const [error, setError] = useState('');

  const load = () => api.get('/api/savings-goals').then(setGoals);
  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/api/savings-goals', {
        name: form.name,
        target_amount: Number(form.target_amount),
        current_amount: Number(form.current_amount || 0),
        target_date: form.target_date,
      });
      setModalOpen(false);
      setForm({ name: '', target_amount: '', current_amount: '0', target_date: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleContribute = async (e) => {
    e.preventDefault();
    await api.post(`/api/savings-goals/${contribGoal.id}/contribute`, { amount: Number(contribAmount) });
    setContribGoal(null);
    setContribAmount('');
    load();
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this savings goal?')) return;
    await api.delete(`/api/savings-goals/${id}`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Savings Goals</h1>
          <p className="text-sm text-slate-500">Define financial targets, add contributions, and track your progress.</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="btn-primary">
          <Plus className="w-4 h-4" /> Create savings goal
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {goals.map((g) => (
          <div key={g.id} className="card p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    g.status === 'achieved' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  {g.status === 'achieved' ? <CheckCircle2 className="w-5 h-5" /> : <PiggyBank className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900">{g.name}</h3>
                  <div className="text-xs text-slate-500">Target date: {g.target_date}</div>
                </div>
              </div>
              <button onClick={() => handleDelete(g.id)} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-semibold text-emerald-700">{formatMoney(g.current_amount)} saved</span>
                <span className="text-slate-500">Target: {formatMoney(g.target_amount)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${g.progress_percent}%` }} />
              </div>
              <div className="flex justify-between text-xs mt-2 text-slate-500">
                <span className="font-semibold text-slate-700">{g.progress_percent}% complete</span>
                <span>{g.remaining_amount > 0 ? `${formatMoney(g.remaining_amount)} to go` : 'Goal Achieved!'}</span>
              </div>
            </div>

            {g.status !== 'achieved' ? (
              <button
                onClick={() => {
                  setContribGoal(g);
                  setContribAmount('100');
                }}
                className="btn-secondary w-full"
              >
                <Coins className="w-4 h-4 text-emerald-600" /> Add Contribution
              </button>
            ) : (
              <div className="py-2 text-center rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">
                Target Achieved
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal open={modalOpen} title="Create Savings Goal" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Goal Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Emergency Fund, Car Down Payment"
              className="input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Target Amount ($)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={form.target_amount}
                onChange={(e) => setForm({ ...form, target_amount: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Initial Saved ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.current_amount}
                onChange={(e) => setForm({ ...form, current_amount: e.target.value })}
                className="input"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Target Date</label>
            <input
              type="date"
              required
              value={form.target_date}
              onChange={(e) => setForm({ ...form, target_date: e.target.value })}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Goal</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(contribGoal)} title={`Add Contribution — ${contribGoal?.name}`} onClose={() => setContribGoal(null)}>
        <form onSubmit={handleContribute} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Contribution Amount ($)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setContribGoal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Add Contribution</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
