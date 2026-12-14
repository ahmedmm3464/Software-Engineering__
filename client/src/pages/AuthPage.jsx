import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DollarSign, Shield, User, Users, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';

export default function AuthPage() {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const u = await login(email, password);
        navigate(u.role === 'admin' ? '/admin/dashboard' : '/dashboard');
      } else if (mode === 'register') {
        const u = await register(name, email, password, confirmPassword);
        navigate(u.role === 'admin' ? '/admin/dashboard' : '/dashboard');
      } else if (mode === 'forgot') {
        const res = await api.post('/api/auth/forgot-password', { email });
        setInfo(res.message);
        if (res.demo_reset_token) {
          setResetToken(res.demo_reset_token);
          setMode('reset');
        }
      } else if (mode === 'reset') {
        const res = await api.post('/api/auth/reset-password', {
          token: resetToken,
          new_password: password,
        });
        setInfo(res.message);
        setMode('login');
        setPassword('');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (demoEmail, demoPass) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div className="min-h-screen bg-[#0d1914] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#12221b] border border-emerald-900/60 rounded-2xl p-7 shadow-2xl">
        {/* Brand Header matching Proposal GUI Mockup */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
          <span className="text-xl font-bold text-emerald-400">Smart Budget</span>
        </div>

        {/* Mode Tabs */}
        {(mode === 'login' || mode === 'register') && (
          <div className="inline-flex gap-2 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                mode === 'login'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#172b22] text-slate-300 border border-emerald-900/60 hover:text-white'
              }`}
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setInfo('');
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                mode === 'register'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#172b22] text-slate-300 border border-emerald-900/60 hover:text-white'
              }`}
            >
              Register
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">Full name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ahmed Elgamasy"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e1b15] border border-emerald-900/70 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {mode !== 'reset' && (
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e1b15] border border-emerald-900/70 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {mode === 'reset' && (
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Reset Token (from Email Gateway)
              </label>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e1b15] border border-emerald-900/70 text-emerald-300 font-mono text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {mode !== 'forgot' && (
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                {mode === 'reset' ? 'New Password' : 'Password'}
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e1b15] border border-emerald-900/70 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Confirm password
              </label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e1b15] border border-emerald-900/70 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors disabled:opacity-50"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Log in'
              : mode === 'register'
              ? 'Create account'
              : mode === 'forgot'
              ? 'Send Reset Link'
              : 'Set New Password'}
          </button>
        </form>

        <div className="mt-4 text-center">
          {mode === 'login' || mode === 'register' ? (
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setError('');
                setInfo('');
              }}
              className="text-sm text-emerald-400 hover:underline"
            >
              Forgot password?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className="text-sm text-emerald-400 hover:underline"
            >
              Back to Log in
            </button>
          )}
        </div>

        {/* Demo Accounts Quick Switcher (Shows Multiple User Types cleanly!) */}
        <div className="mt-6 pt-5 border-t border-emerald-900/60">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
            Quick Demo Accounts
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => quickFill('ahmed@smartbudget.ai', 'SmartBudget@123')}
              className="p-2 rounded-xl bg-[#0e1b15] border border-emerald-900/60 hover:border-emerald-500/60 text-left transition-colors"
            >
              <User className="w-3.5 h-3.5 text-emerald-400 mb-1" />
              <div className="text-xs font-semibold text-white">User</div>
              <div className="text-[10px] text-slate-400 truncate">Ahmed</div>
            </button>
            <button
              type="button"
              onClick={() => quickFill('salah@smartbudget.ai', 'SmartBudget@123')}
              className="p-2 rounded-xl bg-[#0e1b15] border border-emerald-900/60 hover:border-emerald-500/60 text-left transition-colors"
            >
              <Users className="w-3.5 h-3.5 text-sky-400 mb-1" />
              <div className="text-xs font-semibold text-white">Member</div>
              <div className="text-[10px] text-slate-400 truncate">Salah</div>
            </button>
            <button
              type="button"
              onClick={() => quickFill('admin@smartbudget.ai', 'Admin@123')}
              className="p-2 rounded-xl bg-[#0e1b15] border border-emerald-900/60 hover:border-emerald-500/60 text-left transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-amber-400 mb-1" />
              <div className="text-xs font-semibold text-white">Admin</div>
              <div className="text-[10px] text-slate-400 truncate">ML Portal</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
