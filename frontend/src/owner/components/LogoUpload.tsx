/*
  The logo field on O2 and O4c: an avatar preview — the uploaded image, or
  initials until there is one — beside a file picker.

  O4c is a deliberate departure from the mockup here. The frame draws every
  church with no logo and says so ("No logo yet, so the initials are
  used."), because Foursquare TBC's real crest didn't exist when the design
  export shipped. It exists now (frontend/src/owner/assets), so a church
  that already has a logo must show it and offer to replace it, never the
  mockup's "no logo yet" sentence.
*/

import { useRef } from "react";
import { SecondaryButton } from "@/owner/components/Buttons";

type Props = {
  initials: string;
  previewUrl?: string | null;
  onFileSelected: (file: File) => void;
};

const LogoUpload = ({ initials, previewUrl, onFileSelected }: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="font-semibold text-owner-ink text-secondary">Logo</span>
        <span className="text-owner-ink-3 text-secondary">Optional</span>
      </div>

      <div className="flex items-center gap-3.5 rounded-[10px] border border-dashed border-owner-line-2 bg-owner-field p-3.5">
        <span className="flex size-12 flex-none items-center justify-center overflow-hidden rounded-full bg-owner-sunken text-body font-semibold text-owner-ink-2 shadow-[inset_0_0_0_1px_var(--color-owner-line-2)]">
          {previewUrl ? (
            <img src={previewUrl} alt="" className="size-full object-contain p-1" />
          ) : (
            initials
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="text-owner-ink text-body font-semibold">
            {previewUrl ? "Replace logo" : "Upload logo"}
          </div>
          <p className="text-owner-ink-3 text-secondary">
            {previewUrl
              ? "PNG or JPG, 256 px or larger."
              : "PNG or JPG, 256 px or larger. Until then, the initials are used."}
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFileSelected(file);
            event.target.value = "";
          }}
        />
        <SecondaryButton type="button" className="flex-none" onClick={() => inputRef.current?.click()}>
          Choose file
        </SecondaryButton>
      </div>
    </div>
  );
};

export default LogoUpload;
