import { ChurchStatus, UserStatus } from "../src/generated/prisma/enums";

/*
  The one definition of the `Session` row a prisma fake hands `authenticate`.

  WHY THIS FILE EXISTS. `authenticate` reads the session, the account's status
  and the church's status in a single `prisma.session.findUnique`. Two suites —
  tests/mountedRoutes.test.ts and tests/offeringScopingAndRefusals.test.ts —
  run with no database at all and stand a recorder in prisma's place, so each
  of them had to restate the shape of that one `select` by hand. On 2026-12-28
  the query was widened by one line, in one production file with one call site,
  and 93 cases in those two suites failed — not because the server was coupled
  to anything, but because the shape of that row was written down twice. It is
  written down here now, once. Widening the query again is one edit.

  This is the `session.findUnique` half of what tests/sessionFixtures.ts does
  for token signing: that file is for suites with a real database, where a real
  row is created and its id signed; this one is for suites with none.

  NOTHING HERE IS A BYPASS. It returns a live session belonging to a live
  account in a live church, and that is the only thing it returns. There is no
  option to hand back a revoked, expired, disabled or suspended one, and no
  option to make `authenticate` skip the check — a fake that could decide a
  refusal would be asserting the fake's logic rather than the server's. Every
  one of those refusals is proved against real rows, in
  tests/sessionRevocation.test.ts and tests/offeringsChurchIsolation.test.ts.
  If a case in a database-free suite ever seems to need a dead session, it
  belongs in one of those two files instead.
*/

/// Matches `authenticate`'s `select` exactly. If that select grows a field,
/// this type and `liveSessionRowFor` below are the two lines that change.
export type FakeSessionRow = {
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date;
  user: { status: UserStatus; church: { status: ChurchStatus } };
};

/// The access token's lifetime, so an unexpired row reads as "not yet expired"
/// rather than as arithmetic on `Date.now()`.
const FIFTEEN_MINUTES = 15 * 60 * 1000;

/*
  A live session for this account, in a live church.

  The account id is the caller's because `authenticate` refuses a session whose
  `userId` is not the token's `sub`. Each suite derives it its own way — one
  carries it in the session id, the other has a single account — so it is a
  parameter here and the suites keep their own recorders and their own id
  schemes. Only the row's shape is shared.

  The statuses come from the generated enums rather than the strings "ACTIVE",
  so renaming a member is a compile error here instead of a silent 401
  everywhere.
*/
export function liveSessionRowFor(userId: string): FakeSessionRow {
  return {
    userId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + FIFTEEN_MINUTES),
    user: { status: UserStatus.ACTIVE, church: { status: ChurchStatus.ACTIVE } },
  };
}
