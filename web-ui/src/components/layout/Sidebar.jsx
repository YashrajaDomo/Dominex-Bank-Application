import { NavLink } from 'react-router-dom';
import { Activity, LogOut } from 'lucide-react';
import Logo from '../Logo';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationsContext';
import { ADMIN_NAV, CUSTOMER_NAV } from './nav';
import { initials } from '../../lib/format';

export function NavItems({ onNavigate }) {
  const { isAdmin } = useAuth();
  const { unread } = useNotifications();
  const items = isAdmin ? ADMIN_NAV : CUSTOMER_NAV;
  return (
    <nav aria-label="Main" className="space-y-0.5">
      <p className="eyebrow px-3 pb-2 pt-1 text-ink-400 dark:text-ink-500">{isAdmin ? 'Administration' : 'Banking'}</p>
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
              isActive
                ? 'bg-ink-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_8px_20px_-10px_rgb(11_17_32/0.6)] dark:bg-white/[0.08] dark:shadow-none'
                : 'text-ink-600 hover:bg-ink-900/[0.04] hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/5 dark:hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 animate-pop rounded-r-full bg-gradient-to-b from-brand-300 to-brand-500" aria-hidden />}
              <Icon className={`h-[18px] w-[18px] transition-transform duration-200 motion-safe:group-hover:scale-110 ${isActive ? 'text-brand-400' : 'text-ink-400 group-hover:text-ink-600 dark:group-hover:text-ink-200'}`} aria-hidden />
              <span className="flex-1">{label}</span>
              {to === '/notifications' && unread > 0 && (
                <span className="animate-pop rounded-full bg-brand-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white tabular-nums">{unread}</span>
              )}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

export function SidebarFooter({ onNavigate }) {
  const { user, logout } = useAuth();
  return (
    <div className="space-y-3 pt-4">
      <div className="hairline-gold mb-4" aria-hidden />
      <div className="flex items-center gap-3 rounded-2xl bg-ink-900/[0.03] p-2 ring-1 ring-ink-900/[0.04] dark:bg-white/[0.03] dark:ring-white/5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-300 via-gold-400 to-gold-600 text-xs font-semibold text-ink-950 ring-2 ring-white dark:ring-ink-900">
          {initials(user?.fullName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink-900 dark:text-white">{user?.fullName}</p>
          <p className="truncate text-xs text-ink-500 dark:text-ink-400">{user?.email}</p>
        </div>
        <button
          onClick={logout}
          className="rounded-lg p-2 text-ink-400 transition-colors hover:bg-white hover:text-red-600 dark:hover:bg-ink-800 dark:hover:text-red-400"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
      <NavLink
        to="/status"
        onClick={onNavigate}
        className="flex items-center gap-2 px-2 text-xs text-ink-400 transition-colors hover:text-ink-700 dark:hover:text-ink-200"
      >
        <Activity className="h-3.5 w-3.5" aria-hidden /> System status
      </NavLink>
    </div>
  );
}

export default function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17rem] flex-col border-r border-ink-900/[0.06] bg-white/70 px-4 py-6 backdrop-blur-xl lg:flex dark:border-white/[0.06] dark:bg-ink-950/60">
      <div className="mb-9 px-2">
        <Logo />
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <NavItems />
      </div>
      <SidebarFooter />
    </aside>
  );
}
