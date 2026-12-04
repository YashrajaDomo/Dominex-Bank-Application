import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import { FullPageLoader, GuestOnly, RequireAdmin, RequireAuth, RequireCustomer, RequireProfile } from './components/layout/Guards';
import { NotificationsProvider } from './context/NotificationsContext';
import { ProfileProvider } from './context/ProfileContext';
import AuthPage from './pages/AuthPage';
import SystemStatus from './pages/SystemStatus';
import NotFound from './pages/NotFound';

const Onboarding = lazy(() => import('./pages/Onboarding'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Accounts = lazy(() => import('./pages/Accounts'));
const AccountDetail = lazy(() => import('./pages/AccountDetail'));
const MoveMoney = lazy(() => import('./pages/MoveMoney'));
const Statements = lazy(() => import('./pages/Statements'));
const NotificationsPage = lazy(() => import('./pages/Notifications'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Profile = lazy(() => import('./pages/Profile'));
const KnowledgeBase = lazy(() => import('./pages/admin/KnowledgeBase'));
const Governance = lazy(() => import('./pages/admin/Governance'));
const CustomersAdmin = lazy(() => import('./pages/admin/Customers'));

function AuthedShell() {
  return (
    <ProfileProvider>
      <NotificationsProvider>
        <Suspense fallback={<FullPageLoader label="Loading…" />}>
          <Outlet />
        </Suspense>
      </NotificationsProvider>
    </ProfileProvider>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
      </Route>
      <Route path="/status" element={<SystemStatus />} />

      <Route element={<RequireAuth />}>
        <Route element={<AuthedShell />}>
          <Route path="/onboarding" element={<Onboarding />} />
          <Route element={<RequireProfile />}>
            <Route element={<AppLayout />}>
              <Route element={<RequireCustomer />}>
                <Route index element={<Dashboard />} />
                <Route path="accounts" element={<Accounts />} />
                <Route path="accounts/:id" element={<AccountDetail />} />
                <Route path="move" element={<MoveMoney />} />
                <Route path="statements" element={<Statements />} />
                <Route path="profile" element={<Profile />} />
              </Route>
              <Route path="assistant" element={<Assistant />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="admin" element={<RequireAdmin />}>
                <Route index element={<Navigate to="knowledge" replace />} />
                <Route path="knowledge" element={<KnowledgeBase />} />
                <Route path="governance" element={<Governance />} />
                <Route path="customers" element={<CustomersAdmin />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
