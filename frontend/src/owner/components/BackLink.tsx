/*
  The "< Churches" link above the title on every owner screen that isn't a
  top-level one: O2, O3, O4, O5b and O6 all carry the identical 14px/600
  link with a 16px chevron and 16px of space beneath it.
*/

import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";

type Props = {
  to: string;
  children: React.ReactNode;
};

const BackLink = ({ to, children }: Props) => (
  <Link
    to={to}
    className="mb-4 inline-flex items-center gap-1 text-owner-accent-blue text-secondary font-semibold"
  >
    <ChevronLeft aria-hidden size={16} strokeWidth={2.4} />
    {children}
  </Link>
);

export default BackLink;
