/*
  The box every owner dialog sits in.

  "A centred dialog on desktop and a bottom sheet on mobile" is the shared
  piece the handoff names for O3a, O4a, O4b and O5c; the rest of the owner's
  dialogs (O3b, O3c, O4c) are built the same way because a second dialog
  shape on the same screens would be its own kind of inconsistency.

  Closing is always a choice, not an accident: there is no click-outside or
  Escape handler here, because every dialog in the spec names its own
  "Not yet" or "Cancel", and that is the one way out.
*/

import type { ReactNode } from "react";

type Props = {
  titleId: string;
  title: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  /// Widens the box for a dialog with real content below the title, like an
  /// email preview, rather than one or two fields.
  wide?: boolean;
};

const Dialog = ({ titleId, title, children, footer, wide }: Props) => (
  <div className="owner-scrim fixed inset-0 z-50 flex items-end justify-center bg-owner-overlay sm:items-start sm:pt-24">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={`owner-dialog w-full rounded-t-owner-dialog border border-owner-dialog-line bg-owner-surface p-6 shadow-owner-dialog sm:w-[540px] sm:p-8 sm:rounded-owner-dialog ${
        wide ? "sm:w-[600px]" : ""
      }`}
    >
      <h2 id={titleId} className="text-owner-ink text-dialog-title">
        {title}
      </h2>
      <div className="mt-5">{children}</div>
      <div className="mt-7 flex flex-wrap justify-end gap-2.5">{footer}</div>
    </div>
  </div>
);

export default Dialog;
