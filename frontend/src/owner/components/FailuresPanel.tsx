/*
  O5's wide-monitor panel: the failures, next to the totals that count them.

  On a narrower screen "Failed 4" is a figure with a "See why" link under
  it, and the four messages live on their own page. Past 1600px there is
  room to put them side by side, so the owner reads the number and the
  reason for it without leaving the screen.

  Each row says what the message was, who it was for, why it failed and
  what fixes it. The masked number and the time stay on O5b: this panel is
  for recognising the problem, not working through it.
*/

import { Link } from "react-router-dom";
import Chip from "@/owner/components/Chip";
import SectionHeader from "@/owner/components/SectionHeader";
import WidePanel from "@/owner/components/WidePanel";
import { FAILURE_REASON_COPY } from "@/owner/store";
import type { FailedMessageRow } from "@/owner/store";

const FailuresPanel = ({ rows }: { rows: FailedMessageRow[] }) => (
  <WidePanel label="Failed messages">
    <section>
      <div className="flex items-end justify-between gap-4 border-b border-owner-line pb-3">
        <SectionHeader label="Failed" count={rows.length} description="Each person still sees it in the app." />
        <Link
          to="/owner/whatsapp/failed"
          className="flex-none whitespace-nowrap text-owner-accent-blue text-secondary font-semibold"
        >
          Open list ›
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-owner-ink-3 text-body">Nothing has failed this month.</p>
      ) : (
        rows.map((row) => {
          const copy = FAILURE_REASON_COPY[row.reason];
          return (
            <div key={row.id} className="border-b border-owner-line py-4 last:border-b-0">
              <div className="text-owner-ink text-body font-semibold">
                {row.label} · {row.recipientRole}
              </div>
              <p className="mt-0.5 text-owner-ink-3 text-secondary">{row.churchShortName}</p>
              <div className="mt-2.5">
                <Chip tone="problem" label={copy.label} />
              </div>
              <p className="mt-2 text-owner-ink-3 text-secondary">{copy.fix}</p>
            </div>
          );
        })
      )}
    </section>
  </WidePanel>
);

export default FailuresPanel;
