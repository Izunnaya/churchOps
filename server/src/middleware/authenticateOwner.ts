import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import prisma from "../lib/prisma";
import { verifyOwnerAccessToken } from "../lib/ownerAuth";
import { unauthorized } from "../lib/errors";
import { PlatformOperatorStatus } from "../generated/prisma/enums";

/*
  The operator equivalent of `authenticate.ts`, kept as its own file rather
  than a branch inside that one: the two must never share a code path that a
  future edit could blur into accepting either token on either side (DEC-14).

  Two refusals, not three. A missing header, a malformed token, a token
  signed with the wrong secret (including a real church access token, which
  fails here for exactly that reason) and a token that parses but is not
  shaped like an operator token all answer with the same message: none of
  them is "a session that existed and has since expired", so that copy would
  be actively misleading for any of them. An EXPIRED operator token is the one
  case that genuinely was a session, so it alone gets the other message —
  the same distinction `authenticate.ts` draws for church tokens.

  It also re-reads the operator row on every request, the way
  `scopeToChurch` re-reads the church account (finding F-21). A signed token
  is a 15-minute snapshot of who the signer was at sign-in: without this
  query, an operator disabled at 10:00 keeps a working token until
  ACCESS_TOKEN_TTL runs out, and inside that window can still
  `PATCH /api/owner/churches/:id` and rename any church on the platform.
  `PlatformAuthController` checks the status at sign-in and at refresh only,
  which are exactly the two moments a held token never reaches again. The
  query lives on the middleware that guards the whole router, not in a
  controller, so a route added later cannot be the one that forgets it — and
  it is one indexed lookup by primary key, which is why it is affordable
  enough to keep. Do not remove it.
*/
export async function authenticateOwner(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const notSignedIn = unauthorized();
  if (!header?.startsWith("Bearer ")) return next(notSignedIn);

  let token;
  try {
    token = verifyOwnerAccessToken(header.slice(7));
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(unauthorized("Your session has expired. Please sign in again."));
    }
    return next(notSignedIn);
  }

  /*
    One round trip answers both questions: is the operator still ACTIVE, and
    does the session this token names still exist, unrevoked and unexpired
    (CONVENTIONS section 6)? The session is filtered by id in the same query rather
    than fetched separately, so the check costs nothing beyond what was
    already being read.

    Without it, signing out left a held access token working for the rest of
    its fifteen minutes: nothing tied a token to the
    `PlatformOperatorSession` row that minted it, so `revokedAt` could not be
    consulted. Now it can, on every request.
  */
  const operator = await prisma.platformOperator.findUnique({
    where: { id: token.sub },
    select: {
      id: true,
      status: true,
      sessions: {
        where: { id: token.sessionId },
        select: { revokedAt: true, expiresAt: true },
      },
    },
  });

  const session = operator?.sessions[0];

  // A deleted operator, a disabled one, a session that was signed out, one
  // that aged out and a session id that names nothing all answer exactly as a
  // forged token and a missing header do. Nothing here may let a caller work
  // out that the account named in the token is a real account that has been
  // switched off, or that its session was genuine until someone ended it.
  if (
    !operator ||
    operator.status !== PlatformOperatorStatus.ACTIVE ||
    !session ||
    session.revokedAt ||
    session.expiresAt < new Date()
  ) {
    return next(notSignedIn);
  }

  req.operator = token;
  next();
}
