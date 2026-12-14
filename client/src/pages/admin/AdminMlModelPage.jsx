import React, { useEffect, useState } from 'react';
import { RefreshCw, Check, X, Cpu } from 'lucide-react';
import { api } from '../../api/client';

export default function AdminMlModelPage() {
  const [data, setData] = useState(null);
  const [retraining, setRetraining] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/api/admin/ml/models').then(setData);
  useEffect(() => {
    load();
  }, []);

  const reviewCorrection = async (id, status) => {
    const res = await api.put(`/api/admin/ml/corrections/${id}`, { status });
    setMsg(res.message);
    load();
  };

  const handleRetrain = async () => {
    setRetraining(true);
    setMsg('');
    try {
      const res = await api.post('/api/admin/ml/retrain', {});
      setMsg(`${res.message} Macro-F1: ${(res.model.macro_f1 * 100).toFixed(1)}%`);
      load();
    } finally {
      setRetraining(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ML Model Governance & Retraining</h1>
          <p className="text-sm text-slate-500">
            Review user category corrections, approve training samples, and retrain the scikit-learn model on real bank data.
          </p>
        </div>
        <button onClick={handleRetrain} disabled={retraining} className="btn-primary">
          <RefreshCw className={`w-4 h-4 ${retraining ? 'animate-spin' : ''}`} />
          {retraining ? 'Retraining & Evaluating...' : 'Retrain ML Model Now'}
        </button>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}

      {data?.dataset_info && (
        <div className="card p-5 bg-slate-900 text-white border-none grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-emerald-400 font-semibold uppercase tracking-wider mb-1">Real Training Dataset</div>
            <div className="font-bold text-sm">{data.dataset_info.source}</div>
            <div className="text-slate-400 mt-0.5 font-mono">{data.dataset_info.file}</div>
          </div>
          <div>
            <div className="text-emerald-400 font-semibold uppercase tracking-wider mb-1">Categorization & Anomaly ML</div>
            <div className="text-slate-200">{data.dataset_info.algorithm}</div>
            <div className="text-slate-400 mt-0.5">{data.dataset_info.anomaly_algorithm}</div>
          </div>
          <div>
            <div className="text-emerald-400 font-semibold uppercase tracking-wider mb-1">Forecasting & Dataset Size</div>
            <div className="text-slate-200">{data.dataset_info.forecasting_algorithm}</div>
            <div className="text-emerald-300 font-bold mt-0.5">{data.dataset_info.total_records.toLocaleString()} real bank transactions loaded</div>
          </div>
        </div>
      )}

      {/* User Corrections Review Queue */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">User Category Corrections Queue</h2>
          <p className="text-xs text-slate-500">
            Approved corrections are weighted into the training corpus on the next retrain cycle.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-400">
              <tr>
                <th className="p-4 text-left">User</th>
                <th className="p-4 text-left">Transaction Description</th>
                <th className="p-4 text-left">Predicted → Corrected</th>
                <th className="p-4 text-left">Status</th>
                <th className="p-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.corrections || []).map((c) => (
                <tr key={c.id}>
                  <td className="p-4 text-xs">
                    <div className="font-semibold text-slate-900">{c.user_name}</div>
                    <div className="text-slate-400">{c.user_email}</div>
                  </td>
                  <td className="p-4 font-medium text-slate-900">
                    <div>{c.description}</div>
                    {c.feedback_reason && <div className="text-xs text-slate-400">{c.feedback_reason}</div>}
                  </td>
                  <td className="p-4 text-xs">
                    <span className="line-through text-rose-500">{c.predicted_category_name}</span>
                    <span className="mx-1.5">→</span>
                    <span className="font-bold text-emerald-700">{c.corrected_category_name}</span>
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        c.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : c.status === 'rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="p-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => reviewCorrection(c.id, 'approved')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold mr-1.5"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => reviewCorrection(c.id, 'rejected')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confusion Matrix & Per-Class Evaluation Report */}
      {data?.evaluation_report && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className="card p-6 xl:col-span-3 overflow-x-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-semibold text-slate-900">Confusion Matrix (Held-out 20% Test Set)</h2>
                <p className="text-xs text-slate-500">
                  Rows = Actual Category · Columns = Predicted Category ({data.evaluation_report.test_size} test records)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                Accuracy {(data.evaluation_report.accuracy * 100).toFixed(2)}%
              </span>
            </div>

            {(() => {
              const ev = data.evaluation_report;
              const maxVal = Math.max(...ev.confusion_matrix.flat(), 1);
              return (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-slate-400 font-semibold">Actual \ Pred</th>
                      {ev.labels.map((lbl) => (
                        <th key={lbl} className="p-1.5 text-center text-slate-600 font-semibold" title={lbl}>
                          {lbl.slice(0, 6)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ev.labels.map((rowLbl, i) => (
                      <tr key={rowLbl}>
                        <td className="p-2 font-semibold text-slate-700 whitespace-nowrap">{rowLbl}</td>
                        {ev.confusion_matrix[i].map((val, j) => {
                          const intensity = val / maxVal;
                          const isDiag = i === j;
                          const bg = isDiag
                            ? `rgba(5, 150, 105, ${0.12 + intensity * 0.85})`
                            : val > 0
                            ? `rgba(244, 63, 94, ${0.15 + intensity * 0.6})`
                            : '#f8fafc';
                          const txt = isDiag && intensity > 0.45 ? '#ffffff' : val > 0 && !isDiag ? '#9f1239' : '#334155';
                          return (
                            <td
                              key={j}
                              className="p-1.5 text-center font-mono border border-white rounded"
                              style={{ backgroundColor: bg, color: txt, fontWeight: val > 0 ? 700 : 400 }}
                              title={`Actual: ${rowLbl}, Predicted: ${ev.labels[j]} (${val})`}
                            >
                              {val}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })()}
          </div>

          <div className="card p-6 xl:col-span-2 overflow-x-auto">
            <h2 className="font-semibold text-slate-900 mb-1">Per-Class Classification Report</h2>
            <p className="text-xs text-slate-500 mb-4">
              Macro-F1: <strong>{(data.evaluation_report.macro_f1 * 100).toFixed(2)}%</strong> · Weighted-F1:{' '}
              <strong>{(data.evaluation_report.weighted_f1 * 100).toFixed(2)}%</strong>
            </p>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase">
                <tr>
                  <th className="p-2 text-left">Category</th>
                  <th className="p-2 text-right">Prec</th>
                  <th className="p-2 text-right">Rec</th>
                  <th className="p-2 text-right">F1</th>
                  <th className="p-2 text-right">N</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.evaluation_report.per_class.map((row) => (
                  <tr key={row.category}>
                    <td className="p-2 font-semibold text-slate-800">{row.category}</td>
                    <td className="p-2 text-right">{(row.precision * 100).toFixed(1)}%</td>
                    <td className="p-2 text-right">{(row.recall * 100).toFixed(1)}%</td>
                    <td className="p-2 text-right font-bold text-emerald-700">{(row.f1 * 100).toFixed(1)}%</td>
                    <td className="p-2 text-right text-slate-500">{row.support}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Model Version History */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <Cpu className="w-5 h-5 text-emerald-600" />
          <h2 className="font-semibold text-slate-900">ML Model Version & Evaluation History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-400">
              <tr>
                <th className="p-4 text-left">Version</th>
                <th className="p-4 text-right">Samples</th>
                <th className="p-4 text-right">Accuracy</th>
                <th className="p-4 text-right">Precision</th>
                <th className="p-4 text-right">Recall</th>
                <th className="p-4 text-right">Macro-F1</th>
                <th className="p-4 text-left">Trained By</th>
                <th className="p-4 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.models || []).map((m) => (
                <tr key={m.id}>
                  <td className="p-4 font-bold text-slate-900">{m.version}</td>
                  <td className="p-4 text-right">{m.training_samples}</td>
                  <td className="p-4 text-right">{(m.accuracy * 100).toFixed(1)}%</td>
                  <td className="p-4 text-right">{(m.precision_score * 100).toFixed(1)}%</td>
                  <td className="p-4 text-right">{(m.recall_score * 100).toFixed(1)}%</td>
                  <td className="p-4 text-right font-bold text-emerald-700">{(m.macro_f1 * 100).toFixed(1)}%</td>
                  <td className="p-4 text-xs text-slate-500">{m.trained_by}</td>
                  <td className="p-4">
                    {m.is_active ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                        Active
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Archived</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
