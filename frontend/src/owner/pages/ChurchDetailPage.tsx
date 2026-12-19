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
import { Pencil } from "lucide-react";
import BackLink from "@/owner/components/BackLink";
import ChurchPanel from "@/owner/components/ChurchPanel";
import { useWideLayout } from "@/owner/useWideLayout";
import Chip from "@/owner/components/Chip";
import ConfirmDialog from "@/owner/components/ConfirmDialog";
import Collapsible from "@/owner/components/Collapsible";
import DetailRow from "@/owner/components/DetailRow";
import SectionHeader from "@/owner/components/SectionHeader";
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

/// The stat grid's own figure, coloured only where the design does —
/// Delivered is the one value drawn in --ok; every other figure stays ink.
const Figure = ({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "done";
}) => (
  <div className="min-w-0 flex-1">
    <p className="owner-section-label">{label}</p>
    <p className={`mt-0.5 owner-stat ${tone === "done" ? "text-owner-state-done-ink" : "text-owner-ink"}`}>
      {value}
    </p>
    {note ? <p className="mt-0.5 text-owner-ink-3 text-secondary">{note}</p> : null}
  </div>
);

const Section = ({
  title,
  children,
  tight,
}: {
  title: string;
  children: React.ReactNode;
  /// Settings sits closer to More actions than the sections above it (40px
  /// in the design, against 56px everywhere else).
  tight?: boolean;
}) => (
  <section className={tight ? "mt-10" : "mt-14"}>
    <div className="border-b border-owner-line pb-3">
      <SectionHeader label={title} />
    </div>
    {children}
  </section>
);

/// The AI-help toggle on O4 — a real switch, not a text button, matching
/// the 44×26px pill the design draws with a 20px knob.
const Switch = ({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onToggle}
    className={`relative h-6.5 w-11 flex-none rounded-full transition-colors duration-150 ${
      on ? "bg-owner-accent-blue" : "bg-owner-line-2"
    }`}
  >
    <span
      className={`absolute top-0.75 size-5 rounded-full bg-owner-page transition-all duration-150 ${
        on ? "right-0.75" : "left-0.75"
      }`}
    />
  </button>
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
  /// Above the not-found return below, because a hook cannot sit after one.
  const wide = useWideLayout();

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
      <BackLink to="/owner">Churches</BackLink>

      {/*
        The title is the church's short name — the city is already the
        first thing the line underneath says, and the design doesn't
        repeat it.
      */}
      <div className="flex flex-wrap items-start justify-between gap-8 mb-8 sm:mb-12 sm:flex-nowrap">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-owner-ink owner-page-title">{church.shortName}</h1>
            <Chip
              tone={church.status === "paused" ? "waiting" : "done"}
              label={church.status === "paused" ? "Paused" : "Live"}
            />
            {pending ? <Chip tone="waiting" label="Name change waiting for Meta" /> : null}
          </div>
          <p className="mt-1.5 text-owner-ink-3 text-body">
            {church.cityState} · live since {since(church.liveSince)}
          </p>
        </div>

        <SecondaryButton onClick={() => setDialog("edit")}>
          <Pencil aria-hidden size={16} />
          Edit details
        </SecondaryButton>
      </div>

      {/*
        From 1600px People moves out of the column and into a 400px panel —
        the W-O4 artboard's grid, which opens here, with the figures inside
        the left column.
      */}
      <div className="min-[1600px]:grid min-[1600px]:grid-cols-[minmax(0,1fr)_400px] min-[1600px]:items-start min-[1600px]:gap-14">
      <div className="min-w-0">

      <div className="mt-8 grid grid-cols-2 gap-8 sm:mt-0 sm:grid-cols-4 sm:mb-14">
        <Figure label="Users" value={String(church.userCount)} note={`${church.activeUserCount} active${waiting > 0 ? `, ${waiting} waiting` : ""}`} />
        <Figure
          label="Templates"
          value={`${church.whatsapp.templatesApproved}/${church.whatsapp.templatesTotal}`}
          note="Approved by Meta"
        />
        <Figure label="Sent this month" value={String(totals.sent)} note="WhatsApp messages" />
        <Figure
          label="Delivered"
          value={totals.deliveredPercent === null ? "—" : `${totals.deliveredPercent}%`}
          note={`${totals.delivered} of ${totals.sent}`}
          tone="done"
        />
      </div>

      <Section title="Church WhatsApp">
        <DetailRow
          label="Number"
          value={<span className="owner-num">{church.whatsapp.number}</span>}
          trailing={<Chip tone="done" label="Connected" />}
        />
        <DetailRow
          label="Shown as"
          value={
            pending ? (
              <>
                {church.whatsapp.displayName} · changing to <strong>{pending.name}</strong>
                <span className="mt-0.5 block text-owner-ink-3 text-secondary">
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
          trailing={<LinkButton onClick={() => setDialog("sendTest")}>Send test</LinkButton>}
        />
        <DetailRow
          label="Delivery"
          value={totals.deliveredPercent === null ? "Nothing sent yet" : `${totals.deliveredPercent}% this month`}
          trailing={
            <LinkButton onClick={() => navigate(`/owner/whatsapp?church=${church.id}`)}>View delivery</LinkButton>
          }
        />
      </Section>

      {wide ? null : (
      <Section title="People">
        <DetailRow
          label="Secretary"
          value={
            <>
              <span className="font-semibold">{church.secretary.fullName}</span>{" "}
              <span className="text-owner-ink-3">
                · {church.secretary.signedInAt ? "signed in today" : "not signed in yet"}
              </span>
            </>
          }
          trailing={<LinkButton onClick={() => setDialog("changeSecretary")}>Change</LinkButton>}
        />
        <DetailRow
          label="Meta admin contact"
          value={
            <>
              <span className="font-semibold">{church.metaAdminContact.fullName}</span>{" "}
              <span className="text-owner-ink-3">· {church.metaAdminContact.email}</span>
            </>
          }
          trailing={<LinkButton onClick={() => setDialog("changeContact")}>Change</LinkButton>}
        />
      </Section>
      )}

      <Section title="Settings" tight>
        <DetailRow
          label="AI help"
          value={
            church.aiHelp
              ? "Drafts and suggestions only. Agreed on the onboarding form."
              : "Off — no suggestions anywhere."
          }
          trailing={<Switch on={church.aiHelp} onToggle={() => setAiHelp(church.id, !church.aiHelp)} label="AI help" />}
        />
      </Section>

      <Collapsible
        className="mt-6"
        summary={<span className="text-owner-ink-3 text-body font-semibold">More actions</span>}
      >
        <div className="pt-2">
          <DetailRow
            label="Change WhatsApp number"
            value={<span className="text-owner-ink-3">Messages pause until the new number is connected and approved.</span>}
            trailing={<DangerButton onClick={() => setDialog("changeNumber")}>Change number</DangerButton>}
          />
          <DetailRow
            label={church.status === "paused" ? "This church is paused" : "Pause this church"}
            value={<span className="text-owner-ink-3">Nobody can sign in. Records are kept.</span>}
            trailing={
              church.status === "paused" ? (
                <SecondaryButton onClick={() => setDialog("pause")}>Resume</SecondaryButton>
              ) : (
                <DangerButton onClick={() => setDialog("pause")}>Pause church</DangerButton>
              )
            }
          />
        </div>
      </Collapsible>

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
      </div>

        {wide ? (
          <ChurchPanel
            church={church}
            onChangeSecretary={() => setDialog("changeSecretary")}
            onChangeContact={() => setDialog("changeContact")}
          />
        ) : null}
      </div>

      {dialog === "edit" ? (
        <EditDetailsDialog
          current={{
            name: church.name,
            shortName: church.shortName,
            cityState: church.cityState,
            logoName: church.logoName,
            logoUrl: church.logoUrl,
          }}
          onCancel={() => setDialog(null)}
          onSave={(details) => {
            editChurchDetails(church.id, details);
            setDialog(null);
          }}
        />
      ) : null}

      {dialog === "sendTest" ? (
        <SendTestDialog
          churchName={church.shortName}
          whatsappNumber={church.whatsapp.number}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {dialog === "changeSecretary" ? (
        <ChangeSecretaryDialog
          churchName={church.shortName}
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
