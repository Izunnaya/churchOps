/*
  O3a and O5c: an email preview the owner reads before it goes. "To, Subject,
  then the full body in a grey box. The owner sees exactly what is sent" —
  not a description of the email, the email.
*/

import type { ReactNode } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";

type Props = {
  title: ReactNode;
  to: string;
  subject: string;
  body: ReactNode;
  /// "This will be the 3rd reminder. The last one went Thu 3 Dec."
  note?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

const EmailPreviewDialog = ({ title, to, subject, body, note, confirmLabel, onConfirm, onCancel }: Props) => (
  <Dialog
    titleId="email-preview-title"
    title={title}
    wide
    footer={
      <>
        <SecondaryButton onClick={onCancel}>Not yet</SecondaryButton>
        <PrimaryButton onClick={onConfirm}>{confirmLabel}</PrimaryButton>
      </>
    }
  >
    <div className="border-t border-owner-line">
      <div className="flex gap-4 border-b border-owner-line py-2.5">
        <span className="w-16 flex-none pt-px text-owner-ink-3 text-secondary">To</span>
        <span className="min-w-0 text-owner-ink text-body">{to}</span>
      </div>
      <div className="flex gap-4 border-b border-owner-line py-2.5">
        <span className="w-16 flex-none pt-px text-owner-ink-3 text-secondary">Subject</span>
        <span className="min-w-0 text-owner-ink text-body">{subject}</span>
      </div>
    </div>
    <div className="mt-4 rounded-owner-card bg-owner-sunken p-4 whitespace-pre-line text-owner-ink text-body">
      {body}
    </div>
    {note ? <p className="mt-3.5 text-owner-ink-3 text-secondary">{note}</p> : null}
  </Dialog>
);

export default EmailPreviewDialog;
