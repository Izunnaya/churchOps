/*
  O7's wide-monitor panel: the notification the owner opened, in full.

  On a narrower screen a notification is a row that navigates away to the
  record it is about. Past 1600px the canvas opens it beside the list
  instead, so the owner reads what happened and acts on it without losing
  their place in the day's notifications.

  Only the card-expiry notification has its full copy drawn, so it is the
  only one with a body of its own and the only one with a primary action.
  The rest show the line the row shows and a link to the record — honest
  about what we were given rather than filled in with invented prose.
*/

import { Link } from "react-router-dom";
import { PrimaryButton } from "@/owner/components/Buttons";
import NotificationIcon from "@/owner/components/NotificationIcon";
import WidePanel from "@/owner/components/WidePanel";
import { notificationHref, notificationOpenLabel } from "@/owner/store";
import type { OwnerNotification } from "@/owner/types";

const SelectedNotificationPanel = ({
  notification,
  when,
  onEmailContact,
}: {
  notification: OwnerNotification;
  /// Already formatted by the page, which owns the "Today, 8:30 AM" rule.
  when: string;
  /// Only offered where there is a contact to email, so the panel never
  /// shows a button that would open a dialog about nobody.
  onEmailContact?: () => void;
}) => {
  const paragraphs = notification.body ?? [notification.detail];

  return (
    <WidePanel label="Selected notification">
      <div className="flex items-center gap-3">
        <NotificationIcon type={notification.type} />
        <span className="text-owner-ink-3 text-secondary">{when}</span>
      </div>

      <h2 className="mt-4 text-[20px] leading-7 font-semibold text-owner-ink">{notification.title}</h2>

      {paragraphs.map((paragraph, index) => (
        <p key={paragraph} className={`${index === 0 ? "mt-2.5" : "mt-3"} text-owner-ink-2 text-body leading-6`}>
          {paragraph}
        </p>
      ))}

      <div className="mt-7 flex flex-wrap items-center gap-4">
        {onEmailContact ? <PrimaryButton onClick={onEmailContact}>Email contact</PrimaryButton> : null}
        <Link
          to={notificationHref(notification)}
          className="text-owner-accent-blue text-button font-semibold"
        >
          {notificationOpenLabel(notification)}
        </Link>
      </div>
    </WidePanel>
  );
};

export default SelectedNotificationPanel;
