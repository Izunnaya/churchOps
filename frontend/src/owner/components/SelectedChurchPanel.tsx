/*
  O1's wide-monitor panel: the church the owner has selected in the list.

  From 1600px the canvas puts the spare width here rather than into longer rows
  — the same church, said in full.

  **Everything it used to say about WhatsApp has no source (28 December), and
  three things it said were worse than that.** It printed the church's own
  WhatsApp number, which DEC-28 removed, leaving "Enugu, Enugu State ·" with
  nothing after the separator; it printed "Waiting on church · step 0 of 0" and
  an "Onboarding · Step 0 of 0" block, which is the five-step tracker DEC-28
  deleted reporting on itself; and it printed four 32px zeroes for a month of
  messages nobody has sent. The labels stay, because they are what the owner
  will read once there is something to read. What fills them is the one
  sentence `copy.tsx` holds.

  There is no longer a separate onboarding case here. There was one because a
  church still being set up had no delivery figures to show; now no church has
  any, so one rendering serves both and nothing has to keep a tracker alive to
  tell them apart.
*/

import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import Chip from "@/owner/components/Chip";
import WidePanel from "@/owner/components/WidePanel";
import { NotConnectedYet } from "@/owner/copy";
import { attentionChip, churchInitials } from "@/owner/store";
import type { Church } from "@/owner/types";

/// A figure's label with the absence under it. The slot keeps the design's
/// place in the grid; see `copy.tsx` for why the sentence is not set at the
/// size of a figure.
const AbsentFigure = ({ label }: { label: string }) => (
  <div className="min-w-0">
    <p className="owner-section-label">{label}</p>
    <p className="mt-1.5">
      <NotConnectedYet />
    </p>
  </div>
);

const PanelLink = ({ to, children }: { to: string; children: React.ReactNode }) => (
  <Link
    to={to}
    className="flex items-center gap-4 border-b border-owner-line py-4 text-owner-accent-blue text-body font-semibold last:border-b-0 transition-colors duration-150 ease-out hover:text-owner-accent-blue-dark"
  >
    <span className="flex-1">{children}</span>
    <ChevronRight aria-hidden size={18} />
  </Link>
);

const SelectedChurchPanel = ({ church }: { church: Church }) => {
  /// The same chip the row carries, so selecting a church does not restate its
  /// state in different words beside the list it was picked from.
  const chip = attentionChip(church);
  const onboarding = church.status === "onboarding";

  return (
    <WidePanel label="Selected church">
      <div className="flex items-center gap-3">
        <span className="flex size-11 flex-none items-center justify-center overflow-hidden rounded-full bg-owner-sunken text-body font-semibold text-owner-ink-2 shadow-[inset_0_0_0_1px_var(--color-owner-line-2)]">
          {church.logoUrl ? (
            <img src={church.logoUrl} alt="" className="size-full object-contain p-1" />
          ) : (
            churchInitials(church.name)
          )}
        </span>
        <Chip tone={chip.tone} label={chip.label} />
      </div>

      <h2 className="mt-4 text-[20px] leading-7 font-semibold text-owner-ink">{church.name}</h2>
      <p className="mt-1 text-owner-ink-3 text-secondary">{church.cityState}</p>

      <div className="mt-7 mb-2 grid grid-cols-2 gap-x-8 gap-y-6">
        <AbsentFigure label="Sent" />
        <AbsentFigure label="Delivered" />
        <AbsentFigure label="Retrying" />
        <AbsentFigure label="Failed" />
      </div>

      <div className="mt-7 border-t border-owner-line">
        <PanelLink to={onboarding ? `/owner/churches/${church.id}/connect` : `/owner/churches/${church.id}`}>
          Open church
        </PanelLink>
        {onboarding ? null : (
          <PanelLink to={`/owner/whatsapp?church=${church.id}`}>View delivery</PanelLink>
        )}
      </div>
    </WidePanel>
  );
};

export default SelectedChurchPanel;
