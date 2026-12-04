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
    <nav aria-label="Main" className="space-y-1">
      {isAdmin && <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Administration</p>}
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-ink-900 text-white shadow-sm dark:bg-white/10'
                : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/5 dark:hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon className={`h-[18px] w-[18px] ${isActive ? 'text-brand-400' : 'text-ink-400 group-hover:text-ink-600 dark:group-hover:text-ink-200'}`} aria-hidden />
              <span className="flex-1">{label}</span>
              {to === '/notifications' && unread > 0 && (
                <span className="rounded-full bg-brand-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white tabular-nums">{unread}</span>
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
    <div className="space-y-3 border-t border-ink-100 pt-4 dark:border-ink-800">
      <div className="flex items-center gap-3 px-1">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-xs font-semibold text-white">
          {initials(user?.fullName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink-900 dark:text-white">{user?.fullName}</p>
          <p className="truncate text-xs text-ink-500 dark:text-ink-400">{user?.email}</p>
        </div>
        <button
          onClick={logout}
          className="rounded-lg p-2 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:hover:bg-ink-800 dark:hover:text-ink-200"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
      <NavLink
        to="/status"
        onClick={onNavigate}
        className="flex items-center gap-2 px-1 text-xs text-ink-400 hover:text-ink-700 dark:hover:text-ink-200"
      >
        <Activity className="h-3.5 w-3.5" aria-hidden /> System status
      </NavLink>
    </div>
  );
}

export default function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-ink-100 bg-white/80 px-4 py-5 backdrop-blur lg:flex dark:border-ink-800 dark:bg-ink-900/60">
      <div className="mb-8 px-2">
        <Logo />
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <NavItems />
      </div>
      <SidebarFooter />
    </aside>
  );
}
