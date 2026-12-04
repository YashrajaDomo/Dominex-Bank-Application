import { ArrowDownLeft, ArrowUpRight, Bell, BellOff, CheckCheck, LogIn, RefreshCw } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import Button from '../components/ui/Button';
import { SkeletonRows } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import { useNotifications } from '../context/NotificationsContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, timeAgo } from '../lib/format';

const ICON = {
  TRANSFER_COMPLETED: { icon: ArrowUpRight, cls: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300' },
  TRANSFER_RECEIVED: { icon: ArrowDownLeft, cls: 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300' },
  LOGIN: { icon: LogIn, cls: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300' },
};

export default function Notifications() {
  const { items, loading, error, unread, refresh, markRead, markAllRead } = useNotifications();
  const toast = useToast();

  const onRead = async (id) => {
    try {
      await markRead(id);
    } catch (e) {
      toast.error(e, "Couldn't mark as read");
    }
  };
  const onReadAll = async () => {
    try {
      await markAllRead();
      toast.success('All caught up', 'Every notification is marked as read.');
    } catch (e) {
      toast.error(e, "Couldn't mark all as read");
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : 'You are all caught up'}
        actions={
          <>
            <Button variant="ghost" icon={RefreshCw} onClick={refresh} aria-label="Refresh notifications">
              Refresh
            </Button>
            <Button variant="secondary" icon={CheckCheck} onClick={onReadAll} disabled={!unread}>
              Mark all read
            </Button>
          </>
        }
      />
      <Card padded={false}>
        {loading ? (
          <div className="p-6">
            <SkeletonRows rows={5} />
          </div>
        ) : error && items.length === 0 ? (
          <ErrorState error={error} onRetry={refresh} />
        ) : items.length === 0 ? (
          <EmptyState icon={BellOff} title="No notifications yet" description="Transfers, sign-ins and account alerts will show up here." />
        ) : (
          <ul className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
            {items.map((n) => {
              const S = ICON[n.type] || { icon: Bell, cls: 'bg-ink-100 text-ink-600 dark:bg-ink-800' };
              const Icon = S.icon;
              return (
                <li key={n.id} className={`flex gap-4 px-5 py-4 transition-colors sm:px-6 ${n.read ? '' : 'bg-brand-50/40 dark:bg-brand-500/[0.04]'}`}>
                  <span className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${S.cls}`}>
                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                    {!n.read && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-2 ring-white dark:ring-ink-900" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className={`text-sm ${n.read ? 'font-medium text-ink-700 dark:text-ink-200' : 'font-semibold text-ink-900 dark:text-white'}`}>
                        {!n.read && <span className="sr-only">Unread: </span>}
                        {n.title}
                      </p>
                      <time className="shrink-0 text-xs text-ink-400" dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>
                        {timeAgo(n.createdAt)}
                      </time>
                    </div>
                    <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{n.message}</p>
                    {!n.read && (
                      <button onClick={() => onRead(n.id)} className="mt-2 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">
                        Mark as read
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-center text-xs text-ink-400">Updates automatically every 15 seconds.</p>
    </>
  );
}
