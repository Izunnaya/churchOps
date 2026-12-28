import { signAccessToken, type AccessTokenPayload } from "../src/lib/auth";
import { signOwnerAccessToken } from "../src/lib/ownerAuth";
import { prisma } from "../src/lib/prisma";

/*
  Signing a token for a test, after the session claim.

  Both access tokens now carry a required `sessionId`, and both verification
  functions refuse a token that has none — so a hand-signed token naming no
  session is not "a token the middleware happens to reject", it is not a token
  at all. Every fixture that used to sign one therefore has to create the row
  the real sign-in would have created, and sign its id.

  One file rather than the same six lines in six suites, because the thing
  being set up is the same thing on both surfaces: a `Session` for a church
  account, a `PlatformOperatorSession` for an operator, each live unless the
  case is about it not being.

  NOTHING HERE MAY GROW A BYPASS. These helpers create real rows and sign real
  ids. If a test ever needs a token the session check refuses, it asks for that
  explicitly — `revoked()`, `expired()`, or a session id that names nothing —
  and the refusal is the assertion. There is no option that skips the check,
  and adding one would make every case in every suite above prove nothing.
*/

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/// The two states a live session is not in, named so a case reads as what it
/// is testing rather than as arithmetic on `Date.now()`.
export const sessionStates = {
  live: () => ({ expiresAt: new Date(Date.now() + FIFTEEN_MINUTES), revokedAt: null }),
  revoked: () => ({ expiresAt: new Date(Date.now() + FIFTEEN_MINUTES), revokedAt: new Date() }),
  expired: () => ({ expiresAt: new Date(Date.now() - FIFTEEN_MINUTES), revokedAt: null }),
};

type SessionState = { expiresAt: Date; revokedAt: Date | null };

/// A refresh token is unique platform-wide, and a suite can build dozens of
/// sessions, so each one gets its own value. It is never presented to an
/// endpoint from here; `/refresh` cases sign in for real.
let refreshTokenCounter = 0;
const unusedRefreshToken = () => `test-refresh-${process.pid}-${++refreshTokenCounter}`;

/// Creates the `Session` row a church sign-in would have created, and returns
/// its id for signing into a token.
export async function createChurchSession(
  userId: string,
  state: SessionState = sessionStates.live(),
): Promise<string> {
  const session = await prisma.session.create({
    data: {
      userId,
      refreshToken: unusedRefreshToken(),
      expiresAt: state.expiresAt,
      revokedAt: state.revokedAt,
    },
  });
  return session.id;
}

/// The operator half of the same thing.
export async function createOperatorSession(
  operatorId: string,
  state: SessionState = sessionStates.live(),
): Promise<string> {
  const session = await prisma.platformOperatorSession.create({
    data: {
      operatorId,
      refreshToken: unusedRefreshToken(),
      expiresAt: state.expiresAt,
      revokedAt: state.revokedAt,
    },
  });
  return session.id;
}

/// Creates a session for this account and signs a church access token naming
/// it. The claims are the caller's, exactly as before; only the session is new.
export async function signChurchTokenWithSession(
  claims: Omit<AccessTokenPayload, "sessionId">,
  state: SessionState = sessionStates.live(),
): Promise<string> {
  const sessionId = await createChurchSession(claims.sub, state);
  return signAccessToken({ ...claims, sessionId });
}

/// The operator half. `signOwnerAccessToken` takes the two ids directly, so
/// this only saves the suites the session row.
export async function signOperatorTokenWithSession(
  operatorId: string,
  state: SessionState = sessionStates.live(),
): Promise<string> {
  const sessionId = await createOperatorSession(operatorId, state);
  return signOwnerAccessToken(operatorId, sessionId);
}

/*
  A session id that is syntactically fine and names no row.

  Used where the case is "the token names a session that does not exist" — a
  session deleted under a held token, or a claim invented by somebody who
  worked out that one is wanted. It is a cuid-shaped string rather than a
  random one so it cannot collide with a real id the database generated.
*/
export const SESSION_ID_THAT_NAMES_NOTHING = "clzzzzzzzzzzzzzzzzzzzzzzz";
