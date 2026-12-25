import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './contexts/AppContext';
import { OwnerDataProvider } from './contexts/OwnerDataContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LoginPage } from './pages/LoginPage';
import { RegisterBusinessPage } from './pages/RegisterBusinessPage';
import { JoinAdminPage } from './pages/JoinAdminPage';
import { PendingActivationPage } from './pages/PendingActivationPage';
import { OwnerLayout } from './pages/owner/OwnerLayout';
import { OwnerDashboard } from './pages/owner/OwnerDashboard';
import { WorkersPage } from './pages/owner/WorkersPage';
import { AttendancePage } from './pages/owner/AttendancePage';
import { TasksPage } from './pages/owner/TasksPage';
import { ReportsPage } from './pages/owner/ReportsPage';
import { SettingsPage } from './pages/owner/SettingsPage';
import { WorkerPortal } from './pages/worker/WorkerPortal';
import { isAdminRole } from './utils/workforce';

const AppRoutes: React.FC = () => {
  const { authReady, firebaseUser, profile, profileState, needsLegacyMigration } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-[#52606D]">Loading WorkForce Hub...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterBusinessPage />} />
        <Route path="/join-admin" element={<JoinAdminPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (profileState === 'loading') {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-[#52606D]">Verifying workspace access...</div>
      </div>
    );
  }

  if (profileState === 'missing' || profileState === 'deactivated' || !profile) {
    return (
      <Routes>
        <Route path="/join-admin" element={<JoinAdminPage />} />
        {profileState === 'missing' && !needsLegacyMigration && (
          <Route path="/register" element={<RegisterBusinessPage />} />
        )}
        <Route path="*" element={<PendingActivationPage />} />
      </Routes>
    );
  }

  if (isAdminRole(profile.role)) {
    return (
      <OwnerDataProvider>
        <Routes>
          <Route path="/join-admin" element={<JoinAdminPage />} />
          <Route path="/owner" element={<OwnerLayout />}>
            <Route index element={<OwnerDashboard />} />
            <Route path="workers" element={<WorkersPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/owner" replace />} />
        </Routes>
      </OwnerDataProvider>
    );
  }

  // Workers can ONLY ever access WorkerPortal — URL tampering redirects cleanly back to /worker
  return (
    <Routes>
      <Route path="/worker" element={<WorkerPortal />} />
      <Route path="*" element={<Navigate to="/worker" replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
