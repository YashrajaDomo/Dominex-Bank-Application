import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import MobileNav from './MobileNav';

export default function AppLayout() {
  const location = useLocation();
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-lift">
        Skip to content
      </a>
      <Sidebar />
      <div className="lg:pl-[17rem]">
        <TopBar />
        {/* Keyed on the path so each screen eases in; reduced-motion users get an instant swap. */}
        <main id="main" key={location.pathname} className="mx-auto max-w-6xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-14 lg:pt-8">
          <Outlet />
        </main>
      </div>
      <MobileNav />
    </div>
  );
}
