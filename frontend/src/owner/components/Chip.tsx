/*
  A status chip: an icon, a word, and one of four meanings.

  The meaning is the whole job. The handoff reduced a palette keyed to states
  down to four colours keyed to what the state asks of you:

    act      amber   you must do something
    waiting  grey    somebody else must
    done     green   nothing left to do
    problem  red     it has gone wrong

  The icon is never decoration. Status is "always shown as icon + label
  inside a chip, never by color alone", because a colour alone fails for
  anyone who cannot distinguish amber from grey.

  Styled from the owner token set, not the church one — the 4 Dec handoff
  draws the owner's screens in their own, lighter treatment and is explicit
  that it does not carry over until it has been reviewed for church-facing
  screens too.
*/

import { Check, CircleAlert, Clock, CreditCard, type LucideIcon } from "lucide-react";
import type { Tone } from "@/owner/store";

/*
  No chip in the design ever draws a warning triangle — every "act" chip
  shown is the card-expiry case (a credit card), and every "problem" chip
  is a circled exclamation mark. Those are the two defaults; a call site
  only needs its own `icon` when a state has a mark neither of these fits.
*/
const TONES: Record<Tone, { className: string; icon: LucideIcon }> = {
  act: { className: "bg-owner-state-act-bg text-owner-state-act-ink", icon: CreditCard },
  waiting: { className: "bg-owner-state-waiting-bg text-owner-state-waiting-ink", icon: Clock },
  done: { className: "bg-owner-state-done-bg text-owner-state-done-ink", icon: Check },
  problem: { className: "bg-owner-state-problem-bg text-owner-state-problem-ink", icon: CircleAlert },
};

type Props = {
  tone: Tone;
  label: string;
  /// Overrides the tone's default icon where the state has its own.
  icon?: LucideIcon;
};

const Chip = ({ tone, label, icon }: Props) => {
  const { className, icon: toneIcon } = TONES[tone];
  const Icon = icon ?? toneIcon;

  return (
    <span
      className={`inline-flex h-owner-chip flex-none items-center gap-1.5 whitespace-nowrap rounded-owner-chip py-0 pr-2.5 pl-2 text-chip ${className}`}
    >
      <Icon aria-hidden size={13} strokeWidth={2.4} />
      {label}
    </span>
  );
};

export default Chip;
