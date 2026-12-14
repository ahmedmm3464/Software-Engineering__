import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  ArrowRight,
  Bell,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { api, formatMoney } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function DashboardPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/api/analytics/dashboard?month=${month}`)
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [month]);

  const currency = user?.preferred_currency || 'USD';

  if (loading && !data) {
    return <div className="py-16 text-center text-slate-500">Loading your financial overview...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Greeting & Month Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Good day, {user?.name?.split(' ')[0]}
          </h1>
          <p className="text-sm text-slate-500">
            Here is your financial overview for {month}.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data?.open_flags > 0 && (
            <Link
              to="/anomalies"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold hover:bg-amber-100"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {data.open_flags} Flag{data.open_flags > 1 ? 's' : ''} to review
            </Link>
          )}
          {data?.unread_alerts > 0 && (
            <Link
              to="/budgets"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100"
            >
              <Bell className="w-3.5 h-3.5" />
              {data.unread_alerts} Alert{data.unread_alerts > 1 ? 's' : ''}
            </Link>
          )}
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700"
          />
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
              Active Accounts
            </span>
          </div>
          <div className="text-xs font-medium text-slate-500">Total Balance</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {formatMoney(data?.total_balance, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Across all financial accounts</div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">
              Income
            </span>
          </div>
          <div className="text-xs font-medium text-slate-500">Monthly Income</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {formatMoney(data?.monthly_income, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Net cash flow: {formatMoney(data?.net_cash_flow, currency)}</div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
              Expenses
            </span>
          </div>
          <div className="text-xs font-medium text-slate-500">Monthly Expenses</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {formatMoney(data?.monthly_expenses, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-1">For selected month ({month})</div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <PiggyBank className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
              Goals
            </span>
          </div>
          <div className="text-xs font-medium text-slate-500">Total Savings</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {formatMoney(data?.total_savings, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Saved toward active goals</div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-slate-900">Cash flow</h2>
              <p className="text-xs text-slate-500">Income compared with expenses (last 6 months)</p>
            </div>
            <Link to="/analytics" className="text-xs font-semibold text-emerald-700 hover:underline">
              Full Analytics →
            </Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.cash_flow || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip formatter={(val) => formatMoney(val, currency)} />
                <Bar dataKey="income" name="Income" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <div className="mb-4">
            <h2 className="font-semibold text-slate-900">Spending by category</h2>
            <p className="text-xs text-slate-500">Where your money goes ({month})</p>
          </div>
          {data?.spending_by_category?.length ? (
            <>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.spending_by_category}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={72}
                      paddingAngle={3}
                    >
                      {data.spending_by_category.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color || '#10b981'} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatMoney(val, currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 space-y-2">
                {data.spending_by_category.slice(0, 5).map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
                      <span className="text-slate-700 font-medium">{c.name}</span>
                    </div>
                    <span className="text-slate-500 font-semibold">{c.percent}%</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              No expense records for {month}.
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Transactions + Budget Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-slate-900">Recent transactions</h2>
              <p className="text-xs text-slate-500">Your latest money moves</p>
            </div>
            <Link
              to="/transactions"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="pb-2.5">Date</th>
                  <th className="pb-2.5">Description</th>
                  <th className="pb-2.5">Category</th>
                  <th className="pb-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.recent_transactions || []).map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-3 text-xs text-slate-500">{t.date}</td>
                    <td className="py-3 font-medium text-slate-900">{t.description}</td>
                    <td className="py-3">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                        {t.category_name || 'Uncategorized'}
                      </span>
                    </td>
                    <td
                      className={`py-3 text-right font-semibold ${
                        t.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {t.type === 'income' ? '+' : '-'}
                      {formatMoney(t.amount, t.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-slate-900">Budget health</h2>
              <p className="text-xs text-slate-500">Keep spending on track</p>
            </div>
            <Link to="/budgets" className="text-xs font-semibold text-emerald-700 hover:underline">
              Manage →
            </Link>
          </div>
          <div className="space-y-4">
            {(data?.budget_health || []).map((b) => {
              const barColor =
                b.percent_used >= 100
                  ? 'bg-rose-500'
                  : b.percent_used >= 80
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              return (
                <div key={b.id}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-800">{b.category_name}</span>
                    <span className="text-slate-500">
                      {formatMoney(b.spent, currency)} / {formatMoney(b.limit_amount, currency)} (
                      <strong className={b.percent_used >= 100 ? 'text-rose-600' : 'text-slate-700'}>
                        {b.percent_used}%
                      </strong>
                      )
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(b.percent_used, 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {!data?.budget_health?.length && (
              <div className="text-xs text-slate-400 text-center py-6">No budgets configured yet.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
