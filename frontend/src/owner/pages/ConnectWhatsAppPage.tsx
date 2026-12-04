/*
  O3 — Connect church WhatsApp.

  The spine of onboarding: five steps, and the one the church is actually
  stuck on. Four of the five happen outside this product — Meta approves a
  display name, Meta approves the message templates, somebody at the church
  puts a card on its Meta account — so this screen cannot do them. What it can
  do is say which one is waiting, how long it has been waiting, and who to
  chase.

  That is why the primary action is a reminder and not a retry. There is
  nothing to retry. The person who can unblock it is named on the screen, and
  the note explains why the reminder goes by email: the church's WhatsApp is
  precisely the thing that does not work yet.

  Sending the Secretary's login is the last step and it is gated, not just
  hidden. `sendSecretaryLogin` refuses when an earlier step is unfinished, so
  the rule the handoff states — "Nobody gets a login until its number is
  connected and its messages are approved" — holds even if this screen is
  wrong about what to show.
*/

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Copy, Send } from "lucide-react";
import Chip from "@/owner/components/Chip";
import StepList from "@/owner/components/StepList";
import {
  canSendSecretaryLogin,
  churchChip,
  daysBlocked,
  findChurch,
  sendSecretaryLogin,
  setStepState,
  stepProgress,
  useOwnerState,
} from "@/owner/store";
import type { Church } from "@/owner/types";

const started = (church: Church): string =>
  new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short" }).format(
    new Date(church.startedAt),
  );

/*
  Why the blocked step is blocked, in the words of whoever has to fix it. Each
  of the five fails for a different reason and needs a different person, so a
  single "something went wrong" would send the owner to the wrong place.
*/
const WHY_WAITING: Record<string, string> = {
  "number-connected":
    "The number has not been connected yet. Only the person named below can do it, using Meta's connect button.",
  "messages-approved":
    "Meta is still checking the display name and the message wording. Nothing can be sent until it passes.",
  "payment-card":
    "The church's Meta account has no payment card. Only someone with admin access there can add it.",
  "test-message":
    "The test message has not arrived. Until it does there is no proof the church's number can deliver.",
  "secretary-login": "Everything else is done. The login can go out.",
};

const ConnectWhatsAppPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const navigate = useNavigate();
  const state = useOwnerState();
  const church = findChurch(state, churchId);
  const [copied, setCopied] = useState(false);
  const [reminderSent, setReminderSent] = useState(false);

  if (!church) {
    return (
      <div>
        <p className="text-body text-ink-2">We could not find that church.</p>
        <Link to="/owner" className="mt-4 inline-flex min-h-touch items-center text-body font-semibold text-accent-blue">
          Back to churches
        </Link>
      </div>
    );
  }

  const progress = stepProgress(church);
  const chip = churchChip(church);
  const stuckDays = daysBlocked(church);
  const blocked = progress.blockedStep;
  const canSend = canSendSecretaryLogin(church);

  const handleSendLogin = () => {
    if (sendSecretaryLogin(church.id)) navigate(`/owner/churches/${church.id}/login-sent`);
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate("/owner")}
        className="-ml-1 flex min-h-touch items-center gap-1 text-body font-semibold text-accent-blue"
      >
        <ChevronLeft aria-hidden size={18} />
        Churches
      </button>

      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-page-title text-ink">{church.name}</h1>
        <Chip tone={chip.tone} label={chip.label} />
      </div>
      <p className="mt-1 text-secondary text-ink-3">
        WhatsApp {church.whatsapp.number} · started {started(church)}
      </p>

      <div className="mt-8 gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div>
          <StepList steps={church.steps} tense="report" />

          <div className="mt-8 flex flex-col gap-2 sm:flex-row">
            {canSend ? (
              <button
                type="button"
                onClick={handleSendLogin}
                className="flex min-h-control items-center justify-center gap-2 rounded-lg bg-accent-blue px-5 text-button text-surface sm:flex-none"
              >
                <Send aria-hidden size={18} />
                Send {church.secretary.fullName.split(" ")[0]}&rsquo;s login
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setReminderSent(true)}
                className="flex min-h-control items-center justify-center gap-2 rounded-lg bg-accent-blue px-5 text-button text-surface sm:flex-none"
              >
                <Send aria-hidden size={18} />
                {reminderSent
                  ? "Reminder sent"
                  : `Send reminder to ${church.whatsapp.connectedBy.name}`}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCopied(true)}
              className="flex min-h-control items-center justify-center gap-2 rounded-lg border-control border-line-3 px-5 text-button text-ink-2 sm:flex-none"
            >
              <Copy aria-hidden size={18} />
              {copied ? "Copied" : "Copy setup instructions"}
            </button>
          </div>

          {/*
            Not in the design. The four middle steps happen at Meta or at the
            church, so without this the seeded church stays stuck for ever and
            the rest of the journey — the login, the live church — cannot be
            reached at all. Kept visually apart from the screen so it is never
            mistaken for part of it, and it goes with the real API.
          */}
          <section className="mt-10 rounded-xl border border-dashed border-line-3 p-4">
            <h2 className="text-caption uppercase text-ink-4">Sample data only</h2>
            <p className="mt-1.5 text-secondary text-ink-3">
              These steps really happen at Meta or at the church. Move them here to walk
              through the rest of the journey.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {church.steps
                .filter((step) => step.id !== "secretary-login")
                .map((step) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() =>
                      setStepState(church.id, step.id, step.state === "done" ? "block" : "done")
                    }
                    className="min-h-touch rounded-lg border-control border-line-3 px-3 text-secondary text-ink-2"
                  >
                    {step.state === "done" ? "Undo" : "Mark done"}: {step.title}
                  </button>
                ))}
            </div>
          </section>
        </div>

        <aside className="mt-10 lg:mt-0">
          <div className="rounded-xl bg-sunken p-5">
            <h2 className="text-caption uppercase text-ink-4">
              {blocked ? "Why it's waiting" : "Where it stands"}
            </h2>
            <p className="mt-2 text-secondary text-ink-2">
              {blocked
                ? WHY_WAITING[blocked.id]
                : canSend
                  ? WHY_WAITING["secretary-login"]
                  : `Step ${progress.currentNumber} of ${progress.total} is under way.`}
            </p>
            {stuckDays !== null ? (
              <p className="mt-2 text-secondary text-ink-3">
                Waiting {stuckDays} {stuckDays === 1 ? "day" : "days"}.
              </p>
            ) : null}
          </div>

          <div className="mt-5 rounded-xl bg-sunken p-5">
            <h2 className="text-caption uppercase text-ink-4">Contact</h2>
            <dl className="mt-2">
              {[
                ["Connecting", church.whatsapp.connectedBy.name],
                ["Email", church.whatsapp.connectedBy.email],
                ["Phone", church.whatsapp.connectedBy.phone],
              ].map(([term, value]) => (
                <div key={term} className="flex justify-between gap-3 py-1.5">
                  <dt className="flex-none text-secondary text-ink-3">{term}</dt>
                  <dd className="min-w-0 text-right text-secondary text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <p className="mt-5 rounded-xl bg-neutral-bg p-4 text-secondary text-ink-2">
            The reminder goes by email, since the church&rsquo;s WhatsApp can&rsquo;t send yet.
          </p>
        </aside>
      </div>
    </div>
  );
};

export default ConnectWhatsAppPage;
