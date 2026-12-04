/*
  A status chip: an icon, a word, and one of four meanings.

  The meaning is the whole job. The handoff reduced a palette keyed to states
  — Finalized blue, Approved purple, Revised gold — down to four colours keyed
  to what the state asks of you:

    act      amber   you must do something
    waiting  grey    somebody else must
    done     green   nothing left to do
    problem  red     it has gone wrong

  Two screens can now agree on what a colour means without agreeing on what
  the state is called, which is what the old palette could not do.

  The icon is never decoration. Status is "always shown as icon + label inside
  a chip, never by color alone", because a colour alone fails for anyone who
  cannot distinguish amber from grey, and this product is read by people in
  their fifties and sixties on mid-range phones in bright rooms.
*/

import { AlertTriangle, Check, Clock, Minus, type LucideIcon } from "lucide-react";
import type { Tone } from "@/owner/store";

const TONES: Record<Tone, { className: string; icon: LucideIcon }> = {
  act: { className: "bg-state-act-bg text-state-act-ink", icon: AlertTriangle },
  waiting: { className: "bg-state-waiting-bg text-state-waiting-ink", icon: Clock },
  done: { className: "bg-state-done-bg text-state-done-ink", icon: Check },
  problem: { className: "bg-state-problem-bg text-state-problem-ink", icon: AlertTriangle },
};

type Props = {
  tone: Tone;
  label: string;
  /// Overrides the tone's default icon where the state has its own — a
  /// paused church is waiting, but a clock reads as "any moment now".
  icon?: LucideIcon;
};

const Chip = ({ tone, label, icon }: Props) => {
  const { className, icon: toneIcon } = TONES[tone];
  const Icon = icon ?? toneIcon;

  return (
    <span
      className={`inline-flex flex-none items-center gap-1.5 rounded-md px-2.5 py-1 text-chip whitespace-nowrap ${className}`}
    >
      <Icon aria-hidden size={14} />
      {label}
    </span>
  );
};

export { Minus };
export default Chip;
