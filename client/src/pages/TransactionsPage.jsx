import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Download,
  Pencil,
  Trash2,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { api, formatMoney } from '../api/client';
import Modal from '../components/Modal';

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters (FR-07)
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [accFilter, setAccFilter] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState('desc');

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    account_id: '',
    category_id: '',
    type: 'expense',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    description: '',
  });
  const [prediction, setPrediction] = useState(null);
  const [feedbackBanner, setFeedbackBanner] = useState(null);
  const [formError, setFormError] = useState('');

  // CSV Import Modal (FR-08)
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState(null);
  const [importLoading, setImportLoading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (typeFilter) params.set('type', typeFilter);
      if (catFilter) params.set('category_id', catFilter);
      if (accFilter) params.set('account_id', accFilter);
      params.set('sort_by', sortBy);
      params.set('sort_dir', sortDir);

      const [txns, cats, accs] = await Promise.all([
        api.get(`/api/transactions?${params.toString()}`),
        api.get('/api/categories'),
        api.get('/api/accounts'),
      ]);
      setTransactions(txns);
      setCategories(cats);
      setAccounts(accs);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [search, typeFilter, catFilter, accFilter, sortBy, sortDir]);

  // Live ML Prediction as user types description (FR-17)
  useEffect(() => {
    if (!modalOpen || editing || form.description.trim().length < 4) {
      setPrediction(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.post('/api/smart/predict-category', {
          description: form.description,
        });
        setPrediction(res);
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  }, [form.description, modalOpen, editing]);

  const openAdd = () => {
    setEditing(null);
    setFormError('');
    setPrediction(null);
    setForm({
      account_id: accounts[0]?.id || '',
      category_id: '',
      type: 'expense',
      amount: '',
      date: new Date().toISOString().slice(0, 10),
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (t) => {
    setEditing(t);
    setFormError('');
    setPrediction(null);
    setForm({
      account_id: t.account_id,
      category_id: t.category_id || '',
      type: t.type,
      amount: t.amount,
      date: t.date,
      description: t.description,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      const payload = {
        account_id: Number(form.account_id),
        category_id: form.category_id ? Number(form.category_id) : null,
        type: form.type,
        amount: Number(form.amount),
        date: form.date,
        description: form.description,
      };
      if (editing) {
        await api.put(`/api/transactions/${editing.id}`, payload);
        setFeedbackBanner({ type: 'success', text: 'Transaction updated and account balance recalculated.' });
      } else {
        const res = await api.post('/api/transactions', payload);
        const warnings = [];
        if (res.duplicate_warning) warnings.push(`Duplicate flagged: ${res.duplicate_warning.reason}`);
        if (res.anomaly_warning) warnings.push(`Anomaly flagged: ${res.anomaly_warning.reason}`);
        setFeedbackBanner({
          type: warnings.length ? 'warning' : 'success',
          text: warnings.length
            ? `Transaction saved with smart alerts — ${warnings.join(' | ')}`
            : `Transaction saved! Account balance updated.`,
        });
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this transaction? The account balance will be recalculated.')) return;
    await api.delete(`/api/transactions/${id}`);
    loadData();
  };

  const handleExportCsv = async () => {
    const csvText = await api.get('/api/data/export/transactions');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_budget_transactions.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/api/data/import/preview', fd);
      setImportPreview(res);
    } catch (err) {
      alert(err.message);
    } finally {
      setImportLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview?.valid_rows?.length) return;
    const items = importPreview.valid_rows.map((r) => ({
      date: r.date,
      description: r.description,
      type: r.type,
      amount: r.amount,
      account_id: r.account_id || accounts[0]?.id,
      category_id: r.predicted_category_id,
      predicted_category_id: r.predicted_category_id,
      prediction_confidence: r.prediction_confidence,
    }));
    const res = await api.post('/api/data/import/confirm', { items });
    setFeedbackBanner({ type: 'success', text: res.message });
    setImportOpen(false);
    setImportPreview(null);
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Transactions</h1>
          <p className="text-sm text-slate-500">One place for every income and expense.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setImportOpen(true)} className="btn-secondary">
            <Upload className="w-4 h-4" /> Import CSV
          </button>
          <button onClick={handleExportCsv} className="btn-secondary">
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button onClick={openAdd} className="btn-primary">
            <Plus className="w-4 h-4" /> Add transaction
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between ${
            feedbackBanner.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackBanner.text}</span>
          </div>
          <button onClick={() => setFeedbackBanner(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filter Bar (FR-07) */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search transactions..."
            className="input pl-9"
          />
        </div>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="input w-auto">
          <option value="">All types</option>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </select>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="input w-auto">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select value={accFilter} onChange={(e) => setAccFilter(e.target.value)} className="input w-auto">
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [s, d] = e.target.value.split(':');
            setSortBy(s);
            setSortDir(d);
          }}
          className="input w-auto"
        >
          <option value="date:desc">Newest first</option>
          <option value="date:asc">Oldest first</option>
          <option value="amount:desc">Highest amount</option>
          <option value="amount:asc">Lowest amount</option>
        </select>
        {(search || typeFilter || catFilter || accFilter) && (
          <button
            onClick={() => {
              setSearch('');
              setTypeFilter('');
              setCatFilter('');
              setAccFilter('');
            }}
            className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Transactions Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3 text-left">Date</th>
                <th className="px-5 py-3 text-left">Description</th>
                <th className="px-5 py-3 text-left">Category</th>
                <th className="px-5 py-3 text-left">Type</th>
                <th className="px-5 py-3 text-left">Account</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">{t.date}</td>
                  <td className="px-5 py-3.5 font-medium text-slate-900">
                    <div>{t.description}</div>
                    {t.needs_manual_review === 1 && (
                      <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                        Needs manual review
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                      {t.category_name || 'Uncategorized'}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 capitalize text-slate-600">{t.type}</td>
                  <td className="px-5 py-3.5 text-slate-600">{t.account_name}</td>
                  <td
                    className={`px-5 py-3.5 text-right font-semibold whitespace-nowrap ${
                      t.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {t.type === 'income' ? '+' : '-'}
                    {formatMoney(t.amount, t.currency)}
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <button
                      onClick={() => openEdit(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium mr-1.5"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                    <button
                      onClick={() => handleDelete(t.id)}
                      className="inline-flex items-center p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && transactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                    No transactions match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 text-xs text-slate-500">
          Showing {transactions.length} transaction{transactions.length === 1 ? '' : 's'}
        </div>
      </div>

      {/* Add/Edit Transaction Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Transaction' : 'Add Transaction'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{formError}</div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="input"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="45.20"
                className="input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
            <input
              type="text"
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="e.g., Uber Airport Ride, Carrefour Grocery Store..."
              className="input"
            />
            {prediction?.predicted_category_name && (
              <div className="mt-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-emerald-800">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    ML Suggestion: <strong>{prediction.predicted_category_name}</strong> (
                    {Math.round(prediction.confidence * 100)}% confidence)
                  </span>
                </div>
                {prediction.predicted_category_id && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, category_id: String(prediction.predicted_category_id) })
                    }
                    className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                  >
                    Accept
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Account</label>
              <select
                required
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                className="input"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMoney(a.balance, a.currency)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Category (leave blank for automatic ML categorization)
            </label>
            <select
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="input"
            >
              <option value="">Auto-predict with ML</option>
              {categories
                .filter((c) => c.type === form.type)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editing ? 'Save Changes' : 'Add Transaction'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal (FR-08 & FR-17) */}
      <Modal
        open={importOpen}
        title="Import Financial Data (CSV with ML Categorization)"
        onClose={() => {
          setImportOpen(false);
          setImportPreview(null);
        }}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Upload a CSV with columns: <code>date,description,type,amount</code>. Smart Budget
            validates rows, flags potential duplicates, and predicts categories automatically.
          </p>
          <input
            type="file"
            accept=".csv"
            onChange={handleCsvUpload}
            className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-semibold hover:file:bg-emerald-100"
          />
          {importLoading && <div className="text-sm text-slate-500">Analyzing CSV...</div>}

          {importPreview && (
            <div className="space-y-3">
              <div className="flex gap-3 text-xs font-semibold">
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
                  Valid: {importPreview.valid_count}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700">
                  Invalid: {importPreview.invalid_count}
                </span>
              </div>

              {importPreview.valid_rows.length > 0 && (
                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="p-2 text-left">Date</th>
                        <th className="p-2 text-left">Description</th>
                        <th className="p-2 text-left">ML Category</th>
                        <th className="p-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importPreview.valid_rows.map((r, i) => (
                        <tr key={i}>
                          <td className="p-2">{r.date}</td>
                          <td className="p-2">
                            {r.description}
                            {r.potential_duplicate && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                                Duplicate?
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-emerald-700 font-medium">
                            {r.predicted_category_name || 'Manual Review'}
                          </td>
                          <td className="p-2 text-right font-semibold">${r.amount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => {
                    setImportOpen(false);
                    setImportPreview(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmImport}
                  disabled={!importPreview.valid_count}
                  className="btn-primary"
                >
                  Import {importPreview.valid_count} Valid Record(s)
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
