import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MOBILE_ADMIN_TABS, MOBILE_CUSTOMER_TABS } from './nav';
import { NavItems, SidebarFooter } from './Sidebar';
import Logo from '../Logo';

/** Mobile: bottom tab bar + a slide-up drawer with the full menu. */
export default function MobileNav() {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const tabs = isAdmin ? MOBILE_ADMIN_TABS : MOBILE_CUSTOMER_TABS;

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const tabCls = ({ isActive }) =>
    `flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium transition-colors ${
      isActive ? 'text-ink-900 dark:text-white' : 'text-ink-400 hover:text-ink-600 dark:text-ink-500'
    }`;

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-900/[0.06] bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 lg:hidden dark:border-white/[0.06] dark:bg-ink-950/85"
      >
        <div className="mx-auto flex max-w-lg">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={tabCls}>
              {({ isActive }) => (
                <>
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-all duration-300 ${isActive ? 'bg-ink-900 text-brand-300 shadow-[0_6px_14px_-6px_rgb(11_17_32/0.6)] dark:bg-brand-500/15 dark:text-brand-300' : 'motion-safe:active:scale-90'}`}>
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
          <button onClick={() => setOpen(true)} className="flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium text-ink-400" aria-expanded={open} aria-controls="mobile-drawer">
            <span className="flex h-7 w-12 items-center justify-center">
              <Menu className="h-5 w-5" aria-hidden />
            </span>
            More
          </button>
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" id="mobile-drawer">
          <div className="absolute inset-0 animate-fade-in bg-ink-950/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] animate-slide-up overflow-y-auto rounded-t-[28px] bg-white p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-lift dark:bg-ink-900">
            <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-ink-200 dark:bg-ink-700" aria-hidden />
            <div className="mb-5 flex items-center justify-between">
              <Logo size="h-8 w-8" />
              <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800" aria-label="Close menu" autoFocus>
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavItems onNavigate={() => setOpen(false)} />
            <div className="mt-5">
              <SidebarFooter onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
