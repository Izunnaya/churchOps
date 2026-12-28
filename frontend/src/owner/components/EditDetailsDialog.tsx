/*
  O4c — edit church details. The name, the short name and the city, which are
  the three the server will change; people and AI help are changed on O4
  itself, and Sunday services belong to the Secretary.

  **The fork into O4d is gone (DEC-28).** A rename only had to wait for Meta
  because the church's name was registered against the church's own WhatsApp
  number, and there is no such number any more. So the button says "Save
  changes" whatever changed, and nothing on this screen promises an approval
  that nobody is waiting for.

  **The logo is a local preview and goes no further.** `PATCH
  /api/owner/churches/:id` takes a name, a short name and a city; there is no
  upload endpoint and `Church.logoFileId` is null on every row. Choosing a file
  here shows it, and the page writes it into the browser's own copy of the
  church so this device keeps showing it — but no server ever receives it and
  another device will not see it. Out of scope by instruction, and recorded
  here because "appears saved, isn't" is exactly the shape the rest of this
  change removes.
*/

import { useState } from "react";
import type { ChangeEvent } from "react";
import Dialog from "@/owner/components/Dialog";
import { PrimaryButton, SecondaryButton } from "@/owner/components/Buttons";
import Field from "@/owner/components/Field";
import LogoUpload from "@/owner/components/LogoUpload";
import { churchInitials } from "@/owner/store";
import type { EditableChurchDetails } from "@/owner/store";

type Props = {
  current: EditableChurchDetails;
  /// While the save is in flight. The dialog stays open and the fields stay
  /// as typed, so a failure has something to come back to.
  isSaving?: boolean;
  /// One sentence, already turned into words a person can read. Never an
  /// error object and never a code.
  errorMessage?: string;
  /// The server's own message for a single field, keyed by the field it
  /// belongs to. Shown against that input, so "check the highlighted fields"
  /// has something highlighted to point at.
  fieldErrors?: { name?: string; shortName?: string; cityState?: string };
  onCancel: () => void;
  onSave: (details: EditableChurchDetails) => void;
};

/*
  The server's own sentences, not a second set of words for the same rule.
  `updateChurchSchema` answers an empty name with the first and an empty city
  with the second, so saying anything else here would be the two sides
  disagreeing about one rule in front of the operator. If the schema's wording
  changes, change it here too — there is no way to import a server string into
  the browser bundle, and a shared copy module for two sentences is the
  abstraction CONVENTIONS section 1 forbids.
*/
const NAME_REQUIRED = "Give the church its name";
const CITY_REQUIRED = "Say where the church is";

const EditDetailsDialog = ({
  current,
  isSaving,
  errorMessage,
  fieldErrors,
  onCancel,
  onSave,
}: Props) => {
  const [name, setName] = useState(current.name);
  const [shortName, setShortName] = useState(current.shortName);
  const [cityState, setCityState] = useState(current.cityState);
  const [logoName, setLogoName] = useState(current.logoName ?? "");
  const [logoUrl, setLogoUrl] = useState(current.logoUrl);

  /*
    The server refuses a church with no name and, since 28 December, one with
    no city either — a city can be changed but not emptied, so edit agrees with
    Add a church, where it is required. The button holds both back rather than
    sending a body it knows will come back refused. The field says why in the
    server's own words; the message explains the held-back button rather than
    replacing it.
  */
  const canSave = name.trim().length > 0 && cityState.trim().length > 0 && !isSaving;

  /*
    Which of the two required fields the operator has actually typed in.

    The dialog opens on a church that already has a name and a city, so there
    is nothing to complain about until somebody takes one away — and a form
    that opens pre-filled and already red is telling a person off for opening
    it. So a message appears only once that field has been edited and is empty.
    Editing is per field: emptying the city says nothing about the name.
  */
  const [editedFields, setEditedFields] = useState({ name: false, cityState: false });

  const editField =
    (field: "name" | "cityState", setValue: (value: string) => void) =>
    (event: ChangeEvent<HTMLInputElement>) => {
      setEditedFields((edited) => (edited[field] ? edited : { ...edited, [field]: true }));
      setValue(event.target.value);
    };

  /*
    One slot, one message. The client's sentence wins while it applies, because
    it describes the value in the box now and the server's describes the body of
    an earlier save — which, for an emptied field, was never sent. The two
    cannot contradict each other: these are the server's own sentences, and the
    only state that raises one client-side is the state the schema answers with
    the same words.
  */
  const nameError = editedFields.name && name.trim().length === 0 ? NAME_REQUIRED : fieldErrors?.name;
  const cityStateError =
    editedFields.cityState && cityState.trim().length === 0 ? CITY_REQUIRED : fieldErrors?.cityState;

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
          <SecondaryButton onClick={onCancel} disabled={isSaving}>
            Cancel
          </SecondaryButton>
          <PrimaryButton
            onClick={() => onSave({ name, shortName, cityState, logoName: logoName || undefined, logoUrl })}
            disabled={!canSave}
          >
            {isSaving ? "Saving…" : "Save changes"}
          </PrimaryButton>
        </>
      }
    >
      <p className="text-owner-ink-3 text-secondary">
        People and AI help are changed on the church page.
      </p>

      <div className="mt-5 flex flex-col gap-4">
        <Field
          label="Church name"
          required
          aria-label="Church name"
          error={nameError}
          value={name}
          onChange={editField("name", setName)}
        />
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Short name"
            optional
            error={fieldErrors?.shortName}
            value={shortName}
            onChange={(event) => setShortName(event.target.value)}
          />
          <Field
            label="City and state"
            required
            aria-label="City and state"
            error={cityStateError}
            value={cityState}
            onChange={editField("cityState", setCityState)}
          />
        </div>
        <LogoUpload
          initials={churchInitials(name || shortName || "?")}
          previewUrl={logoUrl}
          onFileSelected={handleLogoSelected}
        />
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-4 rounded-owner-card bg-owner-state-problem-bg p-3.5 text-owner-state-problem-ink text-secondary"
        >
          {errorMessage}
        </p>
      ) : null}
    </Dialog>
  );
};

export default EditDetailsDialog;
