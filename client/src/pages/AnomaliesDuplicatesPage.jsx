import React, { useEffect, useState } from 'react';
import { AlertTriangle, Copy, CheckCircle2, Trash2 } from 'lucide-react';
import { api, formatMoney } from '../api/client';

export default function AnomaliesDuplicatesPage() {
  const [tab, setTab] = useState('all'); // 'all' | 'anomaly' | 'duplicate'
  const [flags, setFlags] = useState([]);
  const [msg, setMsg] = useState('');

  const load = () => {
    const qs = tab === 'all' ? '' : `?flag_type=${tab}`;
    api.get(`/api/smart/flags${qs}`).then(setFlags);
  };

  useEffect(() => {
    load();
  }, [tab]);

  const resolve = async (id, action) => {
    const res = await api.post(`/api/smart/flags/${id}/resolve`, { action });
    setMsg(res.message);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Anomalies & Duplicates</h1>
          <p className="text-sm text-slate-500">
            Review ML-detected unusual transactions (FR-20) and potential duplicate records (FR-21).
          </p>
        </div>
        <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1">
          {[
            ['all', 'All Flags'],
            ['anomaly', 'Anomalies'],
            ['duplicate', 'Duplicates'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                tab === k ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}

      <div className="space-y-4">
        {flags.map((f) => (
          <div
            key={f.id}
            className={`card p-5 border-l-4 ${
              f.flag_type === 'anomaly' ? 'border-l-rose-500' : 'border-l-amber-500'
            } ${f.status !== 'open' ? 'opacity-65' : ''}`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  {f.flag_type === 'anomaly' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Unusual Activity (Anomaly)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-semibold">
                      <Copy className="w-3.5 h-3.5" /> Potential Duplicate
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 capitalize">
                    {f.status}
                  </span>
                </div>
                <div className="font-bold text-slate-900 text-base">
                  {f.txn_description} — <span className="text-rose-600">{formatMoney(f.txn_amount)}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Date: {f.txn_date} · Category: {f.txn_category || 'Uncategorized'} · Account: {f.txn_account}
                </div>
                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <strong>Detection Reason:</strong> {f.reason}
                </p>
                {f.related_description && (
                  <p className="text-xs text-amber-800">
                    Matched with existing record: <strong>{f.related_description}</strong> ({formatMoney(f.related_amount)} on {f.related_date})
                  </p>
                )}
              </div>

              {f.status === 'open' && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  {f.flag_type === 'anomaly' ? (
                    <button onClick={() => resolve(f.id, 'reviewed')} className="btn-primary">
                      <CheckCircle2 className="w-4 h-4" /> Legitimate (Mark Reviewed)
                    </button>
                  ) : (
                    <>
                      <button onClick={() => resolve(f.id, 'keep_both')} className="btn-secondary">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Keep Both
                      </button>
                      <button onClick={() => resolve(f.id, 'remove_duplicate')} className="btn-danger">
                        <Trash2 className="w-4 h-4" /> Remove Duplicate
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {flags.length === 0 && (
          <div className="card p-12 text-center text-slate-400 text-sm">
            No anomalies or duplicates detected. Your financial records look clean!
          </div>
        )}
      </div>
    </div>
  );
}
