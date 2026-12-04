/*
  O1 — Churches.

  The owner's whole job, on one screen: which churches are still being set up,
  which are running, and which one has gone quiet.

  Onboarding sits above Live and is sorted oldest first. The kit gives the
  reason in the section's own subtitle — "Oldest first, so nobody goes quiet"
  — and it is the opposite of what a list usually does. Newest-first would put
  the church that has been stuck for four days at the bottom, which is exactly
  where a forgotten church already is.
*/

import { Link } from "react-router-dom";
import { ChevronRight, Plus } from "lucide-react";
import Chip from "@/owner/components/Chip";
import {
  churchChip,
  churchesSummary,
  liveChurches,
  onboardingChurches,
  stepProgress,
  useOwnerState,
} from "@/owner/store";
import type { Church } from "@/owner/types";

/// Two letters from a church's name, for the row's avatar.
const initials = (name: string): string =>
  name
    .replace(/^(The|St\.?)\s+/i, "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

/*
  What a row says under the name.

  Never a repeat of its chip. The chip carries where a church has got to —
  "Step 1 of 5", "Stuck 4 days" — so this carries which step that is, which is
  the thing the chip cannot fit. Saying "Step 1 of 5" in both is how a row
  ends up twice as tall and no more use.
*/
const subtitle = (church: Church): string => {
  if (church.status === "onboarding") {
    const { blockedStep, currentNumber } = stepProgress(church);
    const step = blockedStep ?? church.steps[currentNumber - 1];
    return step ? step.title : "Not started";
  }

  /*
    A live church with nobody in it is not an empty church — it is one whose
    Secretary has not opened her login yet, which is a different thing and the
    one the owner can do something about. "0 users" reads as broken.
  */
  if (church.userCount === 0) {
    return `Secretary not signed in yet · WhatsApp ${church.whatsapp.number}`;
  }

  const users = `${church.userCount} ${church.userCount === 1 ? "user" : "users"}`;
  return `${users} · WhatsApp ${church.whatsapp.number}`;
};

const ChurchRow = ({ church }: { church: Church }) => {
  const chip = churchChip(church);

  return (
    <li className="border-b border-line-2 last:border-b-0">
      <Link
        to={`/owner/churches/${church.id}`}
        className="flex min-h-[72px] items-center gap-3 py-3"
      >
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-neutral-bg text-secondary font-semibold text-ink-2">
          {initials(church.name)}
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            {/*
              The name wraps rather than truncates. One of the seeded churches
              is 54 characters, and a church's own name is the one thing on
              this row it would be rude to cut off.
            */}
            <span className="text-row-title text-ink">{church.name}</span>
            <Chip tone={chip.tone} label={chip.label} />
          </span>
          <span className="mt-0.5 block text-secondary text-ink-3">{subtitle(church)}</span>
        </span>

        <ChevronRight aria-hidden size={18} className="flex-none text-ink-5" />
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
  <section className="mt-8 first:mt-0">
    <div className="flex flex-wrap items-baseline gap-2.5">
      <h2 className="text-detail-header text-ink">{title}</h2>
      {description ? <p className="text-secondary text-ink-3">{description}</p> : null}
    </div>
    <div className="mt-2 border-t border-line-2">{children}</div>
  </section>
);

const ChurchesPage = () => {
  const state = useOwnerState();
  const onboarding = onboardingChurches(state);
  const live = liveChurches(state);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-page-title text-ink">Churches</h1>
          <p className="mt-1 text-secondary text-ink-3">{churchesSummary(state)}</p>
        </div>

        <Link
          to="/owner/churches/new"
          className="flex min-h-control flex-none items-center gap-2 rounded-lg bg-accent-blue px-4 text-button text-surface"
        >
          <Plus aria-hidden size={18} />
          Add church
        </Link>
      </div>

      {onboarding.length > 0 ? (
        <Section title="Onboarding" description="Oldest first, so nobody goes quiet">
          <ul>
            {onboarding.map((church) => (
              <ChurchRow key={church.id} church={church} />
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Live">
        {live.length === 0 ? (
          <p className="py-4 text-body text-ink-3">
            No church is live yet. A church goes live once its own WhatsApp number is
            connected and its messages are approved.
          </p>
        ) : (
          <ul>
            {live.map((church) => (
              <ChurchRow key={church.id} church={church} />
            ))}
          </ul>
        )}
      </Section>

      {/*
        The rule, and the two things that have to be true before any of this
        works. The kit puts both in a side panel; on a phone they belong at the
        bottom, after the thing they are about.
      */}
      <aside className="mt-10 rounded-xl bg-sunken p-5">
        <h2 className="text-caption uppercase text-ink-4">Onboarding rule</h2>
        <p className="mt-2 text-secondary text-ink-2">
          A church goes live only on its own WhatsApp. Nobody gets a login until its number
          is connected and its messages are approved.
        </p>

        <h2 className="mt-5 text-caption uppercase text-ink-4">Before your first church</h2>
        <ul className="mt-2">
          <li className="flex gap-2.5 py-1.5">
            <Chip tone="done" label="Done" />
            <span className="min-w-0">
              <span className="block text-secondary text-ink">You are a Meta Tech Provider</span>
              <span className="block text-secondary text-ink-3">
                Needed once, for the connect button
              </span>
            </span>
          </li>
          <li className="flex gap-2.5 py-1.5">
            <Chip tone="done" label="Done" />
            <span className="min-w-0">
              <span className="block text-secondary text-ink">Message templates written</span>
              <span className="block text-secondary text-ink-3">
                Copied to each church automatically
              </span>
            </span>
          </li>
        </ul>
      </aside>
    </div>
  );
};

export default ChurchesPage;
