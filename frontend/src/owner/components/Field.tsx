/*
  One labelled input, with its hint and its error.

  Follows the kit: a 14px label, a 16px value, a 48px box, and the hint under
  it rather than beside it, because on a phone there is no beside.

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

const Field = ({ label, hint, error, prefix, optional, id, className, ...input }: Props) => {
  const fieldId = id ?? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const describedBy = `${fieldId}-note`;

  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={fieldId} className="font-medium text-owner-ink-3 text-secondary">
          {label}
        </label>
        {optional ? <span className="text-owner-ink-3 text-secondary">Optional</span> : null}
      </div>

      <div className="flex gap-2">
        {prefix ? (
          <span className="flex h-owner-field flex-none items-center rounded-owner-control border border-owner-line-2 bg-owner-sidebar px-3 text-owner-ink-3 text-body">
            {prefix}
          </span>
        ) : null}
        <input
          id={fieldId}
          aria-describedby={hint || error ? describedBy : undefined}
          aria-invalid={error ? true : undefined}
          className={`min-w-0 flex-1 rounded-owner-control border bg-owner-field px-3.5 text-owner-ink text-body outline-none transition-colors duration-150 placeholder:text-owner-placeholder hover:border-owner-ink-4 focus:border-owner-accent-blue focus:ring-2 focus:ring-owner-accent-blue/20 ${
            error ? "border-owner-accent-red" : "border-owner-line-2"
          }`}
          style={{ height: "var(--spacing-owner-field)" }}
          {...input}
        />
      </div>

      {error ? (
        <p id={describedBy} className="mt-1.5 text-owner-accent-red text-secondary">
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy} className="mt-1.5 text-owner-ink-3 text-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
};

export default Field;
