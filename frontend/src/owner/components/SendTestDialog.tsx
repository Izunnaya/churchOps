/*
  The "Send test" shared piece: O3's step 4 and O4a. One dialog, two states —
  ask, then the result — because a test exists to prove delivery actually
  happened, not just that the owner clicked a button.
*/

import { useState } from "react";
import { Check, Clock } from "lucide-react";
import Dialog from "@/owner/components/Dialog";
import WhatsAppPreview from "@/owner/components/WhatsAppPreview";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import { churchInitials } from "@/owner/store";

type Props = {
  churchName: string;
  whatsappNumber: string;
  /// The prototype has no owner phone of its own on file, so this is the
  /// one placeholder the 4 Dec spec names outright as invented and to be
  /// replaced with real data.
  ownerNumberEnding?: string;
  onClose: () => void;
};

const SendTestDialog = ({ churchName, whatsappNumber, ownerNumberEnding = "0188", onClose }: Props) => {
  const [sent, setSent] = useState(false);

  if (!sent) {
    return (
      <Dialog
        titleId="send-test-title"
        title="Send a test message?"
        wide
        footer={
          <>
            <SecondaryButton onClick={onClose}>Not yet</SecondaryButton>
            <PrimaryButton onClick={() => setSent(true)}>Send test</PrimaryButton>
          </>
        }
      >
        <p className="text-owner-ink-3 text-secondary">
          From {churchName}&rsquo;s number, {whatsappNumber}, to your WhatsApp ending{" "}
          {ownerNumberEnding}. It checks the number can still send.
        </p>

        <div className="mt-4">
          <WhatsAppPreview
            senderName={churchName}
            senderInitials={churchInitials(churchName)}
            body={`This is a test message from ${churchName}. If you can read this, the church's WhatsApp is working.`}
            time="3:42 PM"
          />
        </div>

        <p className="mt-3.5 text-owner-ink-3 text-secondary">
          WhatsApp only sends wording Meta has approved, so this message can&rsquo;t be edited.
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      titleId="send-test-title"
      title="Test message sent"
      footer={<PrimaryButton onClick={onClose}>Done</PrimaryButton>}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5 text-owner-ink text-body">
          <Check aria-hidden size={17} className="text-owner-state-done-ink" />
          Sent just now
        </div>
        <div className="flex items-center gap-2.5 text-owner-ink text-body">
          <Clock aria-hidden size={17} className="text-owner-ink-4" />
          Delivered moments later
        </div>
      </div>
    </Dialog>
  );
};

export default SendTestDialog;
