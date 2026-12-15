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
import { LinkButton } from "@/owner/components/Buttons";
import EmailPreviewDialog from "@/owner/components/EmailPreviewDialog";
import NotificationIcon from "@/owner/components/NotificationIcon";
import SectionHeader from "@/owner/components/SectionHeader";
import SelectedNotificationPanel from "@/owner/components/SelectedNotificationPanel";
import {
  cardExpiryEmailContent,
  findChurch,
  formatTime,
  markAllNotificationsRead,
  markNotificationRead,
  notificationHref,
  sendReminder,
  sortedNotifications,
  unreadNotificationCount,
  useOwnerState,
} from "@/owner/store";
import { useWideLayout } from "@/owner/useWideLayout";
import type { Church, OwnerNotification } from "@/owner/types";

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

const NotificationRow = ({
  notification,
  wide,
  selected,
  onSelect,
}: {
  notification: OwnerNotification;
  /// From 1600px the row opens the notification in the panel beside the
  /// list instead of navigating away to the record it is about.
  wide: boolean;
  selected: boolean;
  onSelect: (notification: OwnerNotification) => void;
}) => {
  const unread = !notification.readAt;

  /// Selected beats unread: the blue tint says "you haven't dealt with
  /// this", the fill and the accent bar say "this is the one open".
  const className = `-mx-4 flex items-start gap-3.5 px-4 py-4.5 transition-[background-color,box-shadow] duration-150 ease-out ${
    wide && selected
      ? "bg-owner-sunken shadow-[inset_3px_0_0_var(--color-owner-accent-blue)]"
      : unread
        ? "bg-owner-tint-blue"
        : "hover:bg-owner-hover"
  }`;

  const content = (
    <>
      {unread ? (
        <span className="mt-3.5 size-2 flex-none rounded-full bg-owner-accent-blue" aria-label="Unread" />
      ) : (
        <span className="w-2 flex-none" />
      )}
      <NotificationIcon type={notification.type} />
      <span className="min-w-0 flex-1">
        <span className={`block text-owner-ink text-body ${unread ? "font-semibold" : ""}`}>
          {notification.title}
        </span>
        <span className="mt-0.5 block text-owner-ink-3 text-secondary">{notification.detail}</span>
      </span>
      <span className="flex-none text-owner-ink-3 text-secondary">{timeLabel(notification.createdAt)}</span>
    </>
  );

  const open = () => {
    markNotificationRead(notification.id);
    onSelect(notification);
  };

  if (!wide) {
    return (
      <Link
        to={notificationHref(notification)}
        onClick={() => markNotificationRead(notification.id)}
        className={className}
      >
        {content}
      </Link>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? "true" : undefined}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") open();
      }}
      className={`${className} cursor-pointer`}
    >
      {content}
    </div>
  );
};

const NotificationsPage = () => {
  const state = useOwnerState();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [emailChurch, setEmailChurch] = useState<Church | null>(null);
  const wide = useWideLayout();

  const notifications = sortedNotifications(state).filter((n) => filter === "all" || !n.readAt);
  const unread = unreadNotificationCount(state);

  /// The panel always has something in it: whatever the owner opened, or
  /// the newest notification, which is the one they came to read.
  const selected = notifications.find((n) => n.id === selectedId) ?? notifications[0];
  const selectedChurch = findChurch(state, selected?.churchId);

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

      {/*
        From 1600px the notification opens in a 480px panel beside the
        list rather than navigating away — the W-O7 artboard's grid.
      */}
      <div className="min-[1600px]:grid min-[1600px]:grid-cols-[minmax(0,1fr)_480px] min-[1600px]:items-start min-[1600px]:gap-14">
      <div className="min-w-0">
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
                <NotificationRow
                  key={notification.id}
                  notification={notification}
                  wide={wide}
                  selected={selected?.id === notification.id}
                  onSelect={(picked) => setSelectedId(picked.id)}
                />
              ))}
            </div>
          </section>
        ))
      )}
      </div>

        {wide && selected ? (
          <SelectedNotificationPanel
            notification={selected}
            when={`${dayLabel(selected.createdAt)}, ${timeLabel(selected.createdAt)}`}
            onEmailContact={
              selected.type === "card-expiring" && selectedChurch
                ? () => setEmailChurch(selectedChurch)
                : undefined
            }
          />
        ) : null}
      </div>

      {emailChurch ? (
        <EmailPreviewDialog
          title={`Email ${emailChurch.shortName} about the card?`}
          to={`${emailChurch.metaAdminContact.fullName} · ${emailChurch.metaAdminContact.email}`}
          {...cardExpiryEmailContent(emailChurch)}
          confirmLabel="Send email"
          onCancel={() => setEmailChurch(null)}
          onConfirm={() => {
            sendReminder(emailChurch.id, "card-expiry");
            setEmailChurch(null);
          }}
        />
      ) : null}
    </div>
  );
};

export default NotificationsPage;
