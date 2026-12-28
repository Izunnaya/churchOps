/*
  The owner's three button shapes and its link. Every owner screen uses
  exactly these, which is the mechanical half of "one primary button per
  screen" — the other half is a screen not reaching for a second one.

  All three give slightly under a press. `owner-press` is only the hook
  reduced motion switches off; the scale itself is here.

  **Disabled looks the same wherever it happens.** It is here rather than on the
  call sites because an owner reads these screens side by side: a dimmed button
  on one and a full-strength one that does nothing on another is two answers to
  the same state, and the second is the one somebody presses twice. The next
  disabled control inherits it by being one of these four.
*/

import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

/// Colour and shadow move at 150ms, the press at 160ms on the design's own
/// ease-out — the same line every button in the canvas carries.
const PRESS =
  "owner-press transition-[background-color,border-color,box-shadow,color,transform] duration-150 ease-out active:scale-[0.97] active:duration-[160ms]";

/// The three solid shapes dim and stop pressing. `index.css` already withholds
/// the pointer cursor from a disabled button, so nothing here repeats it.
const DISABLED = "disabled:opacity-55 disabled:active:scale-100";

export const PrimaryButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex h-owner-control flex-none items-center justify-center gap-2 rounded-owner-control bg-owner-button px-4.5 text-button text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(16,18,24,0.22)] hover:bg-owner-button-hover ${PRESS} ${DISABLED} ${className}`}
    {...props}
  />
);

export const SecondaryButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex h-owner-control flex-none items-center justify-center gap-2 rounded-owner-control border border-owner-line-2 bg-owner-surface px-4.5 text-button text-owner-ink shadow-owner-lift hover:border-owner-ink-4 ${PRESS} ${DISABLED} ${className}`}
    {...props}
  />
);

export const DangerButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex h-owner-control flex-none items-center justify-center gap-2 rounded-owner-control border border-owner-line-red bg-owner-surface px-4.5 text-button text-owner-accent-red hover:bg-owner-state-problem-bg ${PRESS} ${DISABLED} ${className}`}
    {...props}
  />
);

/// A link has no fill to dim, so disabled takes it to the faintest ink and
/// drops its hover with it.
export const LinkButton = ({ className = "", ...props }: ButtonProps) => (
  <button
    type="button"
    className={`inline-flex min-h-owner-touch flex-none items-center gap-1.5 text-button text-owner-accent-blue transition-colors duration-150 hover:text-owner-accent-blue-dark disabled:text-owner-ink-4 disabled:hover:text-owner-ink-4 ${className}`}
    {...props}
  />
);
