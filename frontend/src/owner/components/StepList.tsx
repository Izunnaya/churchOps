/*
  The five steps between "a church exists" and "its Secretary can sign in".

  The same list appears twice in the journey and says different things each
  time. On O2 it is a forecast — nothing has happened yet, so every step is
  grey and worded as something that will happen. On O3 it is a report, with
  the done ones ticked, the stuck one in red, and the rest still waiting.

  The four states reuse the chip meanings exactly, so a blocked step and a
  problem chip are the same red and nobody has to learn a second vocabulary.
  A step that is not started is deliberately the quietest thing on the screen:
  the owner should be reading the one that needs them, not the four that do
  not.
*/

import { AlertTriangle, CheckCircle2, Clock, Minus, type LucideIcon } from "lucide-react";
import type { OnboardingStep, StepState } from "@/owner/types";

const STATES: Record<StepState, { icon: LucideIcon; className: string }> = {
  done: { icon: CheckCircle2, className: "text-step-done" },
  now: { icon: Clock, className: "text-step-now" },
  block: { icon: AlertTriangle, className: "text-step-block" },
  todo: { icon: Minus, className: "text-step-todo" },
};

type Props = {
  steps: OnboardingStep[];
  /// Before anything has happened the steps are described as things that will
  /// happen; afterwards, as things that did. The kit words them both ways.
  tense: "forecast" | "report";
};

const StepList = ({ steps, tense }: Props) => (
  <ol>
    {steps.map((step, index) => {
      const { icon: Icon, className } = STATES[step.state];
      const forecast = tense === "forecast";

      return (
        <li
          key={step.id}
          className={`flex gap-3 py-3 ${index > 0 ? "border-t border-line-2" : ""}`}
        >
          <Icon aria-hidden size={20} className={`mt-0.5 flex-none ${className}`} />
          <div className="min-w-0 flex-1">
            <p
              className={`text-row-title ${step.state === "todo" ? "text-ink-3" : "text-ink"}`}
            >
              {forecast ? step.titleBefore : step.title}
            </p>
            <p className="mt-0.5 text-secondary text-ink-3">
              {forecast ? step.detailBefore : step.detail}
            </p>
          </div>
        </li>
      );
    })}
  </ol>
);

export default StepList;
