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
import { Link } from "react-router-dom";
import { ChevronRight, Plus, Search } from "lucide-react";
import Chip from "@/owner/components/Chip";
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

const SKIP_WORDS = new Set(["the", "st", "st.", "of", "and"]);

/// Two letters from a church's name, for the row's avatar. Skips small
/// connecting words so "Christ the Good Shepherd" reads as "CG", not the
/// "the" that happens to come first.
const initials = (name: string): string =>
  name
    .split(/[\s,]+/)
    .filter((word) => word && !SKIP_WORDS.has(word.toLowerCase()))
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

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

const AttentionRow = ({ church, onRemind }: { church: Church; onRemind: (church: Church) => void }) => {
  const chip = attentionChip(church);
  const onboarding = church.status === "onboarding";

  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-owner-line py-5 last:border-b-0">
      <span className="flex size-9 flex-none items-center justify-center rounded-full bg-owner-avatar-bg text-secondary font-semibold text-owner-avatar-ink">
        {initials(church.name)}
      </span>

      <div className="min-w-0 flex-1">
        <div className="text-row-title text-owner-ink">{church.name}</div>
        <p className="mt-0.5 text-owner-ink-3 text-secondary">
          {onboarding
            ? onboardingSubtitle(church)
            : "Live · messages stop if the card on Meta runs out"}
        </p>
        {onboarding ? <ProgressBar steps={church.steps} /> : null}
      </div>

      <Chip tone={chip.tone} label={chip.label} />

      <SecondaryButton onClick={() => onRemind(church)}>
        {onboarding ? "Remind" : "Email contact"}
      </SecondaryButton>

      <Link
        to={onboarding ? `/owner/churches/${church.id}/connect` : `/owner/churches/${church.id}`}
        aria-label={`Open ${church.shortName}`}
        className="flex p-1 text-owner-ink-5"
      >
        <ChevronRight aria-hidden size={18} />
      </Link>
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
      <Link to={`/owner/churches/${church.id}`} className="flex min-h-18 items-center gap-4 py-5">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-owner-avatar-bg text-secondary font-semibold text-owner-avatar-ink">
          {initials(church.name)}
        </span>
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
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1 className="text-owner-ink text-owner-page-title">Churches</h1>
          <p className="mt-1.5 text-owner-ink-3 text-body">{churchesSummary(state)}</p>
        </div>

        <div className="flex flex-none items-center gap-2.5">
          <label className="flex h-owner-control w-60 items-center gap-2 rounded-owner-control border border-owner-line-2 px-3.5 text-owner-ink-3">
            <Search aria-hidden size={17} />
            <input
              aria-label="Search churches"
              placeholder="Search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-body text-owner-ink outline-none placeholder:text-owner-placeholder"
            />
          </label>
          <Link to="/owner/churches/new">
            <PrimaryButton>
              <Plus aria-hidden size={17} strokeWidth={2.2} />
              Add church
            </PrimaryButton>
          </Link>
        </div>
      </div>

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
