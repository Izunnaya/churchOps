import type { NextFunction, Request, Response } from "express";
import prisma from "../lib/prisma";
import { verifyAccessToken } from "../lib/auth";
import { unauthorized } from "../lib/errors";
import { ChurchStatus, UserStatus } from "../generated/prisma/enums";

/*
  Who are you — and are the session, the account and the church you are
  holding still live?

  The second half is here, on the gate every authenticated church route
  passes, rather than in `scopeToChurch`, which only the church-scoped routers
  mount. `/auth/me` and `/auth/change-password` deliberately skip scoping, and
  a route added later could skip it too; if the check lived there, signing out
  would leave those routes answering a token the person believed they had
  ended (CONVENTIONS section 6). The operator surface puts its own session check on the
  middleware that guards its whole router for exactly this reason.

  The cost, accepted by Michael on 2026-12-28: a scoped route now makes this
  lookup as well as the account read `scopeToChurch` already makes. It is one
  indexed lookup by primary key, and it buys a guard that cannot be bypassed
  by mounting a route without `scopeToChurch`.

  One refusal for all of it. A missing header is "You are not signed in."; a
  token that is malformed, wrongly signed, expired, minted before the session claim and so
  carrying no session claim, or naming a session that has been signed out, has
  aged out or never existed is "Your session has expired." So is a session
  whose account has been disabled or whose church is no longer active. A
  caller cannot tell a revoked session, a switched-off account or a forged
  token apart, which is the point: the holder of a lifted token learns only
  that it is dead.
*/
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(unauthorized());

  const sessionOver = unauthorized("Your session has expired. Please sign in again.");

  let token;
  try {
    token = verifyAccessToken(header.slice(7));
  } catch {
    return next(sessionOver);
  }

  const session = await prisma.session.findUnique({
    where: { id: token.sessionId },
    select: {
      userId: true,
      revokedAt: true,
      expiresAt: true,
      user: { select: { status: true, church: { select: { status: true } } } },
    },
  });

  /*
    One query, one refusal.

    `userId` is checked as well, so a token can only ever present a session
    belonging to the account it names. The token is signed, so the two cannot
    disagree today; this costs nothing and keeps that true if they ever can.

    The account and its church are read on the same row because `/auth/me` and
    `/auth/change-password` carry this middleware alone and never reach
    `scopeToChurch`. A Treasurer set to DISABLED in the database, or whose
    church is moved off ACTIVE, has nothing revoking her `Session` row, so
    without this she could still read her own contact details and roles back
    and change her password for the rest of the access token's fifteen minutes.

    This does not replace `scopeToChurch`'s own account read, and must not be
    taken as licence to delete it. That file owns a different job: it reads the
    roles the database holds now and puts them on the request in place of the
    token's, and it refuses an account whose church is no longer the one the
    token was signed for. This file owns liveness only — is there still a live
    session, a live account and a live church — for every authenticated route,
    including the ones that are never scoped (CONVENTIONS section 6).

    A disabled account, a church that is not active, a session that was signed
    out, one that aged out, a session id naming nothing and a forged token all
    answer with `sessionOver`, byte for byte. Nothing here may let a caller
    work out which of them it was.
  */
  if (
    !session ||
    session.userId !== token.sub ||
    session.revokedAt ||
    session.expiresAt < new Date() ||
    session.user.status !== UserStatus.ACTIVE ||
    session.user.church.status !== ChurchStatus.ACTIVE
  ) {
    return next(sessionOver);
  }

  req.user = token;
  next();
}
