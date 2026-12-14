import React, { useEffect, useState } from 'react';
import { Database, Mail, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';

export default function AdminLogsPage() {
  const [data, setData] = useState(null);

  const load = () => api.get('/api/admin/logs').then(setData);
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">SQLite Database & Email Gateway Logs</h1>
          <p className="text-sm text-slate-500">
            Live SQLite table row counts and dispatched Email Service Provider messages.
          </p>
        </div>
        <button onClick={load} className="btn-secondary">
          <RefreshCw className="w-4 h-4" /> Refresh Live Stats
        </button>
      </div>

      {/* Live SQLite Table Stats */}
      <div className="card p-6">
        <div className="flex items-center gap-2 font-semibold text-slate-900 mb-4">
          <Database className="w-5 h-5 text-emerald-600" /> Live SQLite Database Tables (smart_budget.db)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {(data?.database_tables || []).map((t) => (
            <div key={t.table} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs font-mono text-slate-500 truncate">{t.table}</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">{t.rows}</div>
              <div className="text-[10px] text-slate-400">rows persisted</div>
            </div>
          ))}
        </div>
      </div>

      {/* Email Gateway Delivery Log */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <Mail className="w-5 h-5 text-emerald-600" />
          <h2 className="font-semibold text-slate-900">Email Gateway Delivery Log (IEmailGW)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-400">
              <tr>
                <th className="p-4 text-left">Recipient</th>
                <th className="p-4 text-left">Type</th>
                <th className="p-4 text-left">Subject & Body</th>
                <th className="p-4 text-left">Sent At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.emails || []).map((em) => (
                <tr key={em.id}>
                  <td className="p-4 font-medium text-slate-900">{em.recipient_email}</td>
                  <td className="p-4">
                    <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700">
                      {em.type}
                    </span>
                  </td>
                  <td className="p-4 text-xs">
                    <div className="font-semibold text-slate-800">{em.subject}</div>
                    <div className="text-slate-500 mt-0.5">{em.body}</div>
                  </td>
                  <td className="p-4 text-xs text-slate-400 whitespace-nowrap">{em.sent_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
