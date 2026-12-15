/*
  The five-segment bar on an O1 onboarding row.

  One segment per step, coloured by that step's own state rather than by one
  overall percentage — a bar that only ever filled left to right in blue
  would say "60% there" and hide the fact that it is step 3 specifically,
  and not step 1 or step 5, that has gone quiet.
*/

import type { OnboardingStep } from "@/owner/types";

/*
  "done" and "the current step" are different marks from the same reasoning
  the chips use: green for finished, the amber *mark* (not the amber text
  colour) for whichever step is live right now. A step still to come is a
  plain line, not a colour.
*/
const COLOR: Record<OnboardingStep["state"], string> = {
  done: "bg-owner-state-done-ink",
  block: "bg-owner-mark-amber",
  now: "bg-owner-mark-amber",
  todo: "bg-owner-line-2",
};

const ProgressBar = ({
  steps,
  className = "mt-2.5 w-45",
}: {
  steps: OnboardingStep[];
  /// Width and top margin both differ by screen: O1's row bar is 180px
  /// with 10px above it, O3's header bar 240px with 14px.
  className?: string;
}) => (
  <div className={`owner-fill flex gap-1 ${className}`} aria-hidden="true">
    {steps.map((step) => (
      <span key={step.id} className={`h-1 flex-1 rounded-full ${COLOR[step.state]}`} />
    ))}
  </div>
);

export default ProgressBar;
