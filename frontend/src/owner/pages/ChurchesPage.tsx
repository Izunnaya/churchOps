/*
  O1 — Churches.

  The owner's whole job, on one screen: which churches are still being set
  up, which are running into a problem, and which are simply fine.

  "Needs attention" is deliberately not "Onboarding": it is for anything that
  will go quiet unless the owner acts. Today that is one kind of thing — a
  church whose Secretary has not signed in — because the other, a Meta card
  about to expire on the church's own account, went with DEC-28. A live church
  only earns the green "Live" chip once it has nothing currently wrong with it.
*/

import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Plus, Search } from "lucide-react";
import Chip from "@/owner/components/Chip";
import ChurchAvatar from "@/owner/components/ChurchAvatar";
import SectionHeader from "@/owner/components/SectionHeader";
import SelectedChurchPanel from "@/owner/components/SelectedChurchPanel";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import { LOGIN_NOT_CONNECTED } from "@/owner/copy";
import { attentionChip, healthyLiveChurches, needsAttentionChurches } from "@/owner/store";
import { useOwnerChurches } from "@/api/OwnerChurchesApi";
import { useWideLayout } from "@/owner/useWideLayout";
import type { Church } from "@/owner/types";

/*
  What a Needs-attention row says under the church's name.

  Desktop used to read "Onboarding step 3 of 5 · no payment card on Meta · last
  reminder Tue 1 Dec", with a per-step phrase for each of the five and a
  reminder history behind it. DEC-28 took the tracker away — four of its five
  steps were per-church-number steps — so there are no steps to number and no
  reminder to name; `toChurch` gives every church an empty `steps`, which made
  the whole branch unreachable before this deleted it.

  What is left is not a shorter version of that line, it is the only true thing
  left to say: the church was set up and its Secretary has not started. The
  canvas's own replacement reads "Live since Thu 3 Dec · Secretary hasn't
  signed in · login sent Thu 3 Dec", and the server records neither whether
  that login was sent nor whether she signed in. Writing that sentence without
  those two fields would be asserting both.
*/
const ATTENTION_SUBTITLE = "Set up · the Secretary has not signed in yet";

/*
  The whole row opens the church — not just the chevron at its end. A row is
  a `<div>` with its own click and Enter/Space handling rather than a real
  `<a>`, because the action button inside it (Send login) needs to sit in the
  same row on a wide screen without nesting one clickable element inside
  another.

  On a phone there's no room for the action beside the row, so it drops to
  its own line below, indented under the avatar.
*/
/// The 3px left rail every Needs-attention row carries — grey for a church
/// waiting on itself, amber for one the owner must act on.
const railClassName = (tone: ReturnType<typeof attentionChip>["tone"]): string =>
  tone === "act" ? "before:bg-owner-mark-amber" : "before:bg-owner-ink-4";

const AttentionRow = ({
  church,
  wide,
  selected,
  onSelect,
}: {
  church: Church;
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
            {ATTENTION_SUBTITLE}
          </p>
          {/* The one line that explains the disabled button beside it. */}
          <p className="mt-0.5 text-owner-ink-4 text-secondary">{LOGIN_NOT_CONNECTED}</p>
          <div className="mt-2.5 sm:hidden">
            <Chip tone={chip.tone} label={chip.label} />
          </div>
        </div>

        <div className="hidden flex-none items-center gap-3 sm:flex">
          <Chip tone={chip.tone} label={chip.label} />
          {/*
            Disabled, with the line above it as its explanation. It used to
            open an email preview and then write a "reminder sent" row into
            localStorage, which read on screen as an email that had gone out.
            What a church waiting on its Secretary needs is her login, a login
            goes on WhatsApp, and nothing here is connected to WhatsApp — so
            nothing is sent and no record of a sending is written.
          */}
          <SecondaryButton disabled>Send login</SecondaryButton>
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
        <SecondaryButton disabled>Send login</SecondaryButton>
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
          The church's own WhatsApp number used to follow the user count here,
          guarded by a check that kept the row from reading "5 users ·" with
          nothing after it. DEC-28 removed the number itself, so the guard has
          nothing left to guard and the line is the count.
        */}
        <p className="mt-0.5 hidden text-owner-ink-3 text-secondary sm:block">
          {church.userCount} {church.userCount === 1 ? "user" : "users"}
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

        {wide && selected ? <SelectedChurchPanel church={selected} /> : null}
      </div>

    </div>
  );
};

export default ChurchesPage;
