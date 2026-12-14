import React, { useEffect, useState } from 'react';
import { Lightbulb, Sparkles, TrendingUp, TrendingDown } from 'lucide-react';
import { api, formatMoney } from '../api/client';

export default function SmartInsightsPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/api/analytics/insights').then(setData);
  }, []);

  if (!data) return <div className="py-16 text-center text-slate-500">Analyzing spending patterns...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Smart Insights & Saving Suggestions</h1>
          <p className="text-sm text-slate-500">
            Personalized analysis of your historical spending habits and opportunities to save.
          </p>
        </div>
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-sm font-semibold">
          Potential Savings: {formatMoney(data.potential_total_savings)}/mo
        </div>
      </div>

      {/* Key Insights */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.insights.map((ins, i) => (
          <div key={i} className="card p-5 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-emerald-600" />
                <h3 className="font-semibold text-slate-900 text-sm">{ins.title}</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{ins.summary}</p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
                ins.severity === 'danger'
                  ? 'bg-rose-50 text-rose-700'
                  : ins.severity === 'warning'
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {ins.metric}
            </span>
          </div>
        ))}
      </div>

      {/* Actionable Saving Suggestions */}
      <div className="card p-6">
        <div className="flex items-center gap-2 font-semibold text-slate-900 mb-4">
          <Sparkles className="w-5 h-5 text-emerald-600" /> Personalized Saving Suggestions
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.suggestions.map((s, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-950 text-sm">{s.title}</span>
                <span className="text-xs font-bold text-emerald-700">
                  Save ~{formatMoney(s.estimated_monthly_savings)}
                </span>
              </div>
              <p className="text-xs text-slate-600">{s.description}</p>
            </div>
          ))}
          {data.suggestions.length === 0 && (
            <div className="text-sm text-slate-400">Your spending is balanced and within all targets!</div>
          )}
        </div>
      </div>

      {/* Month-over-Month Category Trends */}
      <div className="card p-6">
        <h2 className="font-semibold text-slate-900 mb-4">Category Spending Trends (Latest vs Previous Month)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-400">
              <tr>
                <th className="p-3 text-left">Category</th>
                <th className="p-3 text-right">Previous Month</th>
                <th className="p-3 text-right">Latest Month</th>
                <th className="p-3 text-right">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.trends.map((t) => (
                <tr key={t.category}>
                  <td className="p-3 font-medium text-slate-900">{t.category}</td>
                  <td className="p-3 text-right text-slate-500">{formatMoney(t.previous)}</td>
                  <td className="p-3 text-right font-semibold">{formatMoney(t.current)}</td>
                  <td className="p-3 text-right">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        t.diff > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {t.diff > 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                      {t.diff > 0 ? '+' : ''}
                      {formatMoney(t.diff)} ({t.change_pct}%)
                    </span>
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
