/*
  O5 — WhatsApp health, and O5a, the same screen filtered to one church via
  ?church=.

  Each church sends from its own number and pays Meta for its own messages,
  so there is no single pipe to watch. One church's card can expire while
  the rest are fine, and nobody at that church will notice — the owner is
  the only person positioned to see it. The totals at the top are the
  platform's; "By church" is where a problem actually lives, which is why a
  church with one is listed before the healthy ones rather than wherever
  its name happens to sort.

  Delivered + retrying + failed always equals sent, by construction in the
  store rather than by three numbers happening to agree.
*/

import { Link, useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import Chip from "@/owner/components/Chip";
import EmailPreviewDialog from "@/owner/components/EmailPreviewDialog";
import {
  FAILURE_REASON_COPY,
  cardExpiryEmailContent,
  churchHealthTotals,
  findChurch,
  formatCardExpiry,
  healthTotals,
  healthyLiveChurches,
  liveChurchesWithProblem,
  onboardingChurches,
  sendReminder,
  useOwnerState,
} from "@/owner/store";
import { useState } from "react";
import type { Church, FailureReason } from "@/owner/types";

const periodLabel = (): string => {
  const now = new Date();
  const month = new Intl.DateTimeFormat("en-NG", { month: "short" }).format(now);
  return `1–${now.getDate()} ${month}`;
};

const Figure = ({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) => (
  <div className="min-w-0 flex-1">
    <p className="text-owner-ink-3 text-secondary">{label}</p>
    <p className="mt-0.5 text-owner-ink owner-stat">{value}</p>
    {note ? <p className="mt-0.5 text-owner-ink-3 text-secondary">{note}</p> : null}
  </div>
);

/// A per-church figure — one of four in a row, not the platform's own hero
/// stat, so it stays at body size rather than competing with the totals
/// above it.
const MiniFigure = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="min-w-0">
    <p className="text-caption text-owner-ink-4">{label}</p>
    <p className="owner-mini-stat mt-0.5 text-owner-ink">{value}</p>
  </div>
);

const FailedRow = ({ church, label, recipientRole, maskedNumber, reason, occurredAt }: {
  church: Church;
  label: string;
  recipientRole: string;
  maskedNumber: string;
  reason: FailureReason;
  occurredAt: string;
}) => {
  const copy = FAILURE_REASON_COPY[reason];
  const time = new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(occurredAt))
    .replace(/,/g, "");

  return (
    <div className="flex flex-wrap items-start gap-6 border-b border-owner-line py-5 last:border-b-0">
      <div className="min-w-50 flex-1">
        <div className="text-owner-ink text-body font-semibold">
          {label} · {recipientRole}
        </div>
        <p className="mt-0.5 text-owner-ink-3 text-secondary">
          {church.name} · {maskedNumber} · {time}
        </p>
      </div>
      <div className="max-w-70 flex-none">
        <Chip tone="problem" label={copy.label} />
        <p className="mt-2 text-owner-ink-3 text-secondary">{copy.fix}</p>
      </div>
    </div>
  );
};

const WhatsAppHealthPage = () => {
  const state = useOwnerState();
  const [params, setParams] = useSearchParams();
  const [emailChurch, setEmailChurch] = useState<Church | null>(null);

  const filterChurchId = params.get("church");
  const filterChurch = findChurch(state, filterChurchId ?? undefined);

  if (filterChurch) {
    const totals = churchHealthTotals(filterChurch);
    return (
      <div>
        <h1 className="text-owner-ink owner-page-title">WhatsApp health</h1>
        <p className="mt-1.5 text-owner-ink-3 text-body">
          {filterChurch.whatsapp.number} · {periodLabel()}
        </p>

        <div className="mt-5 flex items-center gap-3">
          <span className="inline-flex h-owner-chip items-center gap-2 rounded-owner-chip bg-owner-avatar-bg pl-3 pr-1 text-owner-ink-2 text-chip">
            Church: {filterChurch.name}
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setParams({})}
              className="flex size-6 items-center justify-center"
            >
              <X aria-hidden size={14} />
            </button>
          </span>
          <Link to="/owner/whatsapp" className="text-owner-accent-blue text-secondary font-semibold">
            Show all churches
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-6 border-y border-owner-line py-6 sm:grid-cols-4">
          <Figure label="Sent" value={totals.sent} note="This month" />
          <Figure label="Delivered" value={totals.delivered} note={totals.deliveredPercent === null ? "—" : `${totals.deliveredPercent}%`} />
          <Figure label="Retrying" value={totals.retrying} note="Within the hour" />
          <Figure label="Failed" value={totals.failed} note="Below" />
        </div>

        <section className="mt-9">
          <div className="border-b border-owner-line pb-3">
            <h2 className="text-owner-ink text-detail-header">Failed this month</h2>
            <p className="mt-1 text-owner-ink-3 text-secondary">The person still sees it in the app.</p>
          </div>
          {filterChurch.failedMessages.length === 0 ? (
            <p className="py-5 text-owner-ink-3 text-body">Nothing failed this month.</p>
          ) : (
            filterChurch.failedMessages.map((message) => (
              <FailedRow key={message.id} church={filterChurch} {...message} />
            ))
          )}
        </section>
      </div>
    );
  }

  const totals = healthTotals(state);
  const problemChurches = liveChurchesWithProblem(state);
  const healthyChurches = healthyLiveChurches(state);
  const notLiveCount = onboardingChurches(state).length;

  return (
    <div>
      <h1 className="text-owner-ink owner-page-title">WhatsApp health</h1>
      <p className="mt-1.5 text-owner-ink-3 text-body">
        Each church sends from its own number · {periodLabel()}
      </p>

      <div className="mt-8 grid grid-cols-2 gap-6 border-y border-owner-line py-6 sm:grid-cols-4">
        <Figure label="Sent" value={totals.sent} note={`${problemChurches.length + healthyChurches.length} live churches`} />
        <Figure label="Delivered" value={totals.delivered} note={totals.deliveredPercent === null ? "—" : `${totals.deliveredPercent}%`} />
        <Figure label="Retrying" value={totals.retrying} note="Within the hour" />
        <Figure
          label="Failed"
          value={totals.failed}
          note={
            <Link to="/owner/whatsapp/failed" className="font-semibold text-owner-accent-blue">
              See why ›
            </Link>
          }
        />
      </div>

      <section>
        <div className="border-b border-owner-line pb-3">
          <h2 className="text-owner-ink text-detail-header">By church</h2>
          <p className="mt-1 text-owner-ink-3 text-secondary">Problems first</p>
        </div>

        {[...problemChurches, ...healthyChurches].map((church) => {
          const churchTotals = churchHealthTotals(church);
          const hasProblem = problemChurches.includes(church);
          return (
            <div key={church.id} className="border-b border-owner-line py-5">
              <Link to={`/owner/churches/${church.id}`} className="text-owner-ink text-body font-semibold">
                {church.name}
              </Link>
              <p className="mt-0.5 text-owner-ink-3 text-secondary">{church.whatsapp.number}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                {hasProblem ? (
                  <>
                    <Chip tone="act" label={`Card expires ${formatCardExpiry(church)}`} />
                    <button
                      type="button"
                      onClick={() => setEmailChurch(church)}
                      className="text-owner-accent-blue text-secondary font-semibold"
                    >
                      Email contact
                    </button>
                  </>
                ) : (
                  <Chip tone="done" label="Healthy" />
                )}
              </div>
              <div className="mt-3.5 grid grid-cols-4 gap-2">
                <MiniFigure label="Sent" value={churchTotals.sent} />
                <MiniFigure label="Delivered" value={churchTotals.delivered} />
                <MiniFigure label="Retrying" value={churchTotals.retrying} />
                <MiniFigure label="Failed" value={churchTotals.failed} />
              </div>
            </div>
          );
        })}

        {notLiveCount > 0 ? (
          <p className="mt-4 text-owner-ink-3 text-secondary">
            {notLiveCount} church{notLiveCount === 1 ? "" : "es"} not live yet.{" "}
            <Link to="/owner" className="font-semibold text-owner-accent-blue">
              See onboarding
            </Link>
          </p>
        ) : null}
      </section>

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

export default WhatsAppHealthPage;
