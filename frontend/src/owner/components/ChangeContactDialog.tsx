/*
  O3c — Change the Meta admin contact. The same component O4 opens for a
  live church, because changing who holds Meta admin access is the same
  operation whether the church is still onboarding or already live.
*/

import { useState } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import Field from "@/owner/components/Field";
import { firstName } from "@/owner/store";
import type { MetaAdminContact } from "@/owner/types";

type Props = {
  churchName: string;
  current: MetaAdminContact;
  onCancel: () => void;
  onSave: (contact: MetaAdminContact, emailInstructions: boolean) => void;
};

const ChangeContactDialog = ({ churchName, current, onCancel, onSave }: Props) => {
  const [fullName, setFullName] = useState(current.fullName);
  const [email, setEmail] = useState(current.email);
  const [phone, setPhone] = useState(current.phone);
  const [emailInstructions, setEmailInstructions] = useState(true);

  return (
    <Dialog
      titleId="change-contact-title"
      title="Change the Meta admin contact"
      footer={
        <>
          <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
          <PrimaryButton
            onClick={() => onSave({ fullName, email, phone }, emailInstructions)}
            disabled={!fullName.trim() || !email.trim()}
          >
            Save contact
          </PrimaryButton>
        </>
      }
    >
      <p className="text-owner-ink-3 text-secondary">
        The new person needs admin access to {churchName}&rsquo;s Meta business account.
      </p>

      <div className="mt-5 flex flex-col gap-4">
        <Field
          label="Full name"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          placeholder="e.g. Deacon Chidi Nwosu"
        />
        <Field label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <Field
          label="Own phone"
          prefix="NG +234"
          optional
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </div>

      <label className="mt-4.5 flex cursor-pointer items-center gap-2.5 text-owner-ink text-body">
        <input
          type="checkbox"
          checked={emailInstructions}
          onChange={(event) => setEmailInstructions(event.target.checked)}
          className="size-5 accent-owner-accent-blue"
        />
        Email them the setup instructions now
      </label>
      <p className="mt-3 text-owner-ink-3 text-secondary">
        {firstName(current.fullName)} stops getting reminders.
      </p>
    </Dialog>
  );
};

export default ChangeContactDialog;
