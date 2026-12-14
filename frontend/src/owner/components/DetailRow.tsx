/*
  O4's own row shape: a 180px label beside its value on desktop, the label
  stacked above the value on a phone — the design's `.row` plus the fixed-
  width `.lbl` div, not the icon-led row the rest of the app uses. Only O4
  (and its forked O4d) lays rows out this way.
*/

import type { ReactNode } from "react";

type Props = {
  label: string;
  value: ReactNode;
  trailing?: ReactNode;
};

const DetailRow = ({ label, value, trailing }: Props) => (
  <div className="flex items-start gap-3.5 border-b border-owner-line py-4.5 last:border-b-0 sm:items-center sm:gap-4">
    <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
      <div className="text-owner-ink-3 text-secondary sm:w-45 sm:flex-none">{label}</div>
      <div className="mt-1 min-w-0 text-owner-ink text-body sm:mt-0 sm:flex-1">{value}</div>
    </div>
    {trailing ? <div className="flex-none">{trailing}</div> : null}
  </div>
);

export default DetailRow;
