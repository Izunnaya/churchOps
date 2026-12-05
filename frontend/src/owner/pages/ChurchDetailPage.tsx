/*
  O4 — Church detail, and O4d, the same page once a rename is waiting for
  Meta.

  What the owner needs about a live church, and the handful of levers nobody
  inside the church can pull for themselves: changing who holds Secretary or
  Meta admin access, turning off AI help, changing the WhatsApp number, or
  pausing the church outright. Everything above "More actions" is read-only
  — the owner does not run a church, the Secretary does.

  A church still onboarding does not belong here at all; its screen is the
  tracker, and asking for one sends you there.
*/

import { useState } from "react";
import { Navigate, Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Lock, MessageSquare, Pencil, Send, Sparkles } from "lucide-react";
import Chip from "@/owner/components/Chip";
import ConfirmDialog from "@/owner/components/ConfirmDialog";
import Collapsible from "@/owner/components/Collapsible";
import SendTestDialog from "@/owner/components/SendTestDialog";
import ChangeContactDialog from "@/owner/components/ChangeContactDialog";
import ChangeSecretaryDialog from "@/owner/components/ChangeSecretaryDialog";
import EditDetailsDialog from "@/owner/components/EditDetailsDialog";
import Field from "@/owner/components/Field";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton, LinkButton, DangerButton } from "@/owner/components/Buttons";
import {
  approveNameChange,
  cancelNameChange,
  changeMetaAdminContact,
  changeSecretary,
  churchHealthTotals,
  editChurchDetails,
  findChurch,
  setAiHelp,
  setPaused,
  setWhatsAppNumber,
  useOwnerState,
} from "@/owner/store";

const since = (iso: string | undefined): string =>
  iso
    ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(
        new Date(iso),
      )
    : "—";

const sentAgo = (iso: string): string =>
  new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short" }).format(new Date(iso));

const initials = (name: string): string =>
  name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

const Figure = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="min-w-0 flex-1">
    <p className="text-owner-ink-3 text-secondary">{label}</p>
    <p className="mt-0.5 text-owner-ink text-owner-stat">{value}</p>
    {note ? <p className="mt-0.5 text-owner-ink-3 text-secondary">{note}</p> : null}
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
    <div className="flex flex-wrap items-baseline gap-2.5 border-b border-owner-line pb-3">
      <h2 className="text-owner-ink text-detail-header">{title}</h2>
      {description ? <p className="text-owner-ink-3 text-secondary">{description}</p> : null}
    </div>
    {children}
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
  title: React.ReactNode;
  chip?: { tone: "act" | "waiting" | "done" | "problem"; label: string };
  detail: React.ReactNode;
  action?: { label: string; onClick: () => void; danger?: boolean };
}) => (
  <div className="flex min-h-18 items-center gap-3.5 border-b border-owner-line py-4 last:border-b-0">
    {avatar ? (
      <span className="flex size-9 flex-none items-center justify-center rounded-full bg-owner-avatar-bg text-secondary font-semibold text-owner-avatar-ink">
        {avatar}
      </span>
    ) : Icon ? (
      <Icon aria-hidden size={19} className="flex-none text-owner-ink-3" />
    ) : null}

    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-owner-ink text-row-title">{title}</span>
        {chip ? <Chip tone={chip.tone} label={chip.label} /> : null}
      </div>
      <div className="mt-0.5 text-owner-ink-3 text-secondary">{detail}</div>
    </div>

    {action ? (
      action.danger ? (
        <DangerButton onClick={action.onClick}>{action.label}</DangerButton>
      ) : (
        <LinkButton onClick={action.onClick}>{action.label}</LinkButton>
      )
    ) : null}
  </div>
);

type DialogState =
  | "edit"
  | "sendTest"
  | "changeSecretary"
  | "changeContact"
  | "changeNumber"
  | "pause"
  | null;

const ChurchDetailPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const navigate = useNavigate();
  const state = useOwnerState();
  const church = findChurch(state, churchId);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [newNumber, setNewNumber] = useState("");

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

  // A church still being set up has no users, no activity and no delivery
  // figures. Its screen is the tracker, so that is where it goes.
  if (church.status === "onboarding") {
    return <Navigate to={`/owner/churches/${church.id}/connect`} replace />;
  }

  const totals = churchHealthTotals(church);
  const waiting = church.userCount - church.activeUserCount;
  const pending = church.whatsapp.pendingDisplayName;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate("/owner")}
          className="-ml-1 flex min-h-owner-touch items-center gap-1 text-owner-accent-blue text-body font-semibold"
        >
          <ChevronLeft aria-hidden size={18} />
          Churches
        </button>
        <SecondaryButton onClick={() => setDialog("edit")}>
          <Pencil aria-hidden size={16} />
          Edit details
        </SecondaryButton>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-owner-ink text-owner-page-title">{church.name}</h1>
        <Chip tone={church.status === "paused" ? "waiting" : "done"} label={church.status === "paused" ? "Paused" : "Live"} />
        {pending ? <Chip tone="waiting" label="Name change waiting for Meta" /> : null}
      </div>
      <p className="mt-1.5 text-owner-ink-3 text-body">
        {church.cityState} · live since {since(church.liveSince)}
      </p>

      <div className="mt-8 grid grid-cols-2 gap-6 border-y border-owner-line py-6 sm:grid-cols-4">
        <Figure label="Users" value={String(church.userCount)} note={`${church.activeUserCount} active${waiting > 0 ? `, ${waiting} waiting` : ""}`} />
        <Figure label="Last activity" value={church.lastActivity} note={church.lastActivityDetail} />
        <Figure label="Sent this month" value={String(totals.sent)} note="WhatsApp messages" />
        <Figure
          label="Delivered"
          value={totals.deliveredPercent === null ? "—" : `${totals.deliveredPercent}%`}
          note={`${totals.delivered} of ${totals.sent}`}
        />
      </div>

      <Section title="Church WhatsApp">
        <Row
          icon={MessageSquare}
          title={church.whatsapp.number}
          chip={{ tone: "done", label: "Connected" }}
          detail=""
        />
        <Row
          title="Shown as"
          detail={
            pending ? (
              <>
                {church.whatsapp.displayName} · changing to <strong>{pending.name}</strong>
                <span className="mt-0.5 block">
                  Sent {sentAgo(pending.sentAt)}. Messages use the old name until it&rsquo;s approved.
                </span>
                <LinkButton className="mt-1" onClick={() => cancelNameChange(church.id)}>
                  Cancel name change
                </LinkButton>
              </>
            ) : (
              `${church.whatsapp.displayName} · ${church.whatsapp.templatesApproved} of ${church.whatsapp.templatesTotal} messages approved`
            )
          }
          action={{ label: "Send test", onClick: () => setDialog("sendTest") }}
        />
        <Row
          title="Delivery"
          detail={totals.deliveredPercent === null ? "Nothing sent yet" : `${totals.deliveredPercent}% this month`}
          action={{
            label: "View delivery",
            onClick: () => navigate(`/owner/whatsapp?church=${church.id}`),
          }}
        />
      </Section>

      <Section title="People">
        <Row
          avatar={initials(church.secretary.fullName)}
          title={church.secretary.fullName}
          chip={{ tone: "done", label: "Active" }}
          detail={`${church.secretary.whatsappNumber} · ${church.secretary.signedInAt ? "signed in" : "not signed in yet"}`}
          action={{ label: "Change", onClick: () => setDialog("changeSecretary") }}
        />
        <Row
          avatar={initials(church.metaAdminContact.fullName)}
          title={church.metaAdminContact.fullName}
          detail={church.metaAdminContact.email}
          action={{ label: "Change", onClick: () => setDialog("changeContact") }}
        />
      </Section>

      <Section title="Settings">
        <Row
          icon={Sparkles}
          title={`AI help is ${church.aiHelp ? "on" : "off"}`}
          detail={
            church.aiHelp
              ? "Drafts and suggestions only. Agreed on the onboarding form."
              : "The church did not agree to AI help. Nothing is suggested anywhere."
          }
          action={{ label: church.aiHelp ? "Turn off" : "Turn on", onClick: () => setAiHelp(church.id, !church.aiHelp) }}
        />
      </Section>

      <Collapsible
        className="mt-6"
        summary={<span className="text-owner-ink-2 text-body font-semibold">More actions</span>}
      >
        <div className="pt-2">
          <Row
            icon={MessageSquare}
            title="Change WhatsApp number"
            detail="Messages pause until the new number is connected and approved."
            action={{ label: "Change number", onClick: () => setDialog("changeNumber"), danger: true }}
          />
          <Row
            icon={Lock}
            title={church.status === "paused" ? "This church is paused" : "Pause this church"}
            detail="Nobody can sign in. Records are kept."
            action={{
              label: church.status === "paused" ? "Resume" : "Pause church",
              onClick: () => setDialog("pause"),
              danger: church.status !== "paused",
            }}
          />
        </div>
      </Collapsible>

      <Link
        to={`/owner/churches/${church.id}/login-sent`}
        className="mt-9 inline-flex min-h-owner-touch items-center gap-2 text-owner-accent-blue text-body font-semibold"
      >
        <Send aria-hidden size={18} />
        See the Secretary&rsquo;s login message
      </Link>

      {/* Not in the design: moves an approval that really happens at Meta. */}
      {pending ? (
        <section className="mt-9 rounded-owner-card border border-dashed border-owner-line-2 p-4">
          <h2 className="text-caption uppercase text-owner-ink-4">Sample data only</h2>
          <button
            type="button"
            onClick={() => approveNameChange(church.id)}
            className="mt-2 min-h-owner-touch rounded-owner-control border border-owner-line-2 px-3 text-owner-ink-2 text-secondary"
          >
            Approve the rename
          </button>
        </section>
      ) : null}

      {dialog === "edit" ? (
        <EditDetailsDialog
          current={{
            name: church.name,
            shortName: church.shortName,
            cityState: church.cityState,
            logoName: church.logoName,
          }}
          onCancel={() => setDialog(null)}
          onSave={(details) => {
            editChurchDetails(church.id, details);
            setDialog(null);
          }}
        />
      ) : null}

      {dialog === "sendTest" ? (
        <SendTestDialog whatsappNumber={church.whatsapp.number} onClose={() => setDialog(null)} />
      ) : null}

      {dialog === "changeSecretary" ? (
        <ChangeSecretaryDialog
          churchName={church.name}
          currentSecretaryName={church.secretary.fullName}
          onCancel={() => setDialog(null)}
          onSend={(fullName, whatsappNumber) => {
            changeSecretary(church.id, fullName, whatsappNumber);
            setDialog(null);
            navigate(`/owner/churches/${church.id}/login-sent`);
          }}
        />
      ) : null}

      {dialog === "changeContact" ? (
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

      {dialog === "changeNumber" ? (
        <Dialog
          titleId="change-number-title"
          title="Change the WhatsApp number"
          footer={
            <>
              <SecondaryButton onClick={() => setDialog(null)}>Cancel</SecondaryButton>
              <PrimaryButton
                onClick={() => {
                  setWhatsAppNumber(church.id, newNumber);
                  setDialog(null);
                  setNewNumber("");
                }}
                disabled={!newNumber.trim()}
              >
                Change number
              </PrimaryButton>
            </>
          }
        >
          <p className="text-owner-ink-3 text-secondary">
            Messages pause until the new number is connected and approved.
          </p>
          <Field
            className="mt-4"
            label="New WhatsApp Business number"
            prefix="NG +234"
            value={newNumber}
            onChange={(event) => setNewNumber(event.target.value)}
            inputMode="tel"
          />
        </Dialog>
      ) : null}

      {dialog === "pause" ? (
        <ConfirmDialog
          title={church.status === "paused" ? `Resume ${church.shortName}?` : `Pause ${church.shortName}?`}
          description={
            church.status === "paused"
              ? "Everyone can sign in again."
              : "Nobody can sign in. Records are kept."
          }
          confirmLabel={church.status === "paused" ? "Resume" : "Pause church"}
          danger={church.status !== "paused"}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            setPaused(church.id, church.status !== "paused");
            setDialog(null);
          }}
        />
      ) : null}
    </div>
  );
};

export default ChurchDetailPage;
