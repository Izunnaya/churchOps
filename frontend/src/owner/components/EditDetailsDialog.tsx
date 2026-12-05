/*
  O4c — edit church details, and the fork into O4d. The WhatsApp number,
  people and AI help are changed on O4 itself and deliberately left out
  here; Sunday services belong to the Secretary. A changed name doesn't
  save straight away like the rest of the form — it waits for Meta, so the
  button's own label says what pressing it is about to start.
*/

import { useState } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import Field from "@/owner/components/Field";
import type { EditableChurchDetails } from "@/owner/store";

type Props = {
  current: EditableChurchDetails;
  onCancel: () => void;
  onSave: (details: EditableChurchDetails) => void;
};

const EditDetailsDialog = ({ current, onCancel, onSave }: Props) => {
  const [name, setName] = useState(current.name);
  const [shortName, setShortName] = useState(current.shortName);
  const [cityState, setCityState] = useState(current.cityState);
  const [logoName, setLogoName] = useState(current.logoName ?? "");

  const renaming = name.trim() !== current.name.trim() && name.trim().length > 0;

  return (
    <Dialog
      titleId="edit-details-title"
      title="Edit church details"
      footer={
        <>
          <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
          <PrimaryButton onClick={() => onSave({ name, shortName, cityState, logoName: logoName || undefined })}>
            {renaming ? "Save and send to Meta" : "Save changes"}
          </PrimaryButton>
        </>
      }
    >
      <p className="text-owner-ink-3 text-secondary">
        WhatsApp number, people and AI help are changed on the church page.
      </p>

      <div className="mt-5 flex flex-col gap-4">
        <Field label="Church name" value={name} onChange={(event) => setName(event.target.value)} />
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Short name"
            optional
            value={shortName}
            onChange={(event) => setShortName(event.target.value)}
          />
          <Field
            label="City and state"
            value={cityState}
            onChange={(event) => setCityState(event.target.value)}
          />
        </div>
        <Field
          label="Logo"
          optional
          value={logoName}
          onChange={(event) => setLogoName(event.target.value)}
          hint="Without one, the church's initials are used."
        />
      </div>

      {renaming ? (
        <p className="mt-4 rounded-owner-card bg-owner-state-act-bg p-3.5 text-owner-state-act-ink text-secondary">
          Meta has to approve the new name. Messages keep using the old name until it does.
        </p>
      ) : null}
    </Dialog>
  );
};

export default EditDetailsDialog;
