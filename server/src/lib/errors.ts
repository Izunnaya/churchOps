export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, message, "BAD_REQUEST", details);

export const unauthorized = (message = "You are not signed in.") =>
  new AppError(401, message, "UNAUTHORIZED");

export const forbidden = (message = "You do not have access to that.") =>
  new AppError(403, message, "FORBIDDEN");

/*
  One sentence for every absent thing, and it takes no arguments on purpose.

  The path the caller asked for is attacker-chosen and the client renders this
  message verbatim, so reflecting anything back would let a link write a
  sentence of its own choosing inside the app's error panel. Naming the kind of
  record is the same mistake one step in: "That offering could not be found" at
  an id in another church confirms an offering is what lives there.

  `notFoundHandler` answers an unmatched route with this same constant, so an
  unmatched route, a missing row, a row in another church and a row this caller
  may not touch are byte-identical — state U1.
*/
export const NOT_FOUND_MESSAGE = "We could not find what you were looking for.";

/*
  Reach for this whenever a specific id was looked up: the row is missing, the
  row belongs to another church, or this caller may not touch that particular
  row. All three are 404, because a 403 on a foreign row confirms the row
  exists, and confirming existence is the leak (Build Spec 16.4).

  `forbidden` stays for the refusals that name no row: a route-level role check
  (`authorize()`), where every id gets the same answer and nothing is confirmed,
  and `scopeToChurch`'s suspended-church refusal, which is state R1 and has its
  own copy.
*/
export const notFound = () => new AppError(404, NOT_FOUND_MESSAGE, "NOT_FOUND");

export const conflict = (message: string, details?: unknown) =>
  new AppError(409, message, "CONFLICT", details);

/*
  Prisma's unique-constraint failure, P2002.

  It exists because "check for a duplicate, then insert" is two statements, and
  two taps 200ms apart both pass the check. The database is the only thing that
  can refuse the second, and when it does the route has to answer with the 409
  it already wrote for the duplicate it was expecting — not the 500
  `errorHandler` gives any error it cannot classify. A treasurer double-tapping
  "Start offering" on a slow connection is exactly the case that 409 exists
  for, and it was the one case that missed it.

  Recognised structurally rather than by importing the generated client here:
  `clientErrorStatus` in errorHandler already reads foreign error shapes this
  way, and "P2002" is Prisma's documented contract. `field` narrows it to the
  index the caller means — Prisma names the columns in `meta.target` — so an
  unrelated unique violation is never reported as the wrong duplicate.
*/
export function isUniqueViolation(error: unknown, field: string): boolean {
  if (typeof error !== "object" || error === null) return false;

  const candidate = error as { code?: unknown; meta?: { target?: unknown } };
  if (candidate.code !== "P2002") return false;

  const target = candidate.meta?.target;
  if (typeof target === "string") return target.includes(field);
  return Array.isArray(target) && target.some((column) => column === field);
}
