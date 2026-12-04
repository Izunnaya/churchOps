/*
  Kobo to Naira, for display only.

  This is the one place on the client where the unit changes, mirroring
  formatNaira in server/src/lib/money.ts so a figure reads the same in a PDF and
  on a phone. It is deliberately a single function in a single file: a kobo gets
  dropped when the same arithmetic is retyped per screen, and dividing money
  inline is how `parseInt((price / 100).toFixed(2))` ate the minor units in the
  reference repo (CONVENTIONS section 7, bug 6).

  Nothing here parses, rounds or totals anything. The server owns every total.
  The device may compute a provisional subtotal while counting, in whole kobo,
  and label it as provisional until saved.
*/

const KOBO_PER_NAIRA = 100;

/*
  The ceiling every single amount sits under: the largest value a Postgres
  `Int` column holds, in kobo — ₦21,474,836.47.

  Written as the limit itself rather than as the digits 2147483647, because it
  is not a figure anyone chose. It is INT4's maximum, which is what
  `server/src/lib/money.ts` explains and what the `amount` validator in
  offerings.router.ts refuses above. A third hand-typed copy of the digits is
  how this drifted the first time, so there is nothing here to mistype.

  Above it the server refuses the request, so the client refuses the field
  first and says what to do about it. The server stays the authority: this only
  stops a figure leaving the device that the server was always going to send
  back.
*/
export const MAX_AMOUNT_KOBO = 2 ** 31 - 1;

/*
  The shape of an amount a request may carry, mirroring the `amount` and
  `signedAmount` validators in
  server/src/modules/offerings/offerings.router.ts.

  They live here, beside the conversion, because two screens check them — the
  add form's zod schema and the category card's transfer field. Kept as one
  copy on purpose: when it was two, loosening the server's rule meant finding
  both, and missing the card left Save count greyed out on a value the form had
  just accepted. CONVENTIONS section 1.

  The eight-digit bound is the server's, and it is not the ceiling: eight digits
  of naira reach ₦99,999,999, four times what the column holds. The regex
  only stops an arbitrarily long string reaching the parser. The real limit is
  MAX_AMOUNT_KOBO, which is a comparison and not something a regex can express,
  so both checks run — exactly as the server runs its regex and then its
  `withinColumnCeiling` refinement. Use `amountProblem` rather than either
  regex alone.

  The signed variant applies to a revision delta, the one request field allowed
  to be negative. No screen built so far collects one; it is here so the two
  rules cannot be spelled differently when one does.
*/
export const NAIRA_AMOUNT = /^\d{1,8}(\.\d{1,2})?$/;
export const SIGNED_NAIRA_AMOUNT = /^-?\d{1,8}(\.\d{1,2})?$/;

/*
  What a field says when it refuses. Both sentences are the server's own, so a
  figure refused on the device and the same figure refused on the way in read
  identically, and the ceiling in the second is rendered from the constant
  above rather than typed out again.
*/
export const AMOUNT_FORMAT_MESSAGE = "Enter an amount like 3500 or 3500.00";
export const SIGNED_AMOUNT_FORMAT_MESSAGE = "Enter an amount like 3500 or -3500";
export const AMOUNT_TOO_LARGE_MESSAGE = `The most one amount can hold is ${formatNaira(
  MAX_AMOUNT_KOBO,
)}. Record the rest separately.`;

/*
  Null when the field holds an amount a request may carry, otherwise the
  sentence to show beside that field. Never a reason with nothing to do about
  it: a refusal with no message leaves Save greyed out and nobody told why.
*/
export function amountProblem(typed: string): string | null {
  return problemWith(typed, NAIRA_AMOUNT, AMOUNT_FORMAT_MESSAGE);
}

/// The same answer for a revision delta, which may take money off.
export function signedAmountProblem(typed: string): string | null {
  return problemWith(typed, SIGNED_NAIRA_AMOUNT, SIGNED_AMOUNT_FORMAT_MESSAGE);
}

function problemWith(typed: string, shape: RegExp, formatMessage: string): string | null {
  const value = typed.trim();
  if (!shape.test(value)) return formatMessage;

  return Math.abs(amountInputToKobo(value)) <= MAX_AMOUNT_KOBO
    ? null
    : AMOUNT_TOO_LARGE_MESSAGE;
}

/*
  The naira string back to kobo, for the ceiling comparison only — nothing on
  this screen totals anything from it. It mirrors `nairaToKobo` on the server,
  including the padding rule that makes "3500.5" 350050 and not 350005, so the
  comparison is made on the same number the server will make it on.

  Only ever called on a value one of the regexes above has already matched, so
  the parts are digits and the multiplication stays well inside exact integers.
*/
function amountInputToKobo(amount: string): number {
  const [naira, fraction = ""] = amount.replace("-", "").split(".");
  const minorUnits = Number((fraction + "00").slice(0, 2));

  return Number(naira) * KOBO_PER_NAIRA + minorUnits;
}

/*
  A note count becomes money here and nowhere else: a denomination is a naira
  FACE VALUE (which note she is holding), so it takes the same multiplication
  the server applies in categoryCashTotal. Used for the provisional subtotal the
  device shows while counting, which the server then recomputes and replaces.
*/
export function denominationLineKobo(denomination: number, quantity: number): number {
  return denomination * KOBO_PER_NAIRA * Math.max(0, Math.trunc(quantity));
}

/*
  Kobo to the plain naira string a request carries — "2500.75", "2500". No ₦ and
  no grouping, because this feeds an input and then a server validator, and both
  reject a formatted figure.

  Which validator depends on the sign, and the two are not the same rule. A
  zero or positive amount satisfies `NAIRA_AMOUNT` above, the unsigned `amount`
  rule every category field uses. A negative amount comes back as "-2500", which
  that rule refuses by design; the only server field accepting a sign is the
  revision delta, `SIGNED_NAIRA_AMOUNT`. So never feed a negative result to a
  category amount field — the round trip through the server's nairaToKobo is
  exact either way, but the validator in front of it is not.

  Neither rule is the whole contract: both also sit under MAX_AMOUNT_KOBO, so a
  figure from above the ceiling comes back as a string the field will still
  refuse. `amountProblem` is the one answer to "may this be sent".

  A fractional kobo throws, as the server's `kobo()` does, and for the same
  reason: it means decimal arithmetic happened somewhere upstream, and the
  alternative here is emitting "1.0.5", which is not a number at all.
*/
export function koboToAmountInput(amountKobo: number): string {
  if (!Number.isInteger(amountKobo)) {
    throw new Error(`Money must be whole kobo, received ${amountKobo}`);
  }

  const sign = amountKobo < 0 ? "-" : "";
  const magnitude = Math.abs(amountKobo);

  const naira = Math.floor(magnitude / KOBO_PER_NAIRA);
  const minorUnits = magnitude % KOBO_PER_NAIRA;

  return minorUnits === 0
    ? `${sign}${naira}`
    : `${sign}${naira}.${String(minorUnits).padStart(2, "0")}`;
}

/*
  "₦48,300". Whole naira, because the design shows whole naira and tabular
  numerals line the columns up. Kobo appear only when they are not zero, which
  is rare and always worth seeing.

  Render it in an element carrying the `money` utility, or `tabular-nums`.
*/
export function formatNaira(amountKobo: number): string {
  const sign = amountKobo < 0 ? "-" : "";
  const magnitude = Math.abs(amountKobo);

  const naira = Math.floor(magnitude / KOBO_PER_NAIRA);
  const minorUnits = magnitude % KOBO_PER_NAIRA;
  const grouped = naira.toLocaleString("en-NG");

  return minorUnits === 0
    ? `${sign}₦${grouped}`
    : `${sign}₦${grouped}.${String(minorUnits).padStart(2, "0")}`;
}
