import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { api, formatMoney } from '../api/client';

export default function ForecastingPage() {
  const [monthsAhead, setMonthsAhead] = useState(1);
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get(`/api/smart/forecast?months_ahead=${monthsAhead}`).then(setData);
  }, [monthsAhead]);

  if (!data) return <div className="py-16 text-center text-slate-500">Generating ML forecast...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Spending forecast</h1>
          <p className="text-sm text-slate-500">
            Plan ahead with ML time-series estimates from your historical spending.
          </p>
        </div>
        <select
          value={monthsAhead}
          onChange={(e) => setMonthsAhead(Number(e.target.value))}
          className="input w-auto"
        >
          <option value={1}>Next month</option>
          <option value={2}>In 2 months</option>
          <option value={3}>In 3 months</option>
        </select>
      </div>

      {!data.has_enough_data ? (
        <div className="card p-10 text-center text-slate-500">{data.message}</div>
      ) : (
        <>
          {/* 4 KPI Cards matching Proposal Mockup Page 44 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-5">
              <div className="text-xs font-medium text-slate-500">Expected expenses</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(data.expected_expenses)}
              </div>
              <div className="text-xs text-slate-400 mt-1">Forecast for selected future period</div>
            </div>
            <div className="card p-5">
              <div className="text-xs font-medium text-slate-500">Current budget</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(data.current_budget)}
              </div>
              <span
                className={`inline-block mt-1.5 px-2 py-0.5 rounded-full text-xs font-semibold ${
                  data.room_remaining >= 0
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                {data.room_remaining >= 0
                  ? `Room remaining: ${formatMoney(data.room_remaining)}`
                  : `Projected overspend: ${formatMoney(Math.abs(data.room_remaining))}`}
              </span>
            </div>
            <div className="card p-5">
              <div className="text-xs font-medium text-slate-500">Expected change</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {data.expected_change_pct > 0 ? '+' : ''}
                {data.expected_change_pct}%
              </div>
              <div className="text-xs text-rose-500 mt-1">Compared with latest month</div>
            </div>
            <div className="card p-5">
              <div className="text-xs font-medium text-slate-500">Forecast confidence</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{data.confidence}</div>
              <div className="text-xs text-slate-400 mt-1">Based on historical depth</div>
            </div>
          </div>

          {/* Charts + Category Forecast */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-slate-900">Actual vs forecast</h2>
                <span className="text-xs font-semibold text-slate-400">USD</span>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(val) => formatMoney(val)} />
                    <Bar dataKey="income" name="Income" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses / Forecast" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="text-[11px] text-slate-400 mt-2">* Future periods marked with asterisk are ML estimates.</div>
            </div>

            <div className="card p-6">
              <h2 className="font-semibold text-slate-900 mb-4">Forecast by category vs Budget</h2>
              <div className="space-y-4">
                {data.by_category.map((c) => {
                  const maxVal = Math.max(...data.by_category.map((x) => x.predicted_amount), 1);
                  const widthPct = Math.round((c.predicted_amount / maxVal) * 100);
                  return (
                    <div key={c.category_name}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <div className="flex items-center gap-2 font-semibold text-slate-800">
                          <span>{c.category_name}</span>
                          {c.exceeds_budget && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px]">
                              <AlertTriangle className="w-3 h-3" /> Exceeds ${c.budget_limit} budget
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-slate-900">{formatMoney(c.predicted_amount)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${c.exceeds_budget ? 'bg-rose-500' : 'bg-emerald-500'}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      {c.budget_limit !== null && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Budget limit: {formatMoney(c.budget_limit)} ·{' '}
                          {c.remaining_projected >= 0
                            ? `${formatMoney(c.remaining_projected)} projected remaining`
                            : `${formatMoney(Math.abs(c.remaining_projected))} projected over limit`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
