import React, { useEffect, useState } from 'react';
import { Plus, Users, UserPlus, Trash2, Receipt, CheckCircle2, XCircle } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import Modal from '../components/Modal';

export default function SharedBudgetsPage() {
  const [budgets, setBudgets] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteTarget, setInviteTarget] = useState(null);
  const [expenseTarget, setExpenseTarget] = useState(null);

  const [newForm, setNewForm] = useState({ name: '', limit_amount: '', period: 'monthly' });
  const [inviteEmail, setInviteEmail] = useState('');
  const [expForm, setExpForm] = useState({
    description: '',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    split_type: 'equal',
  });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => api.get('/api/shared-budgets').then(setBudgets);
  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api.post('/api/shared-budgets', {
        ...newForm,
        limit_amount: Number(newForm.limit_amount),
      });
      setCreateOpen(false);
      setNewForm({ name: '', limit_amount: '', period: 'monthly' });
      setMsg('Shared budget created! You are assigned the Owner role.');
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await api.post(`/api/shared-budgets/${inviteTarget.id}/invite`, {
        email: inviteEmail,
      });
      setMsg(res.message);
      setInviteTarget(null);
      setInviteEmail('');
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const handleRespond = async (sbId, action) => {
    const res = await api.post(`/api/shared-budgets/${sbId}/respond`, { action });
    setMsg(res.message);
    load();
  };

  const handleRemoveMember = async (sbId, memberUserId, memberName) => {
    if (!window.confirm(`Remove ${memberName} from this shared budget?`)) return;
    const res = await api.delete(`/api/shared-budgets/${sbId}/members/${memberUserId}`);
    setMsg(res.message);
    load();
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await api.post(`/api/shared-budgets/${expenseTarget.id}/expenses`, {
        description: expForm.description,
        amount: Number(expForm.amount),
        date: expForm.date,
        split_type: expForm.split_type,
      });
      setMsg(res.message);
      setExpenseTarget(null);
      setExpForm({ description: '', amount: '', date: new Date().toISOString().slice(0, 10), split_type: 'equal' });
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const handleSettle = async (splitId) => {
    await api.put(`/api/shared-budgets/splits/${splitId}/settle`, {});
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Shared Budgets & Expense Splitting</h1>
          <p className="text-sm text-slate-500">
            Collaborate on group budgets, invite members, split expenses, and track each participant's share.
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="btn-primary">
          <Plus className="w-4 h-4" /> Create shared budget
        </button>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}
      {err && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      <div className="space-y-6">
        {budgets.map((sb) => {
          const pct = sb.limit_amount > 0 ? Math.min(100, Math.round((sb.total_spent / sb.limit_amount) * 100)) : 0;
          return (
            <div key={sb.id} className="card p-6 space-y-5">
              {/* Header */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{sb.name}</h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        sb.my_role === 'owner'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {sb.my_role}
                    </span>
                    {sb.my_status === 'pending' && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                        Pending Invitation
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Owner: {sb.owner_name} ({sb.owner_email}) · Limit: {formatMoney(sb.limit_amount)} / {sb.period}
                  </div>
                </div>

                {sb.my_status === 'pending' ? (
                  <div className="flex gap-2">
                    <button onClick={() => handleRespond(sb.id, 'accept')} className="btn-primary">
                      <CheckCircle2 className="w-4 h-4" /> Accept Invitation
                    </button>
                    <button onClick={() => handleRespond(sb.id, 'decline')} className="btn-danger">
                      <XCircle className="w-4 h-4" /> Decline
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {sb.my_role === 'owner' && (
                      <button onClick={() => setInviteTarget(sb)} className="btn-secondary">
                        <UserPlus className="w-4 h-4 text-emerald-600" /> Invite Member
                      </button>
                    )}
                    <button onClick={() => setExpenseTarget(sb)} className="btn-primary">
                      <Receipt className="w-4 h-4" /> Record Shared Expense
                    </button>
                  </div>
                )}
              </div>

              {sb.my_status === 'accepted' && (
                <>
                  {/* Progress Bar */}
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-700">
                        Shared Spending: {formatMoney(sb.total_spent)} ({pct}%)
                      </span>
                      <span className="text-slate-500">
                        Remaining: <strong>{formatMoney(sb.remaining)}</strong>
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct >= 100 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Members & Expenses */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" /> Participants ({sb.members.length})
                      </h3>
                      <div className="space-y-2">
                        {sb.members.map((m) => (
                          <div
                            key={m.user_id}
                            className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-semibold text-slate-900">{m.name}</div>
                              <div className="text-slate-500">{m.email}</div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                                  m.status === 'accepted'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {m.role === 'owner' ? 'Owner' : m.status}
                              </span>
                              {sb.my_role === 'owner' && m.role !== 'owner' && (
                                <button
                                  onClick={() => handleRemoveMember(sb.id, m.user_id, m.name)}
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                                  title="Remove member"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                        Shared Expenses & Split Breakdown
                      </h3>
                      <div className="space-y-3">
                        {sb.expenses.map((ex) => (
                          <div key={ex.id} className="p-4 rounded-xl border border-slate-200/80 bg-white space-y-2">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="font-semibold text-slate-900 text-sm">{ex.description}</div>
                                <div className="text-xs text-slate-500">
                                  Paid by <strong>{ex.paid_by_name}</strong> on {ex.date} · Split: {ex.split_type}
                                </div>
                              </div>
                              <div className="font-bold text-slate-900">{formatMoney(ex.amount)}</div>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {ex.splits.map((sp) => (
                                <div
                                  key={sp.id}
                                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                                >
                                  <span className="font-medium text-slate-700">{sp.name}:</span>
                                  <span className="font-bold text-slate-900">{formatMoney(sp.share_amount)}</span>
                                  {sp.is_settled ? (
                                    <span className="text-emerald-600 font-semibold">Settled</span>
                                  ) : (
                                    <button
                                      onClick={() => handleSettle(sp.id)}
                                      className="text-emerald-700 underline font-semibold"
                                    >
                                      Settle
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                        {sb.expenses.length === 0 && (
                          <div className="text-xs text-slate-400 py-6 text-center">No shared expenses recorded yet.</div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Create Shared Budget Modal */}
      <Modal open={createOpen} title="Create Shared Budget" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Shared Budget Name</label>
            <input
              type="text"
              required
              value={newForm.name}
              onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
              placeholder="e.g., Family Household, Alex Weekend Trip"
              className="input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Spending Limit ($)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={newForm.limit_amount}
                onChange={(e) => setNewForm({ ...newForm, limit_amount: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Period</label>
              <select value={newForm.period} onChange={(e) => setNewForm({ ...newForm, period: e.target.value })} className="input">
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Shared Budget</button>
          </div>
        </form>
      </Modal>

      {/* Invite Member Modal */}
      <Modal open={Boolean(inviteTarget)} title={`Invite Member — ${inviteTarget?.name}`} onClose={() => setInviteTarget(null)}>
        <form onSubmit={handleInvite} className="space-y-4">
          <p className="text-xs text-slate-500">
            Enter the email of a registered Smart Budget user (e.g., <code>salah@smartbudget.ai</code> or <code>rana@smartbudget.ai</code>).
          </p>
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="member@smartbudget.ai"
            className="input"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInviteTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Send Invitation</button>
          </div>
        </form>
      </Modal>

      {/* Record Shared Expense Modal */}
      <Modal open={Boolean(expenseTarget)} title={`Record Shared Expense — ${expenseTarget?.name}`} onClose={() => setExpenseTarget(null)}>
        <form onSubmit={handleAddExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
            <input
              type="text"
              required
              value={expForm.description}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
              placeholder="e.g., Group Dinner, Utility Bill"
              className="input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Total Amount ($)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={expForm.amount}
                onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={expForm.date}
                onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                className="input"
              />
            </div>
          </div>
          <p className="text-xs text-slate-500">
            The expense will be automatically split equally across all accepted members of this shared budget.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExpenseTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save & Split Expense</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
