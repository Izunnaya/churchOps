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
import LogoUpload from "@/owner/components/LogoUpload";
import { churchInitials } from "@/owner/store";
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
  const [logoUrl, setLogoUrl] = useState(current.logoUrl);

  const renaming = name.trim() !== current.name.trim() && name.trim().length > 0;

  const handleLogoSelected = (file: File) => {
    if (logoUrl) URL.revokeObjectURL(logoUrl);
    setLogoUrl(URL.createObjectURL(file));
    setLogoName(file.name);
  };

  return (
    <Dialog
      titleId="edit-details-title"
      title="Edit church details"
      footer={
        <>
          <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
          <PrimaryButton
            onClick={() => onSave({ name, shortName, cityState, logoName: logoName || undefined, logoUrl })}
          >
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
        <LogoUpload
          initials={churchInitials(name || shortName || "?")}
          previewUrl={logoUrl}
          onFileSelected={handleLogoSelected}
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
