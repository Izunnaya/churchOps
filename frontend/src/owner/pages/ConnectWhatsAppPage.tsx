/*
  O3 — Connect church WhatsApp. PARKED, AND DUE TO BE DELETED (DEC-26).

  Every church now sends from the one Church Operations number, so nothing on
  this screen describes how the product works. Its frames moved to
  `design/screens/owner/parked/` for the same reason. Do not build on it, and
  do not fix it to match the 17 December design.

  It is still routed only because five live call sites point at
  `churches/:churchId/connect` and `ChurchDetailPage` bounces every
  `onboarding` church here — deleting it now would leave a church with no
  screen between being created and going live. It goes in the commit that
  gives onboarding churches their replacement, which is Phases 8 to 12 of
  `docs/OWNER-SCREENS-IMPLEMENTATION-PLAN.md`.


  The spine of onboarding: five steps, and the one the church is actually
  stuck on. Four of the five happen outside this product — Meta approves a
  display name, Meta approves the message templates, somebody at the church
  puts a card on its Meta account — so this screen cannot do them. What it
  can do is say which one is waiting, how long, and who to chase, and keep
  the ones already finished out of the way behind one collapsed row.

  Sending the Secretary's login is the last step and it is gated, not just
  hidden. `sendSecretaryLogin` refuses when an earlier step is unfinished, so
  the rule the handoff states — "Nobody gets a login until its number is
  connected and its messages are approved" — holds even if this screen is
  wrong about what to show.
*/

import { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import BackLink from "@/owner/components/BackLink";
import { Link, useNavigate, useParams } from "react-router-dom";
import Chip from "@/owner/components/Chip";
import Collapsible from "@/owner/components/Collapsible";
import ProgressBar from "@/owner/components/ProgressBar";
import SectionHeader from "@/owner/components/SectionHeader";
import EmailPreviewDialog from "@/owner/components/EmailPreviewDialog";
import InstructionsDialog from "@/owner/components/InstructionsDialog";
import ChangeContactDialog from "@/owner/components/ChangeContactDialog";
import { PrimaryButton, LinkButton } from "@/owner/components/Buttons";
import {
  canSendSecretaryLogin,
  changeMetaAdminContact,
  churchChip,
  findChurch,
  firstName,
  formatDate,
  formatDateTime,
  ordinal,
  reminderEmailContent,
  sendReminder,
  sendSecretaryLogin,
  setStepState,
  stepProgress,
  useOwnerState,
} from "@/owner/store";
import type { Church, OnboardingStepId } from "@/owner/types";

const NEXT_INSTRUCTIONS: Record<OnboardingStepId, { next: string; steps: string[]; closing: string }> = {
  "number-connected": {
    next: "connect the church's WhatsApp number",
    steps: [
      "Open business.facebook.com and choose the church's business account.",
      "Go to WhatsApp Manager and connect the number using the connect button.",
    ],
    closing: "That's all. Meta will then check the name and the message wording.",
  },
  "messages-approved": {
    next: "wait for Meta's approval",
    steps: ["Nothing to do yet — Meta is checking the display name and the message wording."],
    closing: "We'll move to the next step once it's approved.",
  },
  "payment-card": {
    next: "add a payment card on Meta",
    steps: [
      "Open business.facebook.com and choose the church's business account.",
      "Go to Billing and payments.",
      "Add a debit or credit card.",
    ],
    closing: "That's all. We'll send a test message once the card is in.",
  },
  "test-message": {
    next: "wait for the test message",
    steps: ["Nothing to do yet — we'll send a test message from the church's own number."],
    closing: "Once it arrives, the Secretary's login goes out.",
  },
  "secretary-login": {
    next: "nothing — everything is ready",
    steps: [],
    closing: "The Secretary's login can be sent now.",
  },
};

const setupInstructionsText = (church: Church): string => {
  const { blockedStep, currentNumber, total } = stepProgress(church);
  const current = blockedStep ?? church.steps[currentNumber - 1];
  const done = church.steps.filter((step) => step.state === "done");
  const instr = current ? NEXT_INSTRUCTIONS[current.id] : undefined;

  const lines = [
    `${church.name}: WhatsApp setup`,
    "",
    `Where you are: step ${currentNumber} of ${total}.`,
  ];
  if (done.length > 0) lines.push(`Done: ${done.map((s) => s.title.toLowerCase()).join(", ")}.`);
  if (instr) {
    lines.push("", `Next: ${instr.next}.`);
    instr.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
    lines.push("", instr.closing);
  }
  return lines.join("\n");
};

type DialogState = "reminder" | "instructions" | "contact" | null;

const ConnectWhatsAppPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const navigate = useNavigate();
  const state = useOwnerState();
  const church = findChurch(state, churchId);
  const [dialog, setDialog] = useState<DialogState>(null);

  if (!church) {
    return (
      <div>
        <p className="text-owner-ink-2 text-body">We could not find that church.</p>
        <Link to="/owner" className="mt-4 inline-flex min-h-owner-touch items-center text-owner-accent-blue text-body font-semibold">
          Back to churches
        </Link>
      </div>
    );
  }

  const progress = stepProgress(church);
  const chip = churchChip(church);
  const canSend = canSendSecretaryLogin(church);
  const finished = church.steps.filter((step) => step.state === "done");
  const current = church.steps.find((step) => step.state === "block" || step.state === "now");
  const upcoming = church.steps.filter(
    (step) => step.state !== "done" && step.id !== current?.id,
  );
  const contactFirstName = firstName(church.metaAdminContact.fullName);

  const handleSendLogin = () => {
    if (sendSecretaryLogin(church.id)) navigate(`/owner/churches/${church.id}/login-sent`);
  };

  return (
    <div className="min-[1600px]:max-w-220">
      <BackLink to="/owner">Churches</BackLink>

      <div className="flex flex-wrap items-start justify-between gap-8 mb-8 sm:mb-12 sm:flex-nowrap">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-owner-ink owner-page-title">{church.name}</h1>
            <Chip tone={chip.tone} label={chip.label} />
          </div>
          <p className="mt-1.5 text-owner-ink-3 text-body">
            {church.whatsapp.number} · started {formatDate(church.startedAt)}
          </p>
          <ProgressBar steps={church.steps} className="mt-3.5 w-60" />
        </div>

        <div className="flex flex-none items-center gap-3">
          <LinkButton onClick={() => setDialog("instructions")}>View instructions</LinkButton>
          {canSend ? (
            <PrimaryButton onClick={handleSendLogin}>
              <Send aria-hidden size={17} />
              Send {church.secretary.fullName.split(" ")[0]}&rsquo;s login
            </PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => setDialog("reminder")}>
              <Send aria-hidden size={17} />
              Send reminder
            </PrimaryButton>
          )}
        </div>
      </div>

      <div className="gap-16 lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
        <div>
          <div className="border-b border-owner-line pb-3">
            <SectionHeader label="Setup" />
          </div>

          {finished.length > 0 ? (
            <Collapsible
              className="border-b border-owner-line"
              summary={
                <>
                  <span className="flex size-7 flex-none items-center justify-center rounded-full bg-owner-state-done-bg text-owner-state-done-ink">
                    <CheckCircle2 aria-hidden size={15} />
                  </span>
                  <span className="flex-1 text-owner-ink text-body font-semibold">
                    {finished.length} steps done
                  </span>
                </>
              }
            >
              <div className="flex flex-col gap-3 pb-4.5 pl-11">
                {finished.map((step) => (
                  <div key={step.id}>
                    <div className="text-owner-ink text-body font-semibold">{step.title}</div>
                    <p className="text-owner-ink-3 text-secondary">{step.detail}</p>
                  </div>
                ))}
              </div>
            </Collapsible>
          ) : null}

          {current ? (
            <div className="my-3 flex gap-4 rounded-owner-card bg-owner-sidebar p-5">
              <span className="flex size-7 flex-none items-center justify-center rounded-full bg-owner-state-act-bg text-owner-state-act-ink text-secondary font-semibold">
                {progress.currentNumber}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-owner-ink text-body font-semibold">{current.title}</div>
                <p className="mt-1 text-owner-ink-3 text-secondary">{current.detail}</p>

                {church.reminders.length > 0 ? (
                  <Collapsible
                    className="mt-3"
                    summary={
                      <span className="text-owner-ink-3 text-secondary">
                        Last reminder {formatDateTime(church.reminders[church.reminders.length - 1]!.sentAt)} ·{" "}
                        {church.reminders.length} sent
                      </span>
                    }
                  >
                    <div className="flex flex-col gap-1 pt-1">
                      {church.reminders.map((reminder) => (
                        <p key={reminder.id} className="text-owner-ink-3 text-secondary">
                          {formatDateTime(reminder.sentAt)} by {reminder.channel}
                        </p>
                      ))}
                    </div>
                  </Collapsible>
                ) : null}
              </div>
            </div>
          ) : null}

          {upcoming.map((step) => (
            <div key={step.id} className="flex gap-4 py-4.5">
              <span className="flex size-7 flex-none items-center justify-center rounded-full bg-owner-avatar-bg text-owner-ink-3 text-secondary font-semibold">
                {church.steps.findIndex((s) => s.id === step.id) + 1}
              </span>
              <div>
                <div className="text-owner-ink-3 text-body font-semibold">{step.title}</div>
                <p className="mt-0.5 text-owner-ink-3 text-secondary">{step.detail}</p>
              </div>
            </div>
          ))}

          {/*
            Not in the design. The four middle steps happen at Meta or at
            the church, so without this the seeded church stays stuck for
            ever and the rest of the journey — the login, the live church —
            cannot be reached at all. Kept visually apart from the screen so
            it is never mistaken for part of it, and it goes with the real
            API.
          */}
          <section className="mt-9 rounded-owner-card border border-dashed border-owner-line-2 p-4">
            <h2 className="text-caption uppercase text-owner-ink-4">Sample data only</h2>
            <p className="mt-1.5 text-owner-ink-3 text-secondary">
              These steps really happen at Meta or at the church. Move them here to walk through the
              rest of the journey.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {church.steps
                .filter((step) => step.id !== "secretary-login")
                .map((step) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setStepState(church.id, step.id, step.state === "done" ? "block" : "done")}
                    className="min-h-owner-touch rounded-owner-control border border-owner-line-2 px-3 text-owner-ink-2 text-secondary"
                  >
                    {step.state === "done" ? "Undo" : "Mark done"}: {step.title}
                  </button>
                ))}
            </div>
          </section>
        </div>

        <aside className="mt-9 lg:mt-0">
          <div className="mb-4 border-b border-owner-line pb-3">
            <SectionHeader label="Meta admin contact" />
          </div>
          <div className="text-owner-ink text-body font-semibold">{church.metaAdminContact.fullName}</div>
          <p className="mt-1 text-owner-ink-3 text-secondary">{church.metaAdminContact.email}</p>
          <p className="text-owner-ink-3 text-secondary">{church.metaAdminContact.phone}</p>
          <p className="mt-4 text-owner-ink-3 text-secondary">
            Reminders go by email until the church&rsquo;s WhatsApp can send.
          </p>
          <LinkButton className="mt-2" onClick={() => setDialog("contact")}>
            Change contact
          </LinkButton>
        </aside>
      </div>

      {dialog === "reminder" ? (
        <EmailPreviewDialog
          title={`Send a reminder to ${contactFirstName}?`}
          to={`${church.metaAdminContact.fullName} · ${church.metaAdminContact.email}`}
          {...reminderEmailContent(church)}
          note={
            church.reminders.length > 0
              ? `This will be the ${ordinal(church.reminders.length + 1)} reminder. The last one went ${formatDate(
                  church.reminders[church.reminders.length - 1]!.sentAt,
                )}.`
              : "This will be the first reminder."
          }
          confirmLabel="Send reminder"
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            sendReminder(church.id, "step");
            setDialog(null);
          }}
        />
      ) : null}

      {dialog === "instructions" ? (
        <InstructionsDialog
          contactFirstName={contactFirstName}
          text={setupInstructionsText(church)}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {dialog === "contact" ? (
        <ChangeContactDialog
          churchName={church.name}
          current={church.metaAdminContact}
          onCancel={() => setDialog(null)}
          onSave={(contact) => {
            changeMetaAdminContact(church.id, contact);
            setDialog(null);
          }}
        />
      ) : null}
    </div>
  );
};

export default ConnectWhatsAppPage;
