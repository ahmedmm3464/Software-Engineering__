import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import UserLayout from './components/UserLayout';
import AdminLayout from './components/AdminLayout';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import TransactionsPage from './pages/TransactionsPage';
import CategoriesPage from './pages/CategoriesPage';
import AccountsPage from './pages/AccountsPage';
import BudgetsAlertsPage from './pages/BudgetsAlertsPage';
import SavingsGoalsPage from './pages/SavingsGoalsPage';
import AnalyticsReportsPage from './pages/AnalyticsReportsPage';
import AiCategorizationPage from './pages/AiCategorizationPage';
import ForecastingPage from './pages/ForecastingPage';
import AnomaliesDuplicatesPage from './pages/AnomaliesDuplicatesPage';
import SmartInsightsPage from './pages/SmartInsightsPage';
import SharedBudgetsPage from './pages/SharedBudgetsPage';
import ProfileSettingsPage from './pages/ProfileSettingsPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminMlModelPage from './pages/admin/AdminMlModelPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import AdminLogsPage from './pages/admin/AdminLogsPage';

function RequireUser({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (user.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
  return children;
}

function RequireAdmin({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />

          {/* Regular User Portal */}
          <Route
            path="/"
            element={
              <RequireUser>
                <UserLayout />
              </RequireUser>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="budgets" element={<BudgetsAlertsPage />} />
            <Route path="savings" element={<SavingsGoalsPage />} />
            <Route path="analytics" element={<AnalyticsReportsPage />} />
            <Route path="ai-categorization" element={<AiCategorizationPage />} />
            <Route path="forecasting" element={<ForecastingPage />} />
            <Route path="anomalies" element={<AnomaliesDuplicatesPage />} />
            <Route path="insights" element={<SmartInsightsPage />} />
            <Route path="shared-budgets" element={<SharedBudgetsPage />} />
            <Route path="settings" element={<ProfileSettingsPage />} />
          </Route>

          {/* Separate Administrator Portal */}
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <AdminLayout />
              </RequireAdmin>
            }
          >
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboardPage />} />
            <Route path="ml" element={<AdminMlModelPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="logs" element={<AdminLogsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/auth" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
