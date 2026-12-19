/*
  O1's wide-monitor panel: the church the owner has selected in the list.

  From 1600px the canvas puts the spare width here rather than into longer
  rows — the same church, with the thing that is wrong about it stated in
  full and its figures for the month.

  The canvas draws one case, a live church with an expiring card. A church
  still onboarding has no delivery figures to show, so it gets its step and
  progress instead and the link opens its tracker. That part is not in the
  canvas; it is the smallest honest extension of what is.
*/

import { Link } from "react-router-dom";
import { ChevronRight, CreditCard } from "lucide-react";
import Chip from "@/owner/components/Chip";
import ProgressBar from "@/owner/components/ProgressBar";
import { SecondaryButton } from "@/owner/components/Buttons";
import WidePanel from "@/owner/components/WidePanel";
import {
  churchChip,
  churchHasLiveProblem,
  churchHealthTotals,
  churchInitials,
  formatCardExpiry,
  stepProgress,
} from "@/owner/store";
import type { Church } from "@/owner/types";

const Figure = ({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) => (
  <div className="min-w-0">
    <p className="owner-section-label">{label}</p>
    <p className={`mt-1.5 text-[24px] leading-8 font-bold tabular-nums tracking-[-0.025em] ${tone ?? "text-owner-ink"}`}>
      {value}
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

const SelectedChurchPanel = ({
  church,
  onEmailContact,
}: {
  church: Church;
  /// Only offered where there is a card problem to email about, so the
  /// panel never shows a button that would open a dialog about nothing.
  onEmailContact?: () => void;
}) => {
  const chip = churchChip(church);
  const onboarding = church.status === "onboarding";
  const totals = churchHealthTotals(church);
  const hasCardProblem = churchHasLiveProblem(church);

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
      <p className="mt-1 text-owner-ink-3 text-secondary">
        {church.cityState} · <span className="owner-num">{church.whatsapp.number}</span>
      </p>

      {hasCardProblem ? (
        <div className="mt-7 rounded-[10px] bg-owner-state-act-bg p-4">
          <div className="flex items-center gap-2 text-owner-state-act-ink text-body font-semibold">
            <CreditCard aria-hidden size={16} strokeWidth={2.4} />
            Card expires {formatCardExpiry(church)}
          </div>
          <p className="mt-1.5 mb-3.5 text-owner-ink-2 text-secondary">
            The church&rsquo;s messages stop if the card on Meta runs out. Only their Meta admin
            contact can update it.
          </p>
          <SecondaryButton onClick={onEmailContact}>Email contact</SecondaryButton>
        </div>
      ) : null}

      {onboarding ? (
        <div className="mt-7">
          <p className="owner-section-label">Onboarding</p>
          <p className="mt-1.5 text-owner-ink text-body font-semibold">
            Step {stepProgress(church).currentNumber} of {stepProgress(church).total}
          </p>
          <ProgressBar steps={church.steps} className="mt-2.5 w-full" />
        </div>
      ) : (
        <>
          <div className="mt-7 mb-2 grid grid-cols-2 gap-x-8 gap-y-6">
            <Figure label="Sent" value={totals.sent} />
            <Figure label="Delivered" value={totals.delivered} tone="text-owner-state-done-ink" />
            <Figure label="Retrying" value={totals.retrying} tone="text-owner-ink-3" />
            <Figure label="Failed" value={totals.failed} tone="text-owner-accent-red" />
          </div>
          <p className="text-owner-ink-3 text-secondary">
            This month
            {totals.deliveredPercent === null ? "" : ` · ${totals.deliveredPercent}% delivered`}
          </p>
        </>
      )}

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
