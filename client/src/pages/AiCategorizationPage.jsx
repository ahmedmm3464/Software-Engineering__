import React, { useEffect, useState } from 'react';
import { Sparkles, Check, Edit3, Cpu } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import Modal from '../components/Modal';

export default function AiCategorizationPage() {
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [testDesc, setTestDesc] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [correctTxn, setCorrectTxn] = useState(null);
  const [newCatId, setNewCatId] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const [d, c] = await Promise.all([api.get('/api/smart/categorization'), api.get('/api/categories')]);
    setData(d);
    setCategories(c);
  };

  useEffect(() => {
    load();
  }, []);

  const handleTest = async (e) => {
    e.preventDefault();
    if (!testDesc.trim()) return;
    const res = await api.post('/api/smart/predict-category', { description: testDesc });
    setTestResult(res);
  };

  const handleAccept = async (txnId) => {
    await api.post(`/api/smart/categorization/${txnId}/accept`, {});
    setMsg('Prediction accepted and saved.');
    load();
  };

  const handleCorrect = async (e) => {
    e.preventDefault();
    const res = await api.post(`/api/smart/categorization/${correctTxn.id}/correct`, {
      category_id: Number(newCatId),
      feedback_reason: reason,
    });
    setMsg(res.message);
    setCorrectTxn(null);
    setReason('');
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Transaction Categorization</h1>
          <p className="text-sm text-slate-500">
            scikit-learn TF-IDF + Logistic Regression trained on 2,000 real US bank transactions (<code>misatadata/us-bank-transactions</code>) + your corrections.
          </p>
        </div>
        {data?.active_model && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
            <Cpu className="w-4 h-4" />
            Active Model {data.active_model.version} · Macro-F1: {(data.active_model.macro_f1 * 100).toFixed(1)}%
          </div>
        )}
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}

      {/* Live ML Tester */}
      <div className="card p-6">
        <div className="flex items-center gap-2 font-semibold text-slate-900 mb-3">
          <Sparkles className="w-5 h-5 text-emerald-600" /> Test Live ML Category Predictor
        </div>
        <form onSubmit={handleTest} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={testDesc}
            onChange={(e) => setTestDesc(e.target.value)}
            placeholder="Try: 'Starbucks Latte', 'Uber Airport', 'Pharmacy Medicine', 'Coursera ML'..."
            className="input flex-1"
          />
          <button type="submit" className="btn-primary">Predict Category</button>
        </form>
        {testResult && (
          <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              Predicted Category:{' '}
              <strong className="text-emerald-700">
                {testResult.predicted_category_name || 'Manual Review Required'}
              </strong>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                Confidence: {Math.round(testResult.confidence * 100)}%
              </span>
              {testResult.needs_manual_review && (
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold">
                  Low Confidence → Manual Categorization
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Review Predicted Transactions */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">Review Predicted Categories</h2>
          <p className="text-xs text-slate-500">
            Accept predictions or submit corrections (corrections are queued for Admin model retraining).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-400 border-b border-slate-100">
              <tr>
                <th className="px-5 py-3 text-left">Description</th>
                <th className="px-5 py-3 text-left">Amount</th>
                <th className="px-5 py-3 text-left">Predicted</th>
                <th className="px-5 py-3 text-left">Confidence</th>
                <th className="px-5 py-3 text-left">Current Category</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.transactions || []).slice(0, 15).map((t) => (
                <tr key={t.id} className={t.needs_manual_review ? 'bg-amber-50/40' : ''}>
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {t.description}
                    {t.needs_manual_review === 1 && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                        Manual Review
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 font-semibold">{formatMoney(t.amount)}</td>
                  <td className="px-5 py-3 text-emerald-700 font-medium">
                    {t.predicted_category_name || '—'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500">
                    {t.prediction_confidence ? `${Math.round(t.prediction_confidence * 100)}%` : '—'}
                  </td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700">
                      {t.category_name || 'Uncategorized'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    {t.prediction_accepted === 1 ? (
                      <span className="text-xs font-semibold text-emerald-600 mr-2">Accepted</span>
                    ) : (
                      <button
                        onClick={() => handleAccept(t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold mr-1.5"
                      >
                        <Check className="w-3 h-3" /> Accept
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setCorrectTxn(t);
                        setNewCatId(String(t.category_id || categories[0]?.id || ''));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold"
                    >
                      <Edit3 className="w-3 h-3" /> Correct
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Corrections History */}
      <div className="card p-6">
        <h2 className="font-semibold text-slate-900 mb-3">Your Submitted ML Corrections (FR-18)</h2>
        <div className="space-y-2">
          {(data?.corrections || []).map((c) => (
            <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900">{c.description}</span>
                <span className="mx-2 text-slate-400">·</span>
                <span className="line-through text-rose-500">{c.predicted_category_name}</span>
                <span className="mx-1.5">→</span>
                <span className="font-semibold text-emerald-700">{c.corrected_category_name}</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                  c.status === 'approved'
                    ? 'bg-emerald-100 text-emerald-800'
                    : c.status === 'rejected'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {c.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      <Modal open={Boolean(correctTxn)} title="Correct Transaction Category" onClose={() => setCorrectTxn(null)}>
        <form onSubmit={handleCorrect} className="space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-600">
            Transaction: <strong className="text-slate-900">{correctTxn?.description}</strong> (Predicted:{' '}
            {correctTxn?.predicted_category_name || 'None'})
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Correct Category</label>
            <select value={newCatId} onChange={(e) => setNewCatId(e.target.value)} className="input">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.type})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Feedback Reason (optional)</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Pharmacy items belong to Healthcare"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrectTxn(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save Correction</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
