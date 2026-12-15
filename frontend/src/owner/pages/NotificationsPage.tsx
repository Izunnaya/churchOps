/*
  O7 — Notifications.

  Grouped by day, unread first in meaning if not in position: bold text, a
  tint and a dot are the only way the owner tells a notification they
  haven't dealt with from one they have, since nothing here is ever only a
  colour. Each one opens the exact record it's about — the church's
  tracker, its detail page, or the failed-messages list — because "go check
  WhatsApp health" is a worse notification than one that lands on the row
  that actually failed.
*/

import { useState } from "react";
import { Link } from "react-router-dom";
import {
  CircleAlert,
  Check,
  Clock,
  CreditCard,
  MessageSquare,
  Send,
  type LucideIcon,
} from "lucide-react";
import { LinkButton } from "@/owner/components/Buttons";
import SectionHeader from "@/owner/components/SectionHeader";
import {
  formatTime,
  markAllNotificationsRead,
  markNotificationRead,
  notificationHref,
  sortedNotifications,
  unreadNotificationCount,
  useOwnerState,
} from "@/owner/store";
import type { OwnerNotification, OwnerNotificationType } from "@/owner/types";

const TYPE_STYLE: Record<OwnerNotificationType, { icon: LucideIcon; bg: string; ink: string }> = {
  stuck: { icon: Clock, bg: "bg-owner-avatar-bg", ink: "text-owner-avatar-ink" },
  "card-expiring": { icon: CreditCard, bg: "bg-owner-state-act-bg", ink: "text-owner-state-act-ink" },
  "message-failed": { icon: CircleAlert, bg: "bg-owner-state-problem-bg", ink: "text-owner-state-problem-ink" },
  "reminder-sent": { icon: Send, bg: "bg-owner-avatar-bg", ink: "text-owner-avatar-ink" },
  "meta-approval": { icon: Check, bg: "bg-owner-state-done-bg", ink: "text-owner-state-done-ink" },
  "monthly-summary": { icon: MessageSquare, bg: "bg-owner-avatar-bg", ink: "text-owner-avatar-ink" },
};

const timeLabel = (iso: string): string => formatTime(iso);

const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const dayLabel = (iso: string): string => {
  const date = new Date(iso);
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(date)) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short" })
    .format(date)
    .replace(/,/g, "");
};

const NotificationRow = ({ notification }: { notification: OwnerNotification }) => {
  const unread = !notification.readAt;
  const style = TYPE_STYLE[notification.type];
  const Icon = style.icon;

  return (
    <Link
      to={notificationHref(notification)}
      onClick={() => markNotificationRead(notification.id)}
      className={`-mx-4 flex items-start gap-3.5 px-4 py-4.5 transition-[background-color,box-shadow] duration-150 ease-out ${
        unread ? "bg-owner-tint-blue" : "hover:bg-owner-hover"
      }`}
    >
      {unread ? (
        <span className="mt-3.5 size-2 flex-none rounded-full bg-owner-accent-blue" aria-label="Unread" />
      ) : (
        <span className="w-2 flex-none" />
      )}
      <span className={`flex size-9 flex-none items-center justify-center rounded-full ${style.bg} ${style.ink}`}>
        <Icon aria-hidden size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-owner-ink text-body ${unread ? "font-semibold" : ""}`}>
          {notification.title}
        </span>
        <span className="mt-0.5 block text-owner-ink-3 text-secondary">{notification.detail}</span>
      </span>
      <span className="flex-none text-owner-ink-3 text-secondary">{timeLabel(notification.createdAt)}</span>
    </Link>
  );
};

const NotificationsPage = () => {
  const state = useOwnerState();
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const notifications = sortedNotifications(state).filter((n) => filter === "all" || !n.readAt);
  const unread = unreadNotificationCount(state);

  const groups = new Map<string, OwnerNotification[]>();
  for (const notification of notifications) {
    const label = dayLabel(notification.createdAt);
    groups.set(label, [...(groups.get(label) ?? []), notification]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-8 mb-8 sm:mb-12 sm:flex-nowrap">
        <div>
          <h1 className="text-owner-ink owner-page-title">Notifications</h1>
          <p className="mt-1.5 text-owner-ink-3 text-body">
            {unread === 0 ? "All caught up" : `${unread} unread`}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div role="group" aria-label="Filter" className="flex rounded-[9px] bg-owner-sunken p-0.75">
            {(["all", "unread"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`h-9 rounded-[7px] px-3.5 text-secondary font-semibold ${
                  filter === value ? "bg-owner-page text-owner-ink shadow-owner-lift" : "text-owner-ink-3"
                }`}
              >
                {value === "all" ? "All" : "Unread"}
              </button>
            ))}
          </div>
          <LinkButton onClick={markAllNotificationsRead} disabled={unread === 0}>
            Mark all read
          </LinkButton>
        </div>
      </div>

      {notifications.length === 0 ? (
        <p className="mt-9 text-owner-ink-3 text-body">
          {filter === "unread" ? "Nothing unread." : "No notifications yet."}
        </p>
      ) : (
        [...groups.entries()].map(([label, items]) => (
          <section key={label} className="mt-9 first:mt-0">
            <div className="border-b border-owner-line pb-3">
              <SectionHeader label={label} />
            </div>
            <div>
              {items.map((notification) => (
                <NotificationRow key={notification.id} notification={notification} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
};

export default NotificationsPage;
