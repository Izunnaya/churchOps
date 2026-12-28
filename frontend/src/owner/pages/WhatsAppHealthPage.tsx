/*
  O5 — WhatsApp health, and O5a, the same screen filtered to one church via
  ?church=.

  Every church sends from the one Church Operations number (DEC-28), so this is
  one pipe to watch rather than one per church. "By church" is where a problem
  would live, and the platform's own figures sit above it.

  **Nothing is connected to WhatsApp, so there is no health to report (28
  December).** The sections stay — this is the screen the owner will read when
  there is something to read — and every figure on it says "Not connected yet"
  instead of a number. No church gets a green "Healthy" chip: health is
  unknown, not good, and a chip saying otherwise is the one thing on this
  screen that could cost a church a month of undelivered messages before
  anybody looked.
*/

import { Link, useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import SectionHeader from "@/owner/components/SectionHeader";
import { NOT_CONNECTED_YET, NotConnectedYet } from "@/owner/copy";
import { findChurch, healthyLiveChurches, onboardingChurches, useOwnerState } from "@/owner/store";

const periodLabel = (): string => {
  const now = new Date();
  const month = new Intl.DateTimeFormat("en-NG", { month: "short" }).format(now);
  return `1–${now.getDate()} ${month}`;
};

/// The one line both halves of this screen put under the title, now that
/// there is one number and nothing behind it.
const SENT_FROM = "Every church sends from the one Church Operations number";

/// A figure's label with the absence under it. The slot keeps the design's
/// place in the grid.
const AbsentFigure = ({ label }: { label: string }) => (
  <div className="min-w-0 flex-1">
    <p className="owner-section-label">{label}</p>
    <p className="mt-1.5">
      <NotConnectedYet />
    </p>
  </div>
);

const FigureRow = () => (
  <div className="mt-8 grid grid-cols-2 gap-8 sm:mt-12 sm:grid-cols-4 sm:mb-14">
    <AbsentFigure label="Sent" />
    <AbsentFigure label="Delivered" />
    <AbsentFigure label="Retrying" />
    <AbsentFigure label="Failed" />
  </div>
);

const WhatsAppHealthPage = () => {
  const state = useOwnerState();
  const [params, setParams] = useSearchParams();

  const filterChurchId = params.get("church");
  const filterChurch = findChurch(state, filterChurchId ?? undefined);

  if (filterChurch) {
    /// O5a is a single-record page, so it keeps its 880px block and the
    /// canvas's slide-and-centre rule carries it across a wide monitor.
    /// `W-O5-Filtered` was drawn for it on 18 December.
    return (
      <div className="owner-single-column">
        <h1 className="text-owner-ink owner-page-title">WhatsApp health</h1>
        <p className="mt-1.5 text-owner-ink-3 text-body">
          {SENT_FROM} · {periodLabel()}
        </p>

        <div className="mt-5 flex items-center gap-3">
          <span className="inline-flex h-8 items-center gap-2 rounded-owner-chip bg-owner-avatar-bg pl-3 pr-1 text-owner-ink-2 text-chip">
            Church: {filterChurch.name}
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setParams({})}
              className="flex size-6 items-center justify-center"
            >
              <X aria-hidden size={14} />
            </button>
          </span>
          <Link to="/owner/whatsapp" className="text-owner-accent-blue text-secondary font-semibold">
            Show all churches
          </Link>
        </div>

        <FigureRow />

        <section className="mt-14">
          <div className="border-b border-owner-line pb-3">
            <SectionHeader label="Failed this month" description="The person still sees it in the app." />
          </div>
          <p className="py-5 text-owner-ink-3 text-body">{NOT_CONNECTED_YET}</p>
        </section>
      </div>
    );
  }

  const liveChurches = healthyLiveChurches(state);
  const notLiveCount = onboardingChurches(state).length;

  return (
    <div className="owner-single-column">
      <h1 className="text-owner-ink owner-page-title">WhatsApp health</h1>
      <p className="mt-1.5 text-owner-ink-3 text-body">
        {SENT_FROM} · {periodLabel()}
      </p>

      <FigureRow />

      <section className="mt-14">
        <div className="border-b border-owner-line pb-3">
          <SectionHeader label="By church" />
        </div>

        {/*
          One line per church, not the design's six-column table. Five of those
          six columns were figures and the sixth was the church's own WhatsApp
          number, which DEC-28 removed — so a table of them would be a header
          row over nothing. The churches stay, because which churches would be
          sending is true; what they have sent is not known.
        */}
        {liveChurches.map((church) => (
          <div
            key={church.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-owner-line py-5 last:border-b-0"
          >
            <Link
              to={`/owner/churches/${church.id}`}
              className="min-w-0 text-owner-ink text-body font-semibold"
            >
              {church.name}
            </Link>
            <span className="flex-none text-owner-ink-3 text-secondary">{NOT_CONNECTED_YET}</span>
          </div>
        ))}

        {notLiveCount > 0 ? (
          <p className="mt-4 text-owner-ink-3 text-secondary">
            {notLiveCount} church{notLiveCount === 1 ? " isn't" : "es aren't"} live yet.{" "}
            <Link to="/owner" className="font-semibold text-owner-accent-blue">
              See onboarding
            </Link>
          </p>
        ) : null}
      </section>
    </div>
  );
};

export default WhatsAppHealthPage;
