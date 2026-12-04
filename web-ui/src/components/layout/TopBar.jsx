import { Link } from 'react-router-dom';
import { Bell, Moon, Sun } from 'lucide-react';
import Logo from '../Logo';
import { useTheme } from '../../context/ThemeContext';
import { useNotifications } from '../../context/NotificationsContext';
import { useAuth } from '../../context/AuthContext';
import Badge from '../ui/Badge';

export function ThemeToggle({ className = '' }) {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      className={`flex h-10 w-10 items-center justify-center rounded-xl text-ink-500 transition-all duration-200 hover:bg-ink-900/[0.05] hover:text-ink-900 motion-safe:active:scale-95 dark:text-ink-300 dark:hover:bg-white/[0.06] dark:hover:text-white ${className}`}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
    >
      <span key={theme} className="animate-pop">{theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}</span>
    </button>
  );
}

export function NotificationBell() {
  const { unread } = useNotifications();
  return (
    <Link
      to="/notifications"
      className="group relative flex h-10 w-10 items-center justify-center rounded-xl text-ink-500 transition-all duration-200 hover:bg-ink-900/[0.05] hover:text-ink-900 motion-safe:active:scale-95 dark:text-ink-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
    >
      <Bell className="h-[18px] w-[18px] origin-top transition-transform duration-300 motion-safe:group-hover:rotate-12" />
      {unread > 0 && (
        <span key={unread} className="absolute right-1 top-1 flex h-[18px] min-w-[18px] animate-pop items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white ring-2 ring-canvas tabular-nums dark:ring-ink-950">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

export default function TopBar() {
  const { isAdmin } = useAuth();
  return (
    <header className="sticky top-0 z-20 border-b border-ink-900/[0.05] bg-canvas/75 backdrop-blur-xl backdrop-saturate-150 dark:border-white/[0.05] dark:bg-ink-950/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="lg:hidden">
          <Logo size="h-8 w-8" />
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          {isAdmin && (
            <Badge tone="violet" dot>
              Administrator
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <NotificationBell />
        </div>
      </div>
    </header>
  );
}
