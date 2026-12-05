/*
  The five-segment bar on an O1 onboarding row.

  One segment per step, coloured by that step's own state rather than by one
  overall percentage — a bar that only ever filled left to right in blue
  would say "60% there" and hide the fact that it is step 3 specifically,
  and not step 1 or step 5, that has gone quiet.
*/

import type { OnboardingStep } from "@/owner/types";

const COLOR: Record<OnboardingStep["state"], string> = {
  done: "bg-owner-state-done-ink",
  block: "bg-owner-state-act-ink",
  now: "bg-owner-state-act-ink",
  todo: "bg-owner-line-3",
};

const ProgressBar = ({ steps }: { steps: OnboardingStep[] }) => (
  <div className="mt-2.5 flex w-45 gap-1" aria-hidden="true">
    {steps.map((step) => (
      <span key={step.id} className={`h-1 flex-1 rounded-full ${COLOR[step.state]}`} />
    ))}
  </div>
);

export default ProgressBar;
