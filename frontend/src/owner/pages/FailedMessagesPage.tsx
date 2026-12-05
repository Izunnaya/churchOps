/*
  O5b — Failed messages, across every church.

  Each row names when, what the message was, who it was for, the church,
  the masked number, why it failed and what fixes it — because the three
  reasons each need a different person to act, and "something went wrong"
  would send the owner to fix the wrong thing. A failed message is still in
  the person's in-app Notifications regardless, which is why none of the
  three fixes is "resend it automatically".
*/

import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import Chip from "@/owner/components/Chip";
import { FAILURE_REASON_COPY, allFailedMessages, useOwnerState } from "@/owner/store";

const FailedMessagesPage = () => {
  const state = useOwnerState();
  const rows = allFailedMessages(state);

  return (
    <div>
      <Link
        to="/owner/whatsapp"
        className="-ml-1 flex min-h-owner-touch items-center gap-1 text-owner-accent-blue text-body font-semibold"
      >
        <ChevronLeft aria-hidden size={18} />
        WhatsApp health
      </Link>

      <h1 className="mt-1 text-owner-ink text-owner-page-title">Failed messages</h1>

      <section className="mt-9">
        <div className="border-b border-owner-line pb-3">
          <h2 className="text-owner-ink text-detail-header">
            {rows.length} this month
          </h2>
          <p className="mt-1 text-owner-ink-3 text-secondary">
            Each person still sees the message in the app. Fix the reason so the next one arrives.
          </p>
        </div>

        {rows.length === 0 ? (
          <p className="py-5 text-owner-ink-3 text-body">Nothing has failed this month.</p>
        ) : (
          rows.map((row) => {
            const copy = FAILURE_REASON_COPY[row.reason];
            const time = new Intl.DateTimeFormat("en-NG", {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
            })
              .format(new Date(row.occurredAt))
              .replace(/,/g, "");

            return (
              <div key={row.id} className="flex flex-wrap items-start gap-6 border-b border-owner-line py-5 last:border-b-0">
                <div className="w-37.5 flex-none text-owner-ink-3 text-secondary">{time}</div>
                <div className="min-w-50 flex-1">
                  <div className="text-owner-ink text-body font-semibold">
                    {row.label} · {row.recipientRole}
                  </div>
                  <p className="mt-0.5 text-owner-ink-3 text-secondary">
                    {row.churchName} · {row.maskedNumber}
                  </p>
                </div>
                <div className="max-w-65 flex-none">
                  <Chip tone="problem" label={copy.label} />
                  <p className="mt-2 text-owner-ink-3 text-secondary">{copy.fix}</p>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};

export default FailedMessagesPage;
