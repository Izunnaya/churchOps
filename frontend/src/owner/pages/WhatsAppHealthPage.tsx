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
import FailuresPanel from "@/owner/components/FailuresPanel";
import SectionHeader from "@/owner/components/SectionHeader";
import EmailPreviewDialog from "@/owner/components/EmailPreviewDialog";
import { useWideLayout } from "@/owner/useWideLayout";
import {
  FAILURE_REASON_COPY,
  allFailedMessages,
  cardExpiryEmailContent,
  churchHealthTotals,
  findChurch,
  formatCardExpiry,
  formatDateTime,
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

/// Coloured only where the design does: Delivered green, Retrying muted,
/// Failed red, Sent plain ink.
type FigureTone = "done" | "muted" | "bad";
const FIGURE_TONE_CLASS: Record<FigureTone, string> = {
  done: "text-owner-state-done-ink",
  muted: "text-owner-ink-3",
  bad: "text-owner-accent-red",
};

const Figure = ({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: FigureTone;
}) => (
  <div className="min-w-0 flex-1">
    <p className="owner-section-label">{label}</p>
    <p className={`mt-0.5 owner-stat ${tone ? FIGURE_TONE_CLASS[tone] : "text-owner-ink"}`}>{value}</p>
    {note ? <p className="mt-0.5 text-owner-ink-3 text-secondary">{note}</p> : null}
  </div>
);

/// A per-church figure on the mobile card — one of four in a row, not the
/// platform's own hero stat, so it stays at body size rather than
/// competing with the totals above it. Coloured the same way as Figure.
const MiniFigure = ({ label, value, tone }: { label: string; value: React.ReactNode; tone?: FigureTone }) => (
  <div className="min-w-0">
    <p className="text-[12px] text-owner-ink-3">{label}</p>
    <p className={`owner-mini-stat owner-num mt-0.5 ${tone ? FIGURE_TONE_CLASS[tone] : "text-owner-ink"}`}>{value}</p>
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
  const time = formatDateTime(occurredAt);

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

/// The wide table's seventh column: a 6px bar and the figure beside it.
/// Only drawn from 1600px, where the canvas has room for it.
const WIDE_TABLE_COLUMNS = "min-[1600px]:grid-cols-[minmax(0,1fr)_190px_80px_100px_90px_80px_140px]";

const DeliveryRate = ({ percent }: { percent: number | null }) => (
  <span className="hidden items-center gap-2.5 min-[1600px]:flex">
    <span className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-owner-sunken">
      <span
        className="block h-full rounded-[3px] bg-owner-state-done-ink"
        style={{ width: `${percent ?? 0}%` }}
      />
    </span>
    <span className="owner-num w-9 flex-none text-right text-owner-ink text-secondary">
      {percent === null ? "—" : `${percent}%`}
    </span>
  </span>
);

const WhatsAppHealthPage = () => {
  const state = useOwnerState();
  const [params, setParams] = useSearchParams();
  const [emailChurch, setEmailChurch] = useState<Church | null>(null);
  /// Above the O5a branch below, because a hook cannot sit after a return.
  const wide = useWideLayout();

  const filterChurchId = params.get("church");
  const filterChurch = findChurch(state, filterChurchId ?? undefined);

  if (filterChurch) {
    const totals = churchHealthTotals(filterChurch);
    /// O5a is a single-record page, so it keeps its 880px block and the
    /// canvas's slide-and-centre rule carries it across a wide monitor.
    /// `W-O5-Filtered` was drawn for it on 18 December.
    return (
      <div className="owner-single-column">
        <h1 className="text-owner-ink owner-page-title">WhatsApp health</h1>
        <p className="mt-1.5 text-owner-ink-3 text-body">
          {filterChurch.whatsapp.number} · {periodLabel()}
        </p>

        <div className="mt-5 flex items-center gap-3">
          <span className="inline-flex h-8 items-center gap-2 rounded-owner-chip bg-owner-avatar-bg pl-3 pr-1 text-owner-ink-2 text-chip">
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

        <div className="mt-8 grid grid-cols-2 gap-8 sm:mt-12 sm:grid-cols-4 sm:mb-14">
          <Figure label="Sent" value={totals.sent} note="This month" />
          <Figure
            label="Delivered"
            value={totals.delivered}
            note={totals.deliveredPercent === null ? "—" : `${totals.deliveredPercent}%`}
            tone="done"
          />
          <Figure label="Retrying" value={totals.retrying} note="Within the hour" tone="muted" />
          <Figure label="Failed" value={totals.failed} note="Below" tone="bad" />
        </div>

        <section className="mt-14">
          <div className="border-b border-owner-line pb-3">
            <SectionHeader label="Failed this month" description="The person still sees it in the app." />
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

  const failures = allFailedMessages(state);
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

      <div className="mt-8 grid grid-cols-2 gap-8 sm:mt-12 sm:grid-cols-4 sm:mb-14">
        <Figure label="Sent" value={totals.sent} note={`${problemChurches.length + healthyChurches.length} live churches`} />
        <Figure
          label="Delivered"
          value={totals.delivered}
          note={totals.deliveredPercent === null ? "—" : `${totals.deliveredPercent}%`}
          tone="done"
        />
        <Figure label="Retrying" value={totals.retrying} note="Within the hour" tone="muted" />
        <Figure
          label="Failed"
          value={totals.failed}
          tone="bad"
          note={
            <Link to="/owner/whatsapp/failed" className="font-semibold text-owner-accent-blue">
              See why ›
            </Link>
          }
        />
      </div>

      {/*
        From 1600px the failures sit beside the table rather than behind a
        "See why" link — the W-O5 artboard's 400px column, 56px clear.
      */}
      <div className="mt-14 min-[1600px]:grid min-[1600px]:grid-cols-[minmax(0,1fr)_400px] min-[1600px]:items-start min-[1600px]:gap-14">
      <div className="min-w-0">
      <section>
        <div className="border-b border-owner-line pb-3">
          <SectionHeader label="By church" description="Problems first" />
        </div>

        {/*
          The design draws this as a real table on a wide screen — one row
          per church, with Sent/Delivered/Retrying/Failed as their own
          right-aligned columns — and as a stacked card on a phone, where a
          healthy church is one line and a problem church gets the same
          four-figure mini-grid O5's own totals use above. Two renders of
          the same rows, not one layout squeezed into both widths.
        */}
        <div className="hidden sm:block">
          <div className={`grid grid-cols-[minmax(0,1fr)_170px_70px_90px_80px_70px] ${WIDE_TABLE_COLUMNS} gap-4 border-b border-owner-line py-3`}>
            <span className="owner-section-label">Church</span>
            <span className="owner-section-label">Number</span>
            <span className="owner-section-label text-right">Sent</span>
            <span className="owner-section-label text-right">Delivered</span>
            <span className="owner-section-label text-right">Retrying</span>
            <span className="owner-section-label text-right">Failed</span>
            <span className="hidden owner-section-label min-[1600px]:block">Delivery rate</span>
          </div>
          {[...problemChurches, ...healthyChurches].map((church) => {
            const churchTotals = churchHealthTotals(church);
            const hasProblem = problemChurches.includes(church);
            return (
              <div
                key={church.id}
                className={`grid grid-cols-[minmax(0,1fr)_170px_70px_90px_80px_70px] ${WIDE_TABLE_COLUMNS} items-center gap-4 border-b border-owner-line py-5 text-body last:border-b-0`}
              >
                {hasProblem ? (
                  <div>
                    <Link to={`/owner/churches/${church.id}`} className="font-semibold text-owner-ink">
                      {church.name}
                    </Link>
                    <div className="mt-2 flex items-center gap-3">
                      <Chip tone="act" label={`Card expires ${formatCardExpiry(church)}`} />
                      <button
                        type="button"
                        onClick={() => setEmailChurch(church)}
                        className="text-owner-accent-blue text-secondary font-semibold"
                      >
                        Email contact
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <Link to={`/owner/churches/${church.id}`} className="font-semibold text-owner-ink">
                      {church.name}
                    </Link>
                    <Chip tone="done" label="Healthy" />
                  </div>
                )}
                <span className="owner-num text-owner-ink-3">{church.whatsapp.number}</span>
                <span className="owner-num text-right text-owner-ink">{churchTotals.sent}</span>
                <span className="owner-num text-right font-semibold text-owner-state-done-ink">
                  {churchTotals.delivered}
                </span>
                <span className="owner-num text-right text-owner-ink-3">{churchTotals.retrying}</span>
                <span className="owner-num text-right font-semibold text-owner-accent-red">{churchTotals.failed}</span>
                <DeliveryRate percent={churchTotals.deliveredPercent} />
              </div>
            );
          })}
        </div>

        <div className="sm:hidden">
          {[...problemChurches, ...healthyChurches].map((church) => {
            const churchTotals = churchHealthTotals(church);
            const hasProblem = problemChurches.includes(church);
            if (!hasProblem) {
              return (
                <div key={church.id} className="flex items-center justify-between gap-3 border-b border-owner-line py-5 last:border-b-0">
                  <div className="min-w-0">
                    <Link to={`/owner/churches/${church.id}`} className="text-owner-ink text-body font-semibold">
                      {church.name}
                    </Link>
                    <p className="mt-0.5 text-owner-ink-3 text-secondary">
                      {churchTotals.sent} sent
                      {churchTotals.deliveredPercent !== null ? (
                        <>
                          {" "}
                          ·{" "}
                          <span className="font-semibold text-owner-state-done-ink">
                            {churchTotals.deliveredPercent}% delivered
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <Chip tone="done" label="Healthy" />
                </div>
              );
            }
            return (
              <div key={church.id} className="border-b border-owner-line py-5 last:border-b-0">
                <Link to={`/owner/churches/${church.id}`} className="text-owner-ink text-body font-semibold">
                  {church.name}
                </Link>
                <p className="mt-0.5 owner-num text-owner-ink-3 text-secondary">{church.whatsapp.number}</p>
                <div className="mt-2.5">
                  <Chip tone="act" label={`Card expires ${formatCardExpiry(church)}`} />
                </div>
                <div className="mt-3.5 grid grid-cols-4 gap-2">
                  <MiniFigure label="Sent" value={churchTotals.sent} />
                  <MiniFigure label="Delivered" value={churchTotals.delivered} tone="done" />
                  <MiniFigure label="Retrying" value={churchTotals.retrying} tone="muted" />
                  <MiniFigure label="Failed" value={churchTotals.failed} tone="bad" />
                </div>
                <button
                  type="button"
                  onClick={() => setEmailChurch(church)}
                  className="mt-3 text-owner-accent-blue text-button"
                >
                  Email contact
                </button>
              </div>
            );
          })}
        </div>

        {notLiveCount > 0 ? (
          <p className="mt-4 text-owner-ink-3 text-secondary">
            {notLiveCount} church{notLiveCount === 1 ? " isn't" : "es aren't"} live yet.{" "}
            <Link to="/owner" className="font-semibold text-owner-accent-blue">
              See onboarding
            </Link>
          </p>
        ) : null}
      </section>
      </div>

        {wide ? <FailuresPanel rows={failures} /> : null}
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

export default WhatsAppHealthPage;
