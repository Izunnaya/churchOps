/*
  Dates as a person reads them.

  This lived at the top of OfferingEntryPage until a second screen needed it —
  the Treasurer's home lists offerings by service date — which is the bar
  CONVENTIONS section 1 sets for moving a helper into lib: real reuse, not an
  anticipated one.

  `en-NG` and not the browser's locale. The figures beside these dates are
  naira and the people reading them are in Lagos; a date that followed whatever
  locale the device happened to carry would put a Sunday service on 10/11/2026
  for one usher and 11/10/2026 for the next, which is the kind of difference
  nobody notices until two people disagree about which Sunday they counted.
*/

const LONG_DATE = new Intl.DateTimeFormat("en-NG", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/// "Sunday, 11 October 2026". The service date and the date a correction was
/// recorded are different dates that happen to share this format.
export const formatLongDate = (isoDate: string): string => LONG_DATE.format(new Date(isoDate));

const SHORT_DATE = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/// "11 Oct 2026", for a list where the weekday is noise and the row is tight.
export const formatShortDate = (isoDate: string): string => SHORT_DATE.format(new Date(isoDate));
