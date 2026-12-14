import React, { useEffect, useState } from 'react';
import { Plus, Wallet, Pencil, Trash2, ArrowRightLeft } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import Modal from '../components/Modal';

export default function AccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [currencies, setCurrencies] = useState(['USD', 'EGP', 'EUR', 'GBP', 'SAR']);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', type: 'Bank Account', balance: '', currency: 'USD' });

  // Currency Converter (FR-04)
  const [convAmount, setConvAmount] = useState('100');
  const [fromCur, setFromCur] = useState('USD');
  const [toCur, setToCur] = useState('EGP');
  const [convResult, setConvResult] = useState(null);

  const load = async () => {
    const [accs, cur] = await Promise.all([api.get('/api/accounts'), api.get('/api/currencies')]);
    setAccounts(accs);
    if (cur.supported) setCurrencies(cur.supported);
  };

  useEffect(() => {
    load();
  }, []);

  const handleConvert = async (e) => {
    e.preventDefault();
    const res = await api.get(
      `/api/currencies/convert?amount=${convAmount}&from_currency=${fromCur}&to_currency=${toCur}`
    );
    setConvResult(res);
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', type: 'Bank Account', balance: '0', currency: 'USD' });
    setModalOpen(true);
  };

  const openEdit = (a) => {
    setEditing(a);
    setForm({ name: a.name, type: a.type, balance: a.balance, currency: a.currency });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const payload = { ...form, balance: Number(form.balance) };
    if (editing) {
      await api.put(`/api/accounts/${editing.id}`, payload);
    } else {
      await api.post('/api/accounts', payload);
    }
    setModalOpen(false);
    load();
  };

  const handleDelete = async (a) => {
    if (!window.confirm(`Delete "${a.name}" and its linked transactions?`)) return;
    await api.delete(`/api/accounts/${a.id}`);
    load();
  };

  const totalBalance = accounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Financial Accounts</h1>
          <p className="text-sm text-slate-500">
            Track balances across bank accounts, credit cards, cash wallets, and currencies.
          </p>
        </div>
        <button onClick={openAdd} className="btn-primary">
          <Plus className="w-4 h-4" /> Add account
        </button>
      </div>

      {/* Total Banner */}
      <div className="card p-6 bg-gradient-to-r from-emerald-700 to-teal-700 text-white border-none">
        <div className="text-xs uppercase tracking-wider text-emerald-100 font-semibold">
          Consolidated Net Balance
        </div>
        <div className="text-3xl font-bold mt-1">{formatMoney(totalBalance, 'USD')}</div>
        <div className="text-xs text-emerald-100 mt-1">{accounts.length} active financial accounts</div>
      </div>

      {/* Accounts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {accounts.map((a) => (
          <div key={a.id} className="card p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(a)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(a)} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">{a.type}</div>
              <div className="font-bold text-slate-900 text-lg">{a.name}</div>
            </div>
            <div className="text-2xl font-bold text-emerald-700">
              {formatMoney(a.balance, a.currency)}
            </div>
            <div className="text-xs text-slate-400">{a.transaction_count || 0} recorded transactions</div>
          </div>
        ))}
      </div>

      {/* Live Currency Converter (FR-04) */}
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <ArrowRightLeft className="w-5 h-5 text-emerald-600" />
          <h2 className="font-semibold text-slate-900">Currency Converter (Exchange Rate Service)</h2>
        </div>
        <form onSubmit={handleConvert} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Amount</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={convAmount}
              onChange={(e) => setConvAmount(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">From</label>
            <select value={fromCur} onChange={(e) => setFromCur(e.target.value)} className="input">
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">To</label>
            <select value={toCur} onChange={(e) => setToCur(e.target.value)} className="input">
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <button type="submit" className="btn-primary">Convert</button>
        </form>
        {convResult && (
          <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
            <div className="text-sm text-emerald-900">
              <strong>{formatMoney(convResult.amount, convResult.from_currency)}</strong> ={' '}
              <strong className="text-lg">{formatMoney(convResult.converted_amount, convResult.to_currency)}</strong>
            </div>
            <div className="text-xs text-emerald-700">
              Rate: 1 {convResult.from_currency} = {convResult.rate} {convResult.to_currency}
            </div>
          </div>
        )}
      </div>

      <Modal open={modalOpen} title={editing ? 'Edit Financial Account' : 'Add Financial Account'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Account Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., CIB Savings Account"
              className="input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Account Type</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="input">
                <option>Bank Account</option>
                <option>Credit Card</option>
                <option>Cash</option>
                <option>Savings</option>
                <option>Investment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Currency</label>
              <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="input">
                {currencies.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Balance</label>
            <input
              type="number"
              step="0.01"
              required
              value={form.balance}
              onChange={(e) => setForm({ ...form, balance: e.target.value })}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Save Changes' : 'Add Account'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
