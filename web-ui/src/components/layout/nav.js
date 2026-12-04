import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Database,
  FileText,
  LayoutDashboard,
  Sparkles,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';

export const CUSTOMER_NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/move', label: 'Move money', icon: ArrowLeftRight },
  { to: '/statements', label: 'Statements', icon: FileText },
  { to: '/assistant', label: 'Assistant', icon: Sparkles },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/profile', label: 'Profile', icon: UserRound },
];

export const ADMIN_NAV = [
  { to: '/admin/knowledge', label: 'Knowledge base', icon: Database },
  { to: '/admin/governance', label: 'AI governance', icon: BarChart3 },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/assistant', label: 'Assistant', icon: Sparkles },
  { to: '/notifications', label: 'Notifications', icon: Bell },
];

export const MOBILE_CUSTOMER_TABS = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/move', label: 'Pay', icon: ArrowLeftRight },
  { to: '/assistant', label: 'Assistant', icon: Sparkles },
];

export const MOBILE_ADMIN_TABS = [
  { to: '/admin/knowledge', label: 'Knowledge', icon: Database },
  { to: '/admin/governance', label: 'Governance', icon: BarChart3 },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/assistant', label: 'Assistant', icon: Sparkles },
];

export const STATUS_LINK = { to: '/status', label: 'System status', icon: Activity };
