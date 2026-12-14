import React, { useEffect, useState } from 'react';
import { Download, Printer, FileText, ArrowLeftRight } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import { api, formatMoney } from '../api/client';

export default function AnalyticsReportsPage() {
  const [dashboard, setDashboard] = useState(null);
  const [categories, setCategories] = useState([]);

  // Report Builder (UC-15 / FR-15)
  const today = new Date().toISOString().slice(0, 10);
  const sixMonthsAgo = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = useState(sixMonthsAgo);
  const [dateTo, setDateTo] = useState(today);
  const [catId, setCatId] = useState('');
  const [txnType, setTxnType] = useState('');
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');

  // Period Comparison (FR-16)
  const currMonth = new Date().toISOString().slice(0, 7);
  const prevDate = new Date();
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prevMonth = prevDate.toISOString().slice(0, 7);
  const [p1, setP1] = useState(prevMonth);
  const [p2, setP2] = useState(currMonth);
  const [comparison, setComparison] = useState(null);

  useEffect(() => {
    Promise.all([
      api.get('/api/analytics/dashboard'),
      api.get('/api/categories'),
      api.get(`/api/analytics/compare?period1=${p1}&period2=${p2}`),
      api.get(`/api/analytics/report?date_from=${sixMonthsAgo}&date_to=${today}`),
    ]).then(([d, c, cmp, rep]) => {
      setDashboard(d);
      setCategories(c);
      setComparison(cmp);
      setReport(rep);
    });
  }, []);

  const handleGenerateReport = async (e) => {
    e.preventDefault();
    setReportError('');
    try {
      const qs = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
      if (catId) qs.set('category_id', catId);
      if (txnType) qs.set('type', txnType);
      const res = await api.get(`/api/analytics/report?${qs.toString()}`);
      setReport(res);
    } catch (err) {
      setReportError(err.message);
    }
  };

  const handleExportCsv = async () => {
    if (!report?.has_data) return alert('There is no report data to export.');
    const qs = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    if (catId) qs.set('category_id', catId);
    if (txnType) qs.set('type', txnType);
    const csv = await api.get(`/api/analytics/report/export?${qs.toString()}`);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart_budget_report_${dateFrom}_${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCompare = async (e) => {
    e.preventDefault();
    const res = await api.get(`/api/analytics/compare?period1=${p1}&period2=${p2}`);
    setComparison(res);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Analytics & Financial Reports</h1>
        <p className="text-sm text-slate-500">
          Visualize income, expenses, net balance trends, period comparisons, and export reports.
        </p>
      </div>

      {/* Net Balance & Cash Flow Trend (FR-14) */}
      <div className="card p-6">
        <h2 className="font-semibold text-slate-900 mb-1">Income, Expenses & Net Balance Over Time</h2>
        <p className="text-xs text-slate-500 mb-4">Historical financial performance across the last 6 months</p>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dashboard?.cash_flow || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
              <Tooltip formatter={(val) => formatMoney(val)} />
              <Area type="monotone" dataKey="income" name="Income" stroke="#10b981" fill="#d1fae5" />
              <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#f43f5e" fill="#ffe4e6" />
              <Area type="monotone" dataKey="net" name="Net Cash Flow" stroke="#3b82f6" fill="#dbeafe" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Period & Category Comparison (FR-16) */}
      <div className="card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900">Period & Category Comparison</h2>
          </div>
          <form onSubmit={handleCompare} className="flex items-center gap-2">
            <input type="month" value={p1} onChange={(e) => setP1(e.target.value)} className="input w-auto py-1.5" />
            <span className="text-xs font-semibold text-slate-400">vs</span>
            <input type="month" value={p2} onChange={(e) => setP2(e.target.value)} className="input w-auto py-1.5" />
            <button type="submit" className="btn-primary py-2">Compare</button>
          </form>
        </div>

        {comparison && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparison.categories}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatMoney(val)} />
                  <Bar dataKey="period1" name={comparison.period1.month} fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="period2" name={comparison.period2.month} fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-100 text-slate-400 uppercase">
                  <tr>
                    <th className="py-2 text-left">Category</th>
                    <th className="py-2 text-right">{comparison.period1.month}</th>
                    <th className="py-2 text-right">{comparison.period2.month}</th>
                    <th className="py-2 text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparison.categories.map((c) => (
                    <tr key={c.category}>
                      <td className="py-2 font-medium text-slate-800">{c.category}</td>
                      <td className="py-2 text-right">{formatMoney(c.period1)}</td>
                      <td className="py-2 text-right font-semibold">{formatMoney(c.period2)}</td>
                      <td className={`py-2 text-right font-semibold ${c.diff > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {c.diff > 0 ? '+' : ''}{c.change_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Financial Report Generator (UC-15 / FR-15) */}
      <div className="card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900">Generate Financial Report</h2>
          </div>
          <div className="flex gap-2">
            <button onClick={handleExportCsv} disabled={!report?.has_data} className="btn-secondary">
              <Download className="w-4 h-4" /> Export CSV
            </button>
            <button onClick={() => window.print()} disabled={!report?.has_data} className="btn-secondary">
              <Printer className="w-4 h-4" /> Print / Save PDF
            </button>
          </div>
        </div>

        <form onSubmit={handleGenerateReport} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
            <select value={catId} onChange={(e) => setCatId(e.target.value)} className="input">
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Type</label>
            <select value={txnType} onChange={(e) => setTxnType(e.target.value)} className="input">
              <option value="">All Types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>
          <button type="submit" className="btn-primary">Generate Report</button>
        </form>

        {reportError && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{reportError}</div>}

        {report && (
          report.has_data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-xs text-emerald-700 font-semibold">Total Income</div>
                  <div className="text-xl font-bold text-emerald-900 mt-1">{formatMoney(report.total_income)}</div>
                </div>
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-xs text-rose-700 font-semibold">Total Expenses</div>
                  <div className="text-xl font-bold text-rose-900 mt-1">{formatMoney(report.total_expenses)}</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-600 font-semibold">Net Balance</div>
                  <div className="text-xl font-bold text-slate-900 mt-1">{formatMoney(report.net_balance)}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="p-3 text-left">Category</th>
                      <th className="p-3 text-right">Transactions</th>
                      <th className="p-3 text-right">Income</th>
                      <th className="p-3 text-right">Expense</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.category_breakdown.map((b) => (
                      <tr key={b.category}>
                        <td className="p-3 font-medium text-slate-900">{b.category}</td>
                        <td className="p-3 text-right text-slate-500">{b.count}</td>
                        <td className="p-3 text-right text-emerald-600 font-semibold">{formatMoney(b.income)}</td>
                        <td className="p-3 text-right text-rose-600 font-semibold">{formatMoney(b.expense)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500">
              No financial records found for the selected period and filters.
            </div>
          )
        )}
      </div>
    </div>
  );
}
