import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, ArrowLeftRight, BrainCircuit, AlertTriangle, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client';

export default function AdminDashboardPage() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    api.get('/api/admin/overview').then(setStats);
  }, []);

  if (!stats) return <div className="py-12 text-center text-slate-500">Loading admin metrics...</div>;

  const cards = [
    { label: 'Registered Users', val: stats.total_users, icon: Users, color: 'bg-emerald-50 text-emerald-700' },
    { label: 'Total Transactions', val: stats.total_transactions, icon: ArrowLeftRight, color: 'bg-sky-50 text-sky-700' },
    { label: 'Pending ML Corrections', val: stats.pending_corrections, icon: BrainCircuit, color: 'bg-amber-50 text-amber-700' },
    { label: 'Open Anomaly Flags', val: stats.open_anomalies, icon: AlertTriangle, color: 'bg-rose-50 text-rose-700' },
    { label: 'Emails Dispatched', val: stats.total_emails_sent, icon: Mail, color: 'bg-purple-50 text-purple-700' },
    { label: 'Shared Budgets', val: stats.total_shared_budgets, icon: ShieldCheck, color: 'bg-teal-50 text-teal-700' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Administrator System Overview</h1>
        <p className="text-sm text-slate-500">
          Monitor platform usage, ML categorization performance, and system services.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map(({ label, val, icon: Icon, color }) => (
          <div key={label} className="card p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500">{label}</div>
              <div className="text-3xl font-bold text-slate-900 mt-1">{val}</div>
            </div>
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${color}`}>
              <Icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      {stats.active_model && (
        <div className="card p-6 bg-gradient-to-r from-[#0d1914] to-emerald-950 text-white border-none">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Active Production ML Categorization Model (S-6)
              </div>
              <h2 className="text-2xl font-bold mt-1">
                Version {stats.active_model.version} — scikit-learn TF-IDF + Logistic Regression
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                Trained by {stats.active_model.trained_by} on {stats.active_model.training_samples} samples ({stats.active_model.trained_at})
              </p>
            </div>
            <Link
              to="/admin/ml"
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm text-center"
            >
              Manage & Retrain Model →
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
            {[
              ['Accuracy', `${(stats.active_model.accuracy * 100).toFixed(1)}%`],
              ['Macro Precision', `${(stats.active_model.precision_score * 100).toFixed(1)}%`],
              ['Macro Recall', `${(stats.active_model.recall_score * 100).toFixed(1)}%`],
              ['Macro F1-Score', `${(stats.active_model.macro_f1 * 100).toFixed(1)}%`],
            ].map(([k, v]) => (
              <div key={k} className="p-3.5 rounded-xl bg-white/10">
                <div className="text-xs text-emerald-200">{k}</div>
                <div className="text-xl font-bold mt-0.5">{v}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
