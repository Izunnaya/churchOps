/*
  O4b — change the Secretary.

  **Nothing is sent, and the dialog says so (28 December).** Changing the
  Secretary means sending the new person a login on WhatsApp, and nothing here
  is connected to WhatsApp. So the fields and the preview stay — they are what
  the change will look like — and the one action is disabled with the one
  sentence that explains it. No invite link is generated: a link nobody can
  deliver, shown as though it had gone, is the failure this screen exists to
  prevent.
*/

import { useState } from "react";
import Dialog from "@/owner/components/Dialog";
import WhatsAppPreview from "@/owner/components/WhatsAppPreview";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import Field from "@/owner/components/Field";
import { LOGIN_NOT_CONNECTED } from "@/owner/copy";

/// A short, invented setup code for the preview bubble — the real backend
/// issues the actual token; this only has to look like one. It never leaves
/// the preview: nothing sends this message.
const previewSetupCode = (fullName: string): string =>
  fullName
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .padEnd(4, "X")
    .slice(0, 4);

type Props = {
  churchName: string;
  currentSecretaryName: string;
  onCancel: () => void;
};

const ChangeSecretaryDialog = ({ churchName, currentSecretaryName, onCancel }: Props) => {
  const [fullName, setFullName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");

  return (
    <Dialog
      titleId="change-secretary-title"
      title="Change the Secretary"
      footer={
        <>
          <SecondaryButton onClick={onCancel}>Not yet</SecondaryButton>
          <PrimaryButton disabled>
            Send login to new Secretary
          </PrimaryButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="New Secretary, full name"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          placeholder="e.g. Grace Adekunle"
        />
        <Field
          label="WhatsApp number"
          prefix="NG +234"
          value={whatsappNumber}
          onChange={(event) => setWhatsappNumber(event.target.value)}
          inputMode="tel"
          placeholder="806 431 7720"
        />
      </div>

      <div className="mt-5 rounded-owner-card bg-owner-sunken p-4">
        <div className="text-owner-ink text-body font-semibold">What happens</div>
        <p className="mt-1.5 text-owner-ink-3 text-secondary">
          The new Secretary gets this on WhatsApp from the Church Operations number, telling her
          about {churchName}.
        </p>

        {fullName.trim() ? (
          <div className="mt-3">
            <WhatsAppPreview
              body={`Hello, you've been added as Church Secretary for ${churchName}. Tap the link to set up your account: churchops.app/s/${previewSetupCode(fullName)}`}
              time="now"
            />
          </div>
        ) : null}

        <p className="mt-3 text-owner-ink-3 text-secondary">
          {currentSecretaryName} stops being Secretary and is told on WhatsApp. Her account and any
          other roles she has stay as they are.
        </p>
      </div>

      <p className="mt-4 text-owner-ink-3 text-secondary">{LOGIN_NOT_CONNECTED}</p>
    </Dialog>
  );
};

export default ChangeSecretaryDialog;
