import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useProfile } from '../../context/ProfileContext';
import ErrorState from '../ui/ErrorState';
import { LogoMark } from '../Logo';
import Spinner from '../ui/Spinner';

export function FullPageLoader({ label = 'Loading your workspace…' }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4" role="status">
      <LogoMark className="h-12 w-12 animate-pulse" />
      <p className="flex items-center gap-2 text-sm text-ink-500 dark:text-ink-400">
        <Spinner /> {label}
      </p>
    </div>
  );
}

export function RequireAuth() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Customers without a profile go to onboarding; admins skip it. */
export function RequireProfile() {
  const { status, error, reload } = useProfile();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'missing') return <Navigate to="/onboarding" replace />;
  if (status === 'error')
    return (
      <div className="flex min-h-screen items-center justify-center">
        <ErrorState error={error} onRetry={reload} title="We couldn't load your profile" />
      </div>
    );
  return <Outlet />;
}

export function RequireAdmin() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RequireCustomer() {
  const { isAdmin } = useAuth();
  if (isAdmin) return <Navigate to="/admin/knowledge" replace />;
  return <Outlet />;
}

export function GuestOnly() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <Outlet />;
}
