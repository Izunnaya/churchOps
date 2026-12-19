/*
  O4's wide-monitor panel: the church's people.

  Past 1600px the canvas moves People out of the main column — it is a
  short list of two, and it reads better beside the WhatsApp detail than
  under it.
*/

import { LinkButton } from "@/owner/components/Buttons";
import SectionHeader from "@/owner/components/SectionHeader";
import WidePanel from "@/owner/components/WidePanel";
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
  <WidePanel label="People">
    <PanelSection title="People" last>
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
  </WidePanel>
);

export default ChurchPanel;
