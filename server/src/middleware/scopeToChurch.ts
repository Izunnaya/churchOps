import type { NextFunction, Request, Response } from "express";
import prisma from "../lib/prisma";
import { forbidden, unauthorized } from "../lib/errors";
import { ChurchStatus, UserStatus } from "../generated/prisma/enums";

/// The caller's church comes from the signed session and nothing else. No route
/// takes a church as a parameter and no controller reads one from a body, query
/// or header, so a client cannot choose which church it acts on.
///
/// It also re-reads the account itself, not only the church, and replaces the
/// roles on the request with the ones the database holds now (finding F-21).
/// A signed token is a 15-minute snapshot: without this, for up to
/// ACCESS_TOKEN_TTL after a church revokes its Senior Pastor his held token
/// still passes `authenticate`, still passes here, still satisfies
/// `authorize(Role.PASTOR)`, and `POST /offerings/:id/approve` writes an
/// AuditEvent naming a revoked account as that week's approver. One query
/// answers all of it, so the check costs nothing beyond what was already
/// being read.
///
/// Whether the session itself is still live — not signed out, not aged out —
/// is `authenticate`'s, not this file's: it guards every authenticated route
/// and this one guards only the scoped routers (CONVENTIONS section 6).
///
/// Runs after `authenticate`, because it reads the verified token.
export async function scopeToChurch(req: Request, _res: Response, next: NextFunction) {
  const session = req.user;
  if (!session?.churchId) return next(unauthorized());

  const account = await prisma.user.findUnique({
    where: { id: session.sub },
    select: {
      id: true,
      churchId: true,
      status: true,
      church: { select: { id: true, status: true } },
      roles: { select: { role: true, departmentId: true } },
    },
  });

  /*
    Four ways to lose access, and all four answer the same.

    The account is gone or disabled; the church is removed, suspended or
    closed; or the account's church is no longer the one the token was signed
    for. The wording never says which, and never names the church: state R1,
    whose copy the brief fixes as this sentence.
  */
  if (
    !account ||
    account.status !== UserStatus.ACTIVE ||
    account.churchId !== session.churchId ||
    account.church.status !== ChurchStatus.ACTIVE
  ) {
    return next(forbidden("Your access has changed."));
  }

  // The roles `authorize` and `hasRole` read from here on are the database's,
  // not the token's. A role removed a minute ago is gone a minute ago.
  req.user = {
    ...session,
    roles: account.roles.map((grant) => grant.role),
    departmentIds: account.roles
      .map((grant) => grant.departmentId)
      .filter((departmentId): departmentId is string => Boolean(departmentId)),
  };

  req.churchId = account.churchId;
  next();
}

/// Narrows the optional request field at the point of use, so a controller that
/// forgets the middleware fails loudly instead of writing rows with no church.
export function churchOf(req: Request): string {
  if (!req.churchId) {
    throw unauthorized();
  }
  return req.churchId;
}
