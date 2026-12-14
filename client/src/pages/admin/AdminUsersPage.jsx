import React, { useEffect, useState } from 'react';
import { Shield, User } from 'lucide-react';
import { api } from '../../api/client';

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/api/admin/users').then(setUsers);
  useEffect(() => {
    load();
  }, []);

  const toggleRole = async (u) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    try {
      const res = await api.put(`/api/admin/users/${u.id}/role`, { role: nextRole });
      setMsg(res.message);
      load();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Users Directory</h1>
        <p className="text-sm text-slate-500">Manage registered Smart Budget accounts and access roles.</p>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-400 border-b border-slate-100">
            <tr>
              <th className="p-4 text-left">User</th>
              <th className="p-4 text-left">Role</th>
              <th className="p-4 text-right">Accounts</th>
              <th className="p-4 text-right">Transactions</th>
              <th className="p-4 text-right">Budgets</th>
              <th className="p-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="p-4">
                  <div className="font-semibold text-slate-900">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="p-4">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      u.role === 'admin' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {u.role === 'admin' ? <Shield className="w-3 h-3" /> : <User className="w-3 h-3" />}
                    {u.role}
                  </span>
                </td>
                <td className="p-4 text-right">{u.account_count}</td>
                <td className="p-4 text-right font-semibold">{u.transaction_count}</td>
                <td className="p-4 text-right">{u.budget_count}</td>
                <td className="p-4 text-right">
                  <button onClick={() => toggleRole(u)} className="btn-secondary py-1.5 text-xs">
                    Switch to {u.role === 'admin' ? 'User' : 'Admin'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
