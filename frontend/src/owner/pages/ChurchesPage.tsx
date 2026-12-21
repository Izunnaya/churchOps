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
import SectionHeader from "@/owner/components/SectionHeader";
import EmailPreviewDialog from "@/owner/components/EmailPreviewDialog";
import SelectedChurchPanel from "@/owner/components/SelectedChurchPanel";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import {
  attentionChip,
  cardExpiryEmailContent,
  firstName,
  formatDate,
  healthyLiveChurches,
  needsAttentionChurches,
  ordinal,
  reminderEmailContent,
  stepProgress,
} from "@/owner/store";
import { useOwnerChurches } from "@/api/OwnerChurchesApi";
import { useWideLayout } from "@/owner/useWideLayout";
import { toast } from "sonner";
import type { Church, OnboardingStepId } from "@/owner/types";

/*
  Both buttons on this screen that send something are still unconnected.

  They used to write a "reminder sent" row into localStorage and then show the
  history of it, which read on screen as an email that had gone out. Nothing
  sends one: there is no endpoint, and the screens that chased a church's Meta
  admin are parked. Saying so is the only honest state until there is.
*/
const NOTHING_SENT = "Reminders are not connected yet, so nothing was sent.";

const lastReminderLabel = (church: Church): string | null => {
  const last = church.reminders[church.reminders.length - 1];
  if (!last) return null;
  return `last reminder ${formatDate(last.sentAt)}`;
};

const BLOCKED_SHORT: Record<OnboardingStepId, string> = {
  "number-connected": "number not connected",
  "messages-approved": "name and messages not approved",
  "payment-card": "no payment card on Meta",
  "test-message": "test message not sent",
  "secretary-login": "ready to send the Secretary login",
};

/*
  What an onboarding row says under the church's name.

  Desktop used to read "Onboarding step 3 of 5 · no payment card on Meta · last
  reminder Tue 1 Dec". DEC-28 took the tracker away — four of its five steps
  were per-church-number steps — so a church from the server has no steps and
  there is no step to name.

  The fallback is not a shorter version of the old line, it is the only true
  thing left to say: the church was set up and its Secretary has not started.
  The canvas's own replacement reads "Live since Thu 3 Dec · Secretary hasn't
  signed in · login sent Thu 3 Dec", and the server records neither whether
  that login was sent nor whether she signed in. Writing that sentence without
  those two fields would be asserting both.
*/
const onboardingSubtitle = (church: Church, variant: "desktop" | "mobile"): string => {
  const { currentNumber, total, blockedStep } = stepProgress(church);
  if (total === 0) return "Set up · the Secretary has not signed in yet";

  const stepLabel = variant === "desktop" ? `Onboarding step ${currentNumber} of ${total}` : `Step ${currentNumber} of ${total}`;
  const parts = [stepLabel];
  if (blockedStep) parts.push(BLOCKED_SHORT[blockedStep.id]);
  if (variant === "desktop") {
    const reminder = lastReminderLabel(church);
    if (reminder) parts.push(reminder);
  }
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
/// The 3px left rail every Needs-attention row carries — grey for a church
/// waiting on itself, amber for one the owner must act on.
const railClassName = (tone: ReturnType<typeof attentionChip>["tone"]): string =>
  tone === "act" ? "before:bg-owner-mark-amber" : "before:bg-owner-ink-4";

const AttentionRow = ({
  church,
  onRemind,
  wide,
  selected,
  onSelect,
}: {
  church: Church;
  onRemind: (church: Church) => void;
  /// From 1600px a row selects into the panel beside the list instead of
  /// opening the church; the chevron is what opens it.
  wide: boolean;
  selected: boolean;
  onSelect: (church: Church) => void;
}) => {
  const chip = attentionChip(church);
  const onboarding = church.status === "onboarding";
  const navigate = useNavigate();
  const href = onboarding ? `/owner/churches/${church.id}/connect` : `/owner/churches/${church.id}`;
  const actionLabel = onboarding ? "Remind" : "Email contact";
  const activate = () => (wide ? onSelect(church) : navigate(href));

  return (
    <li className="border-b border-owner-line py-5 last:border-b-0">
      <div
        role={wide ? "button" : "link"}
        tabIndex={0}
        aria-label={wide ? `Select ${church.shortName}` : `Open ${church.shortName}`}
        aria-current={wide && selected ? "true" : undefined}
        onClick={activate}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") activate();
        }}
        className={`relative flex cursor-pointer items-start gap-3.5 pl-4 transition-[background-color,box-shadow] duration-150 ease-out before:absolute before:top-0 before:bottom-0 before:left-0 before:w-[3px] before:rounded-sm hover:bg-owner-hover hover:shadow-[-16px_0_0_var(--color-owner-hover),16px_0_0_var(--color-owner-hover)] sm:items-center ${railClassName(chip.tone)} ${
          wide && selected
            ? "bg-owner-hover shadow-[-16px_0_0_var(--color-owner-hover),16px_0_0_var(--color-owner-hover)]"
            : ""
        }`}
      >
        <ChurchAvatar name={church.name} logoUrl={church.logoUrl} size={36} />

        <div className="min-w-0 flex-1">
          <div className="text-row-title text-owner-ink">{church.name}</div>
          <p className="mt-0.5 text-owner-ink-3 text-secondary">
            <span className="sm:hidden">
              {onboarding
                ? onboardingSubtitle(church, "mobile")
                : "Live · messages stop if the card on Meta runs out"}
            </span>
            <span className="hidden sm:inline">
              {onboarding
                ? onboardingSubtitle(church, "desktop")
                : "Live · messages stop if the card on Meta runs out"}
            </span>
          </p>
          {/*
            Only when there are steps to show. A bar with nothing in it reads as
            "no progress", which is a claim about a tracker that no longer
            exists (DEC-28) rather than the absence of one.
          */}
          {onboarding && church.steps.length > 0 ? (
            <ProgressBar steps={church.steps} className="mt-2.5 w-40 sm:w-45" />
          ) : null}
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
          {wide ? (
            <Link
              to={href}
              aria-label={`Open ${church.shortName}`}
              onClick={(event) => event.stopPropagation()}
              className="flex flex-none items-center py-3 pl-1 text-owner-ink-5 transition-colors duration-150 ease-out hover:text-owner-ink-2"
            >
              <ChevronRight aria-hidden size={18} />
            </Link>
          ) : (
            <ChevronRight aria-hidden size={18} className="flex-none text-owner-ink-5" />
          )}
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

const LiveRow = ({
  church,
  wide,
  selected,
  onSelect,
}: {
  church: Church;
  /// Same split as AttentionRow: from 1600px the row selects into the
  /// panel and the chevron is what opens the church.
  wide: boolean;
  selected: boolean;
  onSelect: (church: Church) => void;
}) => {
  const chip = attentionChip(church);
  const href = `/owner/churches/${church.id}`;
  const deliveredPercent =
    church.messagesSentThisMonth === 0
      ? null
      : Math.round((church.messagesDeliveredThisMonth / church.messagesSentThisMonth) * 100);

  const className = `flex cursor-pointer items-center gap-3.5 py-5 transition-[background-color,box-shadow] duration-150 ease-out hover:bg-owner-hover hover:shadow-[-16px_0_0_var(--color-owner-hover),16px_0_0_var(--color-owner-hover)] ${
    wide && selected
      ? "bg-owner-hover shadow-[-16px_0_0_var(--color-owner-hover),16px_0_0_var(--color-owner-hover)]"
      : ""
  }`;

  const content = (
    <>
      <ChurchAvatar name={church.name} logoUrl={church.logoUrl} size={36} />
      <div className="min-w-0 flex-1">
        <div className="text-row-title text-owner-ink">{church.name}</div>
        <p className="mt-0.5 text-owner-ink-3 text-secondary sm:hidden">
          {church.userCount} {church.userCount === 1 ? "user" : "users"}
          {deliveredPercent !== null ? (
            <>
              {" "}
              · <span className="owner-num font-semibold text-owner-ink">{deliveredPercent}%</span> delivered
            </>
          ) : null}
        </p>
        {/*
          The separator belongs to the number, not to the line. A church
          provisioned before the form existed has no number on file, and a
          hard-coded "·" left the row reading "5 users ·" with nothing after
          it.
        */}
        <p className="mt-0.5 hidden text-owner-ink-3 text-secondary sm:block">
          {church.userCount} {church.userCount === 1 ? "user" : "users"}
          {church.whatsapp.number ? (
            <>
              {" · "}
              <span className="owner-num">{church.whatsapp.number}</span>
            </>
          ) : null}
        </p>
      </div>
      {deliveredPercent !== null ? (
        <div className="hidden flex-none flex-col items-end sm:flex">
          <b className="owner-num text-owner-ink">{deliveredPercent}%</b>
          <span className="text-owner-ink-3 text-caption">delivered</span>
        </div>
      ) : null}
      <Chip tone={chip.tone} label={chip.label} />
      {wide ? (
        <Link
          to={href}
          aria-label={`Open ${church.shortName}`}
          onClick={(event) => event.stopPropagation()}
          className="flex flex-none items-center py-3 pl-1 text-owner-ink-5 transition-colors duration-150 ease-out hover:text-owner-ink-2"
        >
          <ChevronRight aria-hidden size={18} />
        </Link>
      ) : (
        <ChevronRight aria-hidden size={18} className="flex-none text-owner-ink-5" />
      )}
    </>
  );

  return (
    <li className="border-b border-owner-line last:border-b-0">
      {wide ? (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Select ${church.shortName}`}
          aria-current={selected ? "true" : undefined}
          onClick={() => onSelect(church)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") onSelect(church);
          }}
          className={className}
        >
          {content}
        </div>
      ) : (
        <Link to={href} className={className}>
          {content}
        </Link>
      )}
    </li>
  );
};

const Section = ({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) => (
  <section className="mt-11 first:mt-0">
    <div className="border-b border-owner-line pb-2.5">
      <SectionHeader label={title} count={count} />
    </div>
    {children}
  </section>
);

const ChurchesPage = () => {
  /*
    From the server, not from the browser. This was the screen that made the
    console look real while every church on it lived in localStorage.
  */
  const { churches, isLoading, isError } = useOwnerChurches();
  const [query, setQuery] = useState("");
  const [remindChurch, setRemindChurch] = useState<Church | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const wide = useWideLayout();

  /*
    The grouping and the sums stay in `store.ts` — which church needs
    attention, how long it has waited, which step it is on. Those are pure
    functions over a church, and they are the same arithmetic whether the
    church came from the server or from a fixture. Only where the churches
    come from has changed.
  */
  const listState = useMemo(() => ({ churches }), [churches]);
  const attention = needsAttentionChurches(listState);
  const live = healthyLiveChurches(listState);

  const filteredAttention = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return attention.filter((church) => church.name.toLowerCase().includes(needle));
  }, [attention, query]);
  const filteredLive = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return live.filter((church) => church.name.toLowerCase().includes(needle));
  }, [live, query]);

  const remindType = remindChurch?.status === "onboarding" ? "step" : "card-expiry";

  const total = churches.length;
  const attentionCount = attention.length;

  /// The panel always has something in it: whatever the owner picked, or
  /// the first church that needs them — which is the one they came for.
  const listed = [...filteredAttention, ...filteredLive];
  const selected = listed.find((church) => church.id === selectedId) ?? listed[0];

  const searchField = (
    <label className="flex h-owner-control w-full items-center gap-2 rounded-owner-control border border-owner-line-2 px-3.5 text-owner-ink-3 sm:w-60">
      <Search aria-hidden size={17} />
      <input
        aria-label="Search churches"
        placeholder="Search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="min-w-0 flex-1 bg-transparent text-body text-owner-ink outline-none placeholder:text-owner-placeholder"
      />
    </label>
  );

  if (isLoading) {
    return <p className="text-owner-ink-3 text-body">Loading churches…</p>;
  }

  if (isError) {
    return (
      <div>
        <h1 className="text-owner-ink owner-page-title">Churches</h1>
        <p className="mt-2 text-owner-ink-2 text-body">
          We could not load the churches just now. Check your connection and try again.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/*
        The search field sits beside Add church on desktop, in the same row
        as the title. There's no room for that on a phone, so it drops to
        its own full-width row below the subtitle instead.
      */}
      <div className="flex items-start justify-between gap-8 mb-8 sm:mb-12">
        <div className="min-w-0">
          <h1 className="text-owner-ink owner-page-title">Churches</h1>
          <p className="mt-2 text-owner-ink-3 text-body">
            {total} {total === 1 ? "church" : "churches"}
            {attentionCount > 0 ? (
              <>
                {" "}
                ·{" "}
                {/*
                  "1 needs attention", not "1 need". The seeded list always had
                  two or more, so the singular was unreachable until the
                  churches started coming from a database that can hold one.
                */}
                <span className="font-semibold text-owner-state-act-ink">
                  {attentionCount} {attentionCount === 1 ? "needs" : "need"} attention
                </span>
              </>
            ) : null}
          </p>
        </div>

        <div className="hidden flex-none items-center gap-2.5 sm:flex">
          {searchField}
          <Link to="/owner/churches/new" className="flex-none">
            <PrimaryButton>
              <Plus aria-hidden size={17} strokeWidth={2.2} />
              Add church
            </PrimaryButton>
          </Link>
        </div>

        <Link to="/owner/churches/new" className="flex-none sm:hidden">
          <PrimaryButton>
            <Plus aria-hidden size={17} strokeWidth={2.2} />
            Add
          </PrimaryButton>
        </Link>
      </div>

      <div className="mt-6 sm:hidden">{searchField}</div>

      {/*
        From 1600px the spare width becomes a 440px panel beside the list
        rather than longer rows — the canvas's grid, literally: a 1fr
        column, 440px, and 56px between them.
      */}
      <div className="min-[1600px]:grid min-[1600px]:grid-cols-[minmax(0,1fr)_440px] min-[1600px]:items-start min-[1600px]:gap-14">
        <div className="min-w-0">
          {filteredAttention.length > 0 ? (
            <Section title="Needs attention" count={filteredAttention.length}>
              <ul>
                {filteredAttention.map((church) => (
                  <AttentionRow
                    key={church.id}
                    church={church}
                    onRemind={setRemindChurch}
                    wide={wide}
                    selected={selected?.id === church.id}
                    onSelect={(picked) => setSelectedId(picked.id)}
                  />
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Live" count={filteredLive.length}>
            {filteredLive.length === 0 ? (
              <p className="py-5 text-owner-ink-3 text-body">
                {query.trim() ? "No church matches that search." : "No church is live and healthy yet."}
              </p>
            ) : (
              <ul>
                {filteredLive.map((church) => (
                  <LiveRow
                    key={church.id}
                    church={church}
                    wide={wide}
                    selected={selected?.id === church.id}
                    onSelect={(picked) => setSelectedId(picked.id)}
                  />
                ))}
              </ul>
            )}
          </Section>
        </div>

        {wide && selected ? (
          <SelectedChurchPanel
            church={selected}
            onEmailContact={
              selected.status !== "onboarding" ? () => setRemindChurch(selected) : undefined
            }
          />
        ) : null}
      </div>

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
              setRemindChurch(null);
              toast.error(NOTHING_SENT);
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
              setRemindChurch(null);
              toast.error(NOTHING_SENT);
            }}
          />
        )
      ) : null}
    </div>
  );
};

export default ChurchesPage;
