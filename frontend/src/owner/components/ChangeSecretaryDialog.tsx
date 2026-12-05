/*
  O4b — change the Secretary. "What happens" says the two things in plain
  words before the button does them: the new person gets a WhatsApp login
  from the church's own number, and the old one loses only the Secretary
  role.
*/

import { useState } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import Field from "@/owner/components/Field";

type Props = {
  churchName: string;
  currentSecretaryName: string;
  onCancel: () => void;
  onSend: (fullName: string, whatsappNumber: string) => void;
};

const ChangeSecretaryDialog = ({ churchName, currentSecretaryName, onCancel, onSend }: Props) => {
  const [fullName, setFullName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");

  return (
    <Dialog
      titleId="change-secretary-title"
      title="Change the Secretary"
      footer={
        <>
          <SecondaryButton onClick={onCancel}>Not yet</SecondaryButton>
          <PrimaryButton
            onClick={() => onSend(fullName, whatsappNumber)}
            disabled={!fullName.trim() || !whatsappNumber.trim()}
          >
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
          The new Secretary gets a setup link on WhatsApp from {churchName}.
        </p>
        <p className="mt-1 text-owner-ink-3 text-secondary">
          {currentSecretaryName} stops being Secretary and is told on WhatsApp. Her account and any
          other roles she has stay as they are.
        </p>
      </div>
    </Dialog>
  );
};

export default ChangeSecretaryDialog;
