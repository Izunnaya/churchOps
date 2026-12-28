/*
  The round, tinted badge that stands for a notification's kind.

  Tinted by meaning, the same four states everything else on these screens
  uses: amber for something the owner must act on, red for a failure,
  green for an approval, grey for a record of something already done. The
  icon is never the only signal — the row's own words say the same thing.

  Shared because O7 draws it twice at two sizes: once in the list, once at
  the top of the panel beside it.
*/

import { CircleAlert, Check, Clock, CreditCard, MessageSquare, Send, type LucideIcon } from "lucide-react";
import type { OwnerNotificationType } from "@/owner/types";

const TYPE_STYLE: Record<OwnerNotificationType, { icon: LucideIcon; bg: string; ink: string }> = {
  stuck: { icon: Clock, bg: "bg-owner-avatar-bg", ink: "text-owner-avatar-ink" },
  "card-expiring": { icon: CreditCard, bg: "bg-owner-state-act-bg", ink: "text-owner-state-act-ink" },
  "message-failed": { icon: CircleAlert, bg: "bg-owner-state-problem-bg", ink: "text-owner-state-problem-ink" },
  "reminder-sent": { icon: Send, bg: "bg-owner-avatar-bg", ink: "text-owner-avatar-ink" },
  "meta-approval": { icon: Check, bg: "bg-owner-state-done-bg", ink: "text-owner-state-done-ink" },
  "monthly-summary": { icon: MessageSquare, bg: "bg-owner-avatar-bg", ink: "text-owner-avatar-ink" },
};

const NotificationIcon = ({ type }: { type: OwnerNotificationType }) => {
  const style = TYPE_STYLE[type];
  const Icon = style.icon;

  return (
    <span className={`flex size-9 flex-none items-center justify-center rounded-full ${style.bg} ${style.ink}`}>
      <Icon aria-hidden size={16} />
    </span>
  );
};

export default NotificationIcon;
