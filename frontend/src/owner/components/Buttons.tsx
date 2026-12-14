/*
  The owner's three button shapes and its link. Every owner screen uses
  exactly these, which is the mechanical half of "one primary button per
  screen" — the other half is a screen not reaching for a second one.
*/

import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

export const PrimaryButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex h-owner-control flex-none items-center justify-center gap-2 rounded-owner-control bg-owner-button px-4.5 text-button text-owner-surface shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(16,18,24,0.22)] transition-colors duration-150 hover:bg-owner-button-hover ${className}`}
    {...props}
  />
);

export const SecondaryButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex h-owner-control flex-none items-center justify-center gap-2 rounded-owner-control border border-owner-line-2 bg-owner-surface px-4.5 text-button text-owner-ink shadow-owner-lift transition-colors duration-150 hover:border-owner-ink-4 ${className}`}
    {...props}
  />
);

export const DangerButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex h-owner-control flex-none items-center justify-center gap-2 rounded-owner-control border border-owner-line-red bg-owner-surface px-4.5 text-button text-owner-accent-red transition-colors duration-150 hover:bg-owner-state-problem-bg ${className}`}
    {...props}
  />
);

export const LinkButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex min-h-owner-touch flex-none items-center gap-1.5 text-button text-owner-accent-blue transition-colors duration-150 hover:text-owner-accent-blue-dark ${className}`}
    {...props}
  />
);
