/*
  O1 — Churches.

  The owner's whole job, on one screen: which churches are still being set
  up, which are running into a problem, and which are simply fine.

  "Needs attention" is deliberately not "Onboarding" — it holds a church
  mid-setup and a live church whose Meta card is about to expire side by
  side, because both are the same kind of thing to the owner: something that
  will go quiet unless they act. A live church only earns the green "Live"
  chip once it has nothing currently wrong with it.
*/

import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Plus, Search } from "lucide-react";
import Chip from "@/owner/components/Chip";
import ChurchAvatar from "@/owner/components/ChurchAvatar";
import ProgressBar from "@/owner/components/ProgressBar";
import EmailPreviewDialog from "@/owner/components/EmailPreviewDialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import {
  attentionChip,
  cardExpiryEmailContent,
  churchesSummary,
  firstName,
  healthyLiveChurches,
  needsAttentionChurches,
  ordinal,
  reminderEmailContent,
  sendReminder,
  stepProgress,
  useOwnerState,
} from "@/owner/store";
import type { Church, OnboardingStepId } from "@/owner/types";

const lastReminderLabel = (church: Church): string | null => {
  const last = church.reminders[church.reminders.length - 1];
  if (!last) return null;
  const date = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short" })
    .format(new Date(last.sentAt))
    .replace(/,/g, "");
  return `last reminder ${date}`;
};

const BLOCKED_SHORT: Record<OnboardingStepId, string> = {
  "number-connected": "number not connected",
  "messages-approved": "name and messages not approved",
  "payment-card": "no payment card on Meta",
  "test-message": "test message not sent",
  "secretary-login": "ready to send the Secretary login",
};

const onboardingSubtitle = (church: Church): string => {
  const { currentNumber, total, blockedStep } = stepProgress(church);
  const parts = [`Onboarding step ${currentNumber} of ${total}`];
  if (blockedStep) parts.push(BLOCKED_SHORT[blockedStep.id]);
  const reminder = lastReminderLabel(church);
  if (reminder) parts.push(reminder);
  return parts.join(" · ");
};

/*
  The whole row opens the church — not just the chevron at its end. A row is
  a `<div>` with its own click and Enter/Space handling rather than a real
  `<a>`, because the action button inside it (Remind, Email contact) needs
  to sit in the same row on a wide screen without nesting one clickable
  element inside another.

  On a phone there's no room for the action beside the row, so it drops to
  its own line below, indented under the avatar, and needs no such handling
  of its own — it's a plain sibling link, not nested in anything.
*/
const AttentionRow = ({ church, onRemind }: { church: Church; onRemind: (church: Church) => void }) => {
  const chip = attentionChip(church);
  const onboarding = church.status === "onboarding";
  const navigate = useNavigate();
  const href = onboarding ? `/owner/churches/${church.id}/connect` : `/owner/churches/${church.id}`;
  const actionLabel = onboarding ? "Remind" : "Email contact";

  return (
    <li className="border-b border-owner-line py-5 last:border-b-0">
      <div
        role="link"
        tabIndex={0}
        aria-label={`Open ${church.shortName}`}
        onClick={() => navigate(href)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") navigate(href);
        }}
        className="flex cursor-pointer items-start gap-3.5 sm:items-center"
      >
        <ChurchAvatar name={church.name} logoUrl={church.logoUrl} size={36} />

        <div className="min-w-0 flex-1">
          <div className="text-row-title text-owner-ink">{church.name}</div>
          <p className="mt-0.5 text-owner-ink-3 text-secondary">
            {onboarding
              ? onboardingSubtitle(church)
              : "Live · messages stop if the card on Meta runs out"}
          </p>
          {onboarding ? <ProgressBar steps={church.steps} /> : null}
          <div className="mt-2.5 sm:hidden">
            <Chip tone={chip.tone} label={chip.label} />
          </div>
        </div>

        <div className="hidden flex-none items-center gap-3 sm:flex">
          <Chip tone={chip.tone} label={chip.label} />
          <SecondaryButton
            onClick={(event) => {
              event.stopPropagation();
              onRemind(church);
            }}
          >
            {actionLabel}
          </SecondaryButton>
          <ChevronRight aria-hidden size={18} className="flex-none text-owner-ink-5" />
        </div>
      </div>

      <div className="mt-3 pl-12.5 sm:hidden">
        <button type="button" onClick={() => onRemind(church)} className="text-owner-accent-blue text-button">
          {actionLabel}
        </button>
      </div>
    </li>
  );
};

const LiveRow = ({ church }: { church: Church }) => {
  const chip = attentionChip(church);
  const deliveredPercent =
    church.messagesSentThisMonth === 0
      ? null
      : Math.round((church.messagesDeliveredThisMonth / church.messagesSentThisMonth) * 100);

  return (
    <li className="border-b border-owner-line last:border-b-0">
      <Link to={`/owner/churches/${church.id}`} className="flex items-center gap-3.5 py-5">
        <ChurchAvatar name={church.name} logoUrl={church.logoUrl} size={36} />
        <div className="min-w-0 flex-1">
          <div className="text-row-title text-owner-ink">{church.name}</div>
          <p className="mt-0.5 text-owner-ink-3 text-secondary">
            {church.userCount} {church.userCount === 1 ? "user" : "users"} · {church.whatsapp.number}
            {deliveredPercent !== null ? ` · ${deliveredPercent}% delivered` : ""}
          </p>
        </div>
        <Chip tone={chip.tone} label={chip.label} />
        <ChevronRight aria-hidden size={18} className="flex-none text-owner-ink-5" />
      </Link>
    </li>
  );
};

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) => (
  <section className="mt-9 first:mt-0">
    <div className="flex items-end justify-between gap-4 border-b border-owner-line pb-3">
      <div>
        <h2 className="text-owner-ink text-detail-header">{title}</h2>
        {description ? <p className="mt-0.5 text-owner-ink-3 text-secondary">{description}</p> : null}
      </div>
    </div>
    {children}
  </section>
);

const ChurchesPage = () => {
  const state = useOwnerState();
  const [query, setQuery] = useState("");
  const [remindChurch, setRemindChurch] = useState<Church | null>(null);

  const attention = needsAttentionChurches(state);
  const live = healthyLiveChurches(state);

  const match = (church: Church): boolean =>
    church.name.toLowerCase().includes(query.trim().toLowerCase());

  const filteredAttention = useMemo(() => attention.filter(match), [attention, query]);
  const filteredLive = useMemo(() => live.filter(match), [live, query]);

  const remindType = remindChurch?.status === "onboarding" ? "step" : "card-expiry";

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-owner-ink owner-page-title">Churches</h1>
          <p className="mt-1.5 text-owner-ink-3 text-body">{churchesSummary(state)}</p>
        </div>

        <Link to="/owner/churches/new" className="flex-none">
          <PrimaryButton>
            <Plus aria-hidden size={17} strokeWidth={2.2} />
            <span className="hidden sm:inline">Add church</span>
            <span className="sm:hidden">Add</span>
          </PrimaryButton>
        </Link>
      </div>

      <label className="mt-6 flex h-owner-control w-full items-center gap-2 rounded-owner-control border border-owner-line-2 px-3.5 text-owner-ink-3 sm:mt-5 sm:w-60">
        <Search aria-hidden size={17} />
        <input
          aria-label="Search churches"
          placeholder="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-body text-owner-ink outline-none placeholder:text-owner-placeholder"
        />
      </label>

      {filteredAttention.length > 0 ? (
        <Section title="Needs attention">
          <ul>
            {filteredAttention.map((church) => (
              <AttentionRow key={church.id} church={church} onRemind={setRemindChurch} />
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Live">
        {filteredLive.length === 0 ? (
          <p className="py-5 text-owner-ink-3 text-body">
            {query.trim() ? "No church matches that search." : "No church is live and healthy yet."}
          </p>
        ) : (
          <ul>
            {filteredLive.map((church) => (
              <LiveRow key={church.id} church={church} />
            ))}
          </ul>
        )}
      </Section>

      {remindChurch ? (
        remindType === "step" ? (
          <EmailPreviewDialog
            title={`Send a reminder to ${firstName(remindChurch.metaAdminContact.fullName)}?`}
            to={`${remindChurch.metaAdminContact.fullName} · ${remindChurch.metaAdminContact.email}`}
            {...reminderEmailContent(remindChurch)}
            note={
              remindChurch.reminders.length > 0
                ? `This will be the ${ordinal(remindChurch.reminders.length + 1)} reminder.`
                : "This will be the first reminder."
            }
            confirmLabel="Send reminder"
            onCancel={() => setRemindChurch(null)}
            onConfirm={() => {
              sendReminder(remindChurch.id, "step");
              setRemindChurch(null);
            }}
          />
        ) : (
          <EmailPreviewDialog
            title={`Email ${remindChurch.shortName} about the card?`}
            to={`${remindChurch.metaAdminContact.fullName} · ${remindChurch.metaAdminContact.email}`}
            {...cardExpiryEmailContent(remindChurch)}
            confirmLabel="Send email"
            onCancel={() => setRemindChurch(null)}
            onConfirm={() => {
              sendReminder(remindChurch.id, "card-expiry");
              setRemindChurch(null);
            }}
          />
        )
      ) : null}
    </div>
  );
};

export default ChurchesPage;
