import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ChevronRight,
  FlaskConical,
  Leaf,
  PackageCheck,
  Tag,
} from 'lucide-react';
import { Empty } from './SharedUI';

const TYPE_META = {
  order: { label: 'Order & Bill', Icon: PackageCheck, tone: 'notif-tone-order' },
  subscription: { label: 'Subscription', Icon: PackageCheck, tone: 'notif-tone-order' },
  blend: { label: 'Blend Lab', Icon: FlaskConical, tone: 'notif-tone-blend' },
  offer: { label: 'Offer', Icon: Tag, tone: 'notif-tone-offer' },
  b2b: { label: 'B2B Update', Icon: Bell, tone: 'notif-tone-general' },
  support: { label: 'Support', Icon: Bell, tone: 'notif-tone-general' },
  general: { label: 'Blendsy Update', Icon: Leaf, tone: 'notif-tone-general' },
};

function formatNotifTimestamp(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

export function NotificationsPage({
  notifications = [],
  onMarkRead,
  onMarkAllRead,
  onOpenDestination,
  loading = false,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'read'

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );
  const readCount = notifications.length - unreadCount;

  const filtered = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.is_read);
    if (filter === 'read') return notifications.filter((n) => Boolean(n.is_read));
    return notifications;
  }, [notifications, filter]);

  const handleOpen = async (notif) => {
    if (!notif.is_read) {
      await onMarkRead?.(notif.id);
    }
    if (notif.destination) {
      onOpenDestination?.(notif.destination, notif);
    }
  };

  return (
    <div className="notif-page" data-testid="all-notifications-page">
      <div className="notif-page-head">
        <div>
          <h1>All Notifications</h1>
          <p className="muted">
            Track order updates, custom Blend Lab alerts, offers, and seasonal spice drops.
          </p>
        </div>
        <button
          type="button"
          className="btn light sm"
          disabled={unreadCount === 0}
          onClick={() => onMarkAllRead?.()}
          data-testid="mark-all-read-btn"
        >
          <CheckCheck size={15} /> Mark All as Read
        </button>
      </div>

      <div className="chips notif-filter-tabs" role="tablist" aria-label="Notification filters">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={filter === 'all' ? 'chip active' : 'chip'}
          onClick={() => setFilter('all')}
          data-testid="notif-tab-all"
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'unread'}
          className={filter === 'unread' ? 'chip active' : 'chip'}
          onClick={() => setFilter('unread')}
          data-testid="notif-tab-unread"
        >
          Unread ({unreadCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'read'}
          className={filter === 'read' ? 'chip active' : 'chip'}
          onClick={() => setFilter('read')}
          data-testid="notif-tab-read"
        >
          Read ({readCount})
        </button>
      </div>

      {loading ? (
        <div className="notif-loading">Loading your notifications...</div>
      ) : filtered.length === 0 ? (
        <Empty
          title={
            filter === 'unread'
              ? 'You are all caught up'
              : filter === 'read'
                ? 'No read notifications yet'
                : 'No notifications yet'
          }
          desc={
            filter === 'unread'
              ? 'Every notification in your inbox has been read.'
              : 'Updates on your spice orders, custom Blend Lab creations, and seasonal releases will appear here.'
          }
          action={filter !== 'all' ? 'View All Notifications' : 'Explore Spices'}
          onAction={() => (filter !== 'all' ? setFilter('all') : onOpenDestination?.('Explore'))}
        />
      ) : (
        <div className="notif-list" data-testid="notifications-list">
          {filtered.map((n) => {
            const meta = TYPE_META[n.type] || TYPE_META.general;
            const Icon = meta.Icon;
            const isUnread = !n.is_read;
            return (
              <button
                type="button"
                key={n.id}
                className={`notif-card ${isUnread ? 'is-unread' : 'is-read'}`}
                onClick={() => handleOpen(n)}
                data-testid={`notif-row-${n.id}`}
              >
                <span className={`notif-type-icon ${meta.tone}`}>
                  <Icon size={18} />
                </span>
                <div className="notif-card-body">
                  <div className="notif-card-top">
                    <span className="notif-card-title">
                      {isUnread && <i className="notif-unread-dot" aria-label="Unread" />}
                      {n.title}
                    </span>
                    <time className="notif-card-time num-tabular">
                      {formatNotifTimestamp(n.created_at)}
                    </time>
                  </div>
                  <p className="notif-card-desc">{n.description}</p>
                  <div className="notif-card-meta">
                    <span className="notif-card-tag">{meta.label}</span>
                    {n.destination && (
                      <span className="notif-card-dest">
                        Open {n.destination} <ChevronRight size={13} />
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
