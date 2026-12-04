/*
  O4 — Church detail.

  What the owner needs about a live church, and the four things that can go
  wrong with one. Everything above "If something goes wrong" is read-only:
  the owner does not run a church, and the Secretary owns everything inside
  it. What the owner keeps is the handful of levers nobody inside the church
  can pull for themselves.

  Each of those four says what it costs before it is pressed. Changing the
  WhatsApp number pauses every message until the new one is approved;
  switching off AI help removes every suggestion; pausing the church locks
  everybody out. None of them is reversible by the person they affect, which
  is why the consequence sits on the row rather than behind the button.

  A church still onboarding does not belong here at all — it has no users, no
  activity and no delivery figures, and its screen is the tracker. Asking for
  one sends you there.
*/

import { Navigate, Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Lock, MessageSquare, Pencil, Send, Sparkles, UserCog } from "lucide-react";
import Chip from "@/owner/components/Chip";
import {
  churchHealthChip,
  findChurch,
  setAiHelp,
  setPaused,
  useOwnerState,
} from "@/owner/store";
import type { Church } from "@/owner/types";

const since = (iso: string | undefined): string =>
  iso
    ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(
        new Date(iso),
      )
    : "—";

const initials = (name: string): string =>
  name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

const Figure = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="min-w-0 flex-1">
    <p className="text-secondary text-ink-3">{label}</p>
    <p className="mt-0.5 text-stat tabular-nums text-ink">{value}</p>
    {note ? <p className="mt-0.5 text-secondary text-ink-3">{note}</p> : null}
  </div>
);

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) => (
  <section className="mt-9">
    <div className="flex flex-wrap items-baseline gap-2.5">
      <h2 className="text-detail-header text-ink">{title}</h2>
      {description ? <p className="text-secondary text-ink-3">{description}</p> : null}
    </div>
    <div className="mt-2 border-t border-line-2">{children}</div>
  </section>
);

const Row = ({
  icon: Icon,
  avatar,
  title,
  chip,
  detail,
  action,
}: {
  icon?: typeof Lock;
  avatar?: string;
  title: string;
  chip?: { tone: "act" | "waiting" | "done" | "problem"; label: string };
  detail: string;
  action?: { label: string; onClick: () => void; danger?: boolean };
}) => (
  <div className="flex min-h-[72px] items-center gap-3 border-b border-line-2 py-3 last:border-b-0">
    {avatar ? (
      <span className="flex size-10 flex-none items-center justify-center rounded-full bg-neutral-bg text-secondary font-semibold text-ink-2">
        {avatar}
      </span>
    ) : Icon ? (
      <Icon aria-hidden size={20} className="flex-none text-ink-3" />
    ) : null}

    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-row-title text-ink">{title}</span>
        {chip ? <Chip tone={chip.tone} label={chip.label} /> : null}
      </div>
      <p className="mt-0.5 text-secondary text-ink-3">{detail}</p>
    </div>

    {action ? (
      <button
        type="button"
        onClick={action.onClick}
        className={`min-h-touch flex-none rounded-lg border-control px-4 text-button ${
          action.danger ? "border-accent-red text-accent-red" : "border-line-3 text-ink-2"
        }`}
      >
        {action.label}
      </button>
    ) : null}
  </div>
);

const ChurchDetail = ({ church }: { church: Church }) => {
  const health = churchHealthChip(church);
  const waiting = church.userCount - church.activeUserCount;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-page-title text-ink">{church.name}</h1>
        <Chip
          tone={church.status === "paused" ? "waiting" : "done"}
          label={church.status === "paused" ? "Paused" : "Live"}
        />
      </div>
      <p className="mt-1 text-secondary text-ink-3">
        {church.cityState} · live since {since(church.liveSince)}
      </p>

      <div className="mt-7 flex flex-wrap gap-6 border-y border-line-2 py-5">
        <Figure
          label="Users"
          value={String(church.userCount)}
          note={`${church.activeUserCount} active${waiting > 0 ? `, ${waiting} waiting` : ""}`}
        />
        <Figure
          label="Last activity"
          value={church.lastActivity}
          note={church.lastActivityDetail}
        />
        <Figure
          label="WhatsApp sent"
          value={String(church.messagesSentThisMonth)}
          note="this month"
        />
      </div>

      <Section title="Church WhatsApp" description="Every message comes from this number">
        <Row
          icon={MessageSquare}
          title={`${church.whatsapp.number} · ${church.whatsapp.displayName}`}
          chip={health}
          detail={`${church.whatsapp.templatesApproved} of ${church.whatsapp.templatesTotal} messages approved`}
          action={{ label: "Send test", onClick: () => undefined }}
        />
      </Section>

      <Section title="Secretary" description="Can add and remove everyone else">
        <Row
          avatar={initials(church.secretary.fullName)}
          title={church.secretary.fullName}
          chip={{ tone: "done", label: "Active" }}
          detail={`${church.secretary.whatsappNumber} · ${
            church.secretary.signedInAt ? "signed in" : "not signed in yet"
          }`}
        />
      </Section>

      <Section title="If something goes wrong">
        <Row
          icon={UserCog}
          title="Change Secretary"
          detail="When she leaves the role. Sends a setup link to the new one."
          action={{ label: "Change", onClick: () => undefined }}
        />
        <Row
          icon={MessageSquare}
          title="Change WhatsApp number"
          detail="Messages pause until the new number is connected and approved."
          action={{ label: "Change", onClick: () => undefined }}
        />
        <Row
          icon={Sparkles}
          title={`AI help is ${church.aiHelp ? "on" : "off"}`}
          detail={
            church.aiHelp
              ? "The church agreed on its onboarding form. Turning it off removes every suggestion."
              : "The church did not agree to AI help. Nothing is suggested anywhere."
          }
          action={{
            label: church.aiHelp ? "Turn off" : "Turn on",
            onClick: () => setAiHelp(church.id, !church.aiHelp),
          }}
        />
        <Row
          icon={Lock}
          title={church.status === "paused" ? "This church is paused" : "Pause this church"}
          detail="Nobody can sign in. Records are kept."
          action={{
            label: church.status === "paused" ? "Resume" : "Pause",
            onClick: () => setPaused(church.id, church.status !== "paused"),
            danger: church.status !== "paused",
          }}
        />
      </Section>
    </div>
  );
};

const ChurchDetailPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const navigate = useNavigate();
  const state = useOwnerState();
  const church = findChurch(state, churchId);

  if (!church) {
    return (
      <div>
        <p className="text-body text-ink-2">We could not find that church.</p>
        <Link
          to="/owner"
          className="mt-4 inline-flex min-h-touch items-center text-body font-semibold text-accent-blue"
        >
          Back to churches
        </Link>
      </div>
    );
  }

  // A church that is still being set up has no users, no activity and no
  // delivery figures. Its screen is the tracker, so that is where it goes.
  if (church.status === "onboarding") {
    return <Navigate to={`/owner/churches/${church.id}/connect`} replace />;
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("/owner")}
          className="-ml-1 flex min-h-touch items-center gap-1 text-body font-semibold text-accent-blue"
        >
          <ChevronLeft aria-hidden size={18} />
          Churches
        </button>

        <button
          type="button"
          className="flex min-h-touch items-center gap-2 rounded-lg border-control border-line-3 px-4 text-button text-ink-2"
        >
          <Pencil aria-hidden size={16} />
          Edit details
        </button>
      </div>

      <div className="mt-1">
        <ChurchDetail church={church} />
      </div>

      {/* Reachable only from here, and only once the church is live. */}
      <Link
        to={`/owner/churches/${church.id}/login-sent`}
        className="mt-9 inline-flex min-h-touch items-center gap-2 text-body font-semibold text-accent-blue"
      >
        <Send aria-hidden size={18} />
        See the Secretary&rsquo;s login message
      </Link>
    </div>
  );
};

export default ChurchDetailPage;
