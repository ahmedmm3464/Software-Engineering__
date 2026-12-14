import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  LayoutDashboard,
  BrainCircuit,
  Users,
  Database,
  LogOut,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ADMIN_LINKS = [
  { to: '/admin/dashboard', label: 'System Overview', icon: LayoutDashboard },
  { to: '/admin/ml', label: 'ML Model & Retraining', icon: BrainCircuit },
  { to: '/admin/users', label: 'Users Directory', icon: Users },
  { to: '/admin/logs', label: 'Email & DB Logs', icon: Database },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  return (
    <div className="min-h-screen flex bg-slate-100">
      <aside className="w-64 bg-[#0d1914] text-slate-200 shrink-0 sticky top-0 h-screen flex flex-col">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-emerald-900/60">
          <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-white leading-tight">Smart Budget</div>
            <div className="text-[10px] font-semibold tracking-wider text-emerald-400 uppercase">
              Admin Portal
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-500/70">
            Administration
          </div>
          {ADMIN_LINKS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </NavLink>
          ))}

          <div className="pt-6 px-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-500/70">
              Developer Tools
            </div>
            <a
              href={`${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/docs`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 hover:text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              FastAPI Swagger Docs
            </a>
          </div>
        </nav>

        <div className="p-3 border-t border-emerald-900/60">
          <div className="px-3 py-2 mb-2 rounded-xl bg-white/5 text-xs">
            <div className="font-semibold text-white">{user?.name}</div>
            <div className="text-emerald-400">{user?.email}</div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-400 hover:bg-rose-500/10"
          >
            <LogOut className="w-4 h-4" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-8 h-16 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              Administrator Mode
            </span>
          </div>
          <div className="text-sm text-slate-600">
            Smart Budget System Administration & ML Governance
          </div>
        </header>
        <main className="flex-1 p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
