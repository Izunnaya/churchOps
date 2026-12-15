/*
  O4's wide-monitor panel: the church's people, and what has been happening
  in it.

  Past 1600px the canvas moves People out of the main column — it is a
  short list of two, and it reads better beside the WhatsApp detail than
  under it — and puts Recent activity underneath.

  **Recent activity is sample data and an open question.** Nothing records
  it, and CLAUDE.md is explicit that platform administration is a separate
  concern from church-facing permissions: a platform operator is not
  assumed to be allowed to read a church's records. These entries name a
  church's own people and what they did. The canvas draws the section and
  says the entries are sample; this is built to the canvas and flagged, not
  decided. If Michael rules it out, the section goes and nothing else here
  changes.
*/

import { LinkButton } from "@/owner/components/Buttons";
import SectionHeader from "@/owner/components/SectionHeader";
import WidePanel from "@/owner/components/WidePanel";
import { formatActivityWhen } from "@/owner/store";
import type { Church } from "@/owner/types";

const PanelSection = ({
  title,
  last,
  children,
}: {
  title: string;
  /// The canvas closes the panel on the last section with no trailing gap.
  last?: boolean;
  children: React.ReactNode;
}) => (
  <section className={last ? "" : "mb-12"}>
    <div className="border-b border-owner-line pb-3">
      <SectionHeader label={title} />
    </div>
    {children}
  </section>
);

const PersonRow = ({
  label,
  name,
  note,
  onChange,
}: {
  label: string;
  name: string;
  note: string;
  onChange: () => void;
}) => (
  <div className="flex items-start gap-4 border-b border-owner-line py-4 last:border-b-0">
    <div className="min-w-0 flex-1">
      <div className="text-owner-ink-3 text-secondary font-medium">{label}</div>
      <div className="mt-1 text-body [overflow-wrap:anywhere]">
        <span className="font-semibold text-owner-ink">{name}</span>
        <br />
        <span className="text-owner-ink-3">{note}</span>
      </div>
    </div>
    <LinkButton onClick={onChange}>Change</LinkButton>
  </div>
);

const ChurchPanel = ({
  church,
  onChangeSecretary,
  onChangeContact,
}: {
  church: Church;
  onChangeSecretary: () => void;
  onChangeContact: () => void;
}) => (
  <WidePanel label="People and activity">
    <PanelSection title="People">
      <PersonRow
        label="Secretary"
        name={church.secretary.fullName}
        note={church.secretary.signedInAt ? "signed in today" : "not signed in yet"}
        onChange={onChangeSecretary}
      />
      <PersonRow
        label="Meta admin contact"
        name={church.metaAdminContact.fullName}
        note={church.metaAdminContact.email}
        onChange={onChangeContact}
      />
    </PanelSection>

    <PanelSection title="Recent activity" last>
      {church.recentActivity.length === 0 ? (
        <p className="py-3.5 text-owner-ink-3 text-body">Nothing yet.</p>
      ) : (
        church.recentActivity.map((entry) => (
          <div key={entry.id} className="flex items-start gap-4 border-b border-owner-line py-3.5 last:border-b-0">
            <span aria-hidden className="mt-2 size-2 flex-none rounded-full bg-owner-line-2" />
            <div className="min-w-0">
              <div className="text-owner-ink text-body">{entry.what}</div>
              <p className="mt-0.5 text-owner-ink-3 text-secondary">
                {entry.who} · {formatActivityWhen(entry.at)}
              </p>
            </div>
          </div>
        ))
      )}
    </PanelSection>
  </WidePanel>
);

export default ChurchPanel;
