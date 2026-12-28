/*
  O3a (the confirm half), O4a (the ask half), O4b's and O5c's "are you sure" —
  one question, its consequence in plain words, and an equal-weight way out.
  "Not yet" and "Cancel" are deliberately not styled as a lesser choice: the
  handoff's own words are "an equal-weight 'Not yet' or 'Cancel'".
*/

import type { ReactNode } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";

type Props = {
  title: ReactNode;
  /// The consequence, in plain words — what pressing the primary button
  /// actually does.
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

const ConfirmDialog = ({
  title,
  description,
  confirmLabel,
  cancelLabel = "Not yet",
  danger,
  onConfirm,
  onCancel,
}: Props) => (
  <Dialog
    titleId="confirm-dialog-title"
    title={title}
    footer={
      <>
        <SecondaryButton onClick={onCancel}>{cancelLabel}</SecondaryButton>
        <PrimaryButton
          onClick={onConfirm}
          className={danger ? "bg-owner-accent-red" : undefined}
        >
          {confirmLabel}
        </PrimaryButton>
      </>
    }
  >
    {description ? <p className="text-owner-ink-3 text-secondary">{description}</p> : null}
  </Dialog>
);

export default ConfirmDialog;
