/*
  A native `<details>`/`<summary>`, styled to the kit: "collapse what is
  finished or rarely used, never the problem or its fix." Used for O3's
  finished-steps row and its reminder history, and O4's "More actions".
*/

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
};

const Collapsible = ({ summary, children, className = "", defaultOpen }: Props) => (
  <details open={defaultOpen} className={`group ${className}`}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 [&::-webkit-details-marker]:hidden">
      {summary}
      <ChevronDown
        aria-hidden
        size={18}
        className="flex-none text-owner-ink-4 transition-transform group-open:rotate-180"
      />
    </summary>
    {children}
  </details>
);

export default Collapsible;
