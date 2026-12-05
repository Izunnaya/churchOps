/*
  O3b — setup instructions. Plain text, no passwords, no link that expires,
  because it has to survive being forwarded by someone who isn't the owner.
*/

import { useState } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";

type Props = {
  contactFirstName: string;
  text: string;
  onClose: () => void;
};

const InstructionsDialog = ({ contactFirstName, text, onClose }: Props) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard access can be denied. The text is still on screen to
      // select by hand, which is the fallback that matters here.
    }
    setCopied(true);
  };

  return (
    <Dialog
      titleId="instructions-title"
      title={`Setup instructions for ${contactFirstName}`}
      wide
      footer={
        <>
          <SecondaryButton onClick={onClose}>Close</SecondaryButton>
          <PrimaryButton onClick={handleCopy}>{copied ? "Copied" : "Copy text"}</PrimaryButton>
        </>
      }
    >
      <p className="text-owner-ink-3 text-secondary">
        Send this to {contactFirstName} by any app. It has no passwords and no links that expire.
      </p>
      <div className="mt-4 whitespace-pre-line rounded-owner-card bg-owner-sunken p-4 text-owner-ink text-body">
        {text}
      </div>
    </Dialog>
  );
};

export default InstructionsDialog;
