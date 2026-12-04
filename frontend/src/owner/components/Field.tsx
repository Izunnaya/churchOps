/*
  One labelled input, with its hint and its error.

  Separate from the church-facing forms on purpose. Those are built to the old
  scale and are being rebuilt; sharing a field component now would mean
  changing both screens every time either one moves. This one follows the kit:
  a 14px label, a 16px value, a 54px box, and the hint under it rather than
  beside it, because on a phone there is no beside.

  The error replaces the hint rather than joining it. Two lines of grey
  guidance under a red message is how a field ends up saying three things and
  being read as none.
*/

import type { InputHTMLAttributes, ReactNode } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /// Shown under the field until something is wrong with it.
  hint?: ReactNode;
  error?: string;
  /// A fixed part of the value the person does not type, like a country code.
  prefix?: string;
  optional?: boolean;
};

const Field = ({ label, hint, error, prefix, optional, id, ...input }: Props) => {
  const fieldId = id ?? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const describedBy = `${fieldId}-note`;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={fieldId} className="text-secondary font-semibold text-ink">
          {label}
        </label>
        {optional ? <span className="text-secondary text-ink-3">Optional</span> : null}
      </div>

      <div
        className={`mt-1.5 flex min-h-field items-center gap-1.5 rounded-lg border-control bg-surface px-3.5 ${
          error ? "border-accent-red" : "border-line-3"
        }`}
      >
        {prefix ? <span className="flex-none text-input text-ink-3">{prefix}</span> : null}
        <input
          id={fieldId}
          aria-describedby={hint || error ? describedBy : undefined}
          aria-invalid={error ? true : undefined}
          className="min-w-0 flex-1 bg-transparent text-input text-ink outline-none"
          {...input}
        />
      </div>

      {error ? (
        <p id={describedBy} className="mt-1.5 text-secondary text-accent-red">
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy} className="mt-1.5 text-secondary text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
};

export default Field;
