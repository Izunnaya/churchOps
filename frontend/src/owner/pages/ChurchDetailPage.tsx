/*
  O4 — Church detail.

  What the owner needs about a live church, and the handful of levers nobody
  inside the church can pull for themselves: changing who holds Secretary,
  turning off AI help, or pausing the church outright. Everything above "More
  actions" is read-only — the owner does not run a church, the Secretary does.

  **Nothing here is connected to WhatsApp, and the screen says so (28
  December).** The canvas's "WhatsApp alerts" section is kept whole — who opted
  in, the daily limit, the spend, the delivery rate — because that is what the
  owner will read once there is something to read. Every one of those figures
  has no source today, so each reads "Not connected yet" rather than a number,
  and "Sent from" carries a neutral grey chip instead of a green one. A 0%, a
  0 of 0 or a "Healthy" chip would each be a claim about a service nobody has
  switched on.

  Gone with DEC-28: the church's own WhatsApp number, the Meta admin contact
  who existed to approve one, the "Change WhatsApp number" action, and the
  rename that waited for Meta's approval of a name registered against that
  number.

  A church still being set up does not belong here at all; its screen is the
  one at `/connect`, and asking for one sends you there.
*/

import { useState } from "react";
import { Navigate, Link, useParams } from "react-router-dom";
import { Pencil } from "lucide-react";
import BackLink from "@/owner/components/BackLink";
import { useWideLayout } from "@/owner/useWideLayout";
import Chip from "@/owner/components/Chip";
import ConfirmDialog from "@/owner/components/ConfirmDialog";
import Collapsible from "@/owner/components/Collapsible";
import DetailRow from "@/owner/components/DetailRow";
import SectionHeader from "@/owner/components/SectionHeader";
import WidePanel from "@/owner/components/WidePanel";
import ChangeSecretaryDialog from "@/owner/components/ChangeSecretaryDialog";
import EditDetailsDialog from "@/owner/components/EditDetailsDialog";
import { SecondaryButton, LinkButton, DangerButton } from "@/owner/components/Buttons";
import { getDisplayMessage, RequestFailed } from "@/lib/api-client";
import { CHURCH_OPERATIONS_NUMBER, NotConnectedYet } from "@/owner/copy";
import { useUpdateChurch } from "@/api/OwnerChurchesApi";
import type { EditableChurchDetails } from "@/owner/store";
import { editChurchDetails, findChurch, setAiHelp, setPaused, useOwnerState } from "@/owner/store";

/*
  The server returns a message per field alongside its "Please check the
  highlighted fields." sentence. Without this nothing was highlighted, so the
  sentence pointed at nothing and the only way forward was guessing.
*/
const fieldMessages = (error: unknown): { name?: string; shortName?: string; cityState?: string } => {
  const fields = error instanceof RequestFailed ? error.details?.fields : undefined;
  if (!fields) return {};

  return { name: fields.name, shortName: fields.shortName, cityState: fields.cityState };
};

const since = (iso: string | undefined): string =>
  iso
    ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(
        new Date(iso),
      )
    : "—";

/*
  The stat grid's own figure.

  `absent` is the 28 December rule in one prop: the label stays, the slot stays,
  and what goes in it is a muted sentence rather than a figure nobody can
  source.
*/
const Figure = ({
  label,
  value,
  note,
  absent,
}: {
  label: string;
  value?: string;
  note?: string;
  absent?: boolean;
}) => (
  <div className="min-w-0 flex-1">
    <p className="owner-section-label">{label}</p>
    {absent ? (
      <p className="mt-1.5">
        <NotConnectedYet />
      </p>
    ) : (
      <p className="mt-0.5 owner-stat text-owner-ink">{value}</p>
    )}
    {note ? <p className="mt-0.5 text-owner-ink-3 text-secondary">{note}</p> : null}
  </div>
);

const Section = ({
  title,
  description,
  children,
  tight,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  /// Settings sits closer to More actions than the sections above it (40px
  /// in the design, against 56px everywhere else).
  tight?: boolean;
}) => (
  <section className={tight ? "mt-10" : "mt-14"}>
    <div className="border-b border-owner-line pb-3">
      <SectionHeader label={title} description={description} />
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

type DialogState = "edit" | "changeSecretary" | "pause" | null;

const ChurchDetailPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const state = useOwnerState();
  const church = findChurch(state, churchId);
  const [dialog, setDialog] = useState<DialogState>(null);
  /// Above the not-found return below, because a hook cannot sit after one.
  const wide = useWideLayout();
  const { updateChurch, isSaving, saveError, clearSaveError } = useUpdateChurch(churchId ?? "");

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

  // A church still being set up has no users and no activity. Its screen is
  // the setup one, so that is where it goes.
  if (church.status === "onboarding") {
    return <Navigate to={`/owner/churches/${church.id}/connect`} replace />;
  }

  const waiting = church.userCount - church.activeUserCount;

  const closeEditDialog = () => {
    clearSaveError();
    setDialog(null);
  };

  /*
    Only what the owner actually changed goes to the server.

    The church read from the list has its full name standing in for a short
    name it never gave, so sending every field back would save that stand-in as
    a real short name. A PATCH that names nothing is also refused by the server,
    which is correct — so an unchanged form closes without asking for anything.
  */
  const saveDetails = (details: EditableChurchDetails) => {
    const name = details.name.trim();
    const shortName = details.shortName.trim();
    const cityState = details.cityState.trim();

    /*
      The short name is the one clearable field: `null` tells the server the
      church has none, where leaving the key out means "don't touch it". The
      city is NOT clearable (28 December) — it can be changed but not emptied,
      so an empty one is simply not a change to send. The dialog holds Save off
      in that case; this keeps the mapping from being able to build a body the
      server refuses even if it ever did not.
    */
    const changes = {
      ...(name !== church.name ? { name } : {}),
      ...(shortName !== church.shortName ? { shortName: shortName || null } : {}),
      ...(cityState && cityState !== church.cityState ? { cityState } : {}),
    };

    if (Object.keys(changes).length === 0) {
      closeEditDialog();
      return;
    }

    updateChurch(changes, {
      onSuccess: () => {
        // The screens around this one still read the browser's copy of the
        // church, so it is corrected here as well as refetched. It goes with
        // the last screen to leave `store.ts`.
        editChurchDetails(church.id, details);
        closeEditDialog();
      },
    });
  };

  const secretaryRow = (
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
  );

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

      {/*
        Three stats, not the canvas's four. "Last activity · Offering saved"
        is the fourth, and DEC-15 is explicit that an operator may not read
        what happened inside a church in any form, however summarised — so
        there is nothing to serve it from and nothing honest to put in its
        place. It is Michael's to settle, not this screen's to invent.
      */}
      <div className="mt-8 grid grid-cols-2 gap-8 sm:mt-0 sm:grid-cols-3 sm:mb-14">
        <Figure
          label="Users"
          value={String(church.userCount)}
          note={`${church.activeUserCount} active${waiting > 0 ? `, ${waiting} waiting` : ""}`}
        />
        <Figure label="WhatsApp this month" absent />
        <Figure label="Delivered" absent />
      </div>

      <Section
        title="WhatsApp alerts"
        description="Sent from the Church Operations number, worded as us telling members about their church."
      >
        <DetailRow
          label="Sent from"
          value={`${CHURCH_OPERATIONS_NUMBER} · shared by every church`}
          trailing={<Chip tone="waiting" label="Not connected" />}
        />
        <DetailRow label="Members" value={<NotConnectedYet />} />
        {/*
          The three links are on screen because the rows are, and each is
          disabled because there is nothing behind it: no limit to change, no
          test to send, no delivery to view. The row's own "Not connected yet"
          is the reason, so neither needs a second sentence.
        */}
        <DetailRow
          label="Daily limit"
          value={<NotConnectedYet />}
          trailing={
            <LinkButton disabled>
              Change
            </LinkButton>
          }
        />
        <DetailRow
          label="Spend this month"
          value={<NotConnectedYet />}
          trailing={
            <LinkButton disabled>
              Send test
            </LinkButton>
          }
        />
        <DetailRow
          label="Delivery"
          value={<NotConnectedYet />}
          trailing={
            <LinkButton disabled>
              View delivery
            </LinkButton>
          }
        />
        <DetailRow
          label="Own number"
          value={
            <span className="text-owner-ink-3">
              Sending from the church&rsquo;s own WhatsApp number. Planned, not available yet.
            </span>
          }
          trailing={<Chip tone="waiting" label="Later" />}
        />
      </Section>

      {wide ? null : <Section title="People">{secretaryRow}</Section>}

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
      </div>

        {wide ? (
          <WidePanel label="People">
            <div className="border-b border-owner-line pb-3">
              <SectionHeader label="People" />
            </div>
            {secretaryRow}
          </WidePanel>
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
          isSaving={isSaving}
          errorMessage={
            saveError
              ? getDisplayMessage(
                  saveError,
                  "We could not save those changes just now. Check your connection and try again.",
                )
              : undefined
          }
          fieldErrors={fieldMessages(saveError)}
          onCancel={closeEditDialog}
          onSave={saveDetails}
        />
      ) : null}

      {dialog === "changeSecretary" ? (
        <ChangeSecretaryDialog
          churchName={church.shortName}
          currentSecretaryName={church.secretary.fullName}
          onCancel={() => setDialog(null)}
        />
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
