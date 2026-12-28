import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { PlatformOperatorStatus } from "../generated/prisma/enums";
import { generateRefreshToken, refreshTokenExpiry, verifyPassword } from "../lib/auth";
import { signOwnerAccessToken } from "../lib/ownerAuth";
import { unauthorized } from "../lib/errors";

/*
  Sign-in for a platform operator, DEC-14/19 (CONVENTIONS section 6). A
  separate surface from the church `AuthController` on purpose: a
  `PlatformOperator` carries no `churchId`, holds no church role, and is
  reached by its own routes rather than scoped through `scopeToChurch`.

  Scope, per DEC-15, is signing in, staying signed in and "who am I". There is
  no endpoint that creates an operator (see REVIEW-FINDINGS F-17 for the same
  call on church accounts) and nothing here reads platform metadata yet.

  The refresh flow is the church flow, deliberately: a long random token stored
  against the operator, rotated on every use, revoked on sign-out. A second
  design here would be a second set of mistakes, and the access token is
  fifteen minutes on both surfaces for the same reason — an operator who has
  been disabled stops being able to act within that window, not whenever their
  browser next happens to ask.
*/

/// One exported schema per request type, at the top of the controller that
/// uses it (BLUEPRINT section 3).
export const platformLoginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export const platformRefreshSchema = z.object({ refreshToken: z.string().min(1) });

export const platformLogoutSchema = z.object({ refreshToken: z.string().min(1) });

function presentOperator(operator: { id: string; email: string; status: PlatformOperatorStatus }) {
  return { id: operator.id, email: operator.email, status: operator.status };
}

/*
  One place that mints a session, so login and refresh cannot drift apart. The
  user agent is recorded for the same reason the church sessions record it: it
  is the only thing that distinguishes one of an operator's sessions from
  another when one has to be revoked.
*/
async function issueOperatorSession(operatorId: string, userAgent: string | undefined) {
  const refreshToken = generateRefreshToken();

  const session = await prisma.platformOperatorSession.create({
    data: {
      operatorId,
      refreshToken,
      userAgent: userAgent ?? null,
      expiresAt: refreshTokenExpiry(),
    },
  });

  // The access token names the session row that issued it, so signing out of
  // that session ends the access token with it (CONVENTIONS section 6). Refresh comes
  // through here too, and that matters: a refreshed token names the NEW
  // session, which is the one `logout` revokes, so a renewed operator is
  // signed out by the same tap as everyone else.
  return { accessToken: signOwnerAccessToken(operatorId, session.id), refreshToken };
}

export async function login(req: Request, res: Response) {
  const { email, password: plain } = req.body as z.infer<typeof platformLoginSchema>;

  const operator = await prisma.platformOperator.findUnique({ where: { email } });

  // One message for a wrong email, a wrong password and a disabled account,
  // so none of the three can be told apart from the response.
  const invalid = unauthorized("That email or password is not right.");
  if (!operator) throw invalid;
  if (!(await verifyPassword(plain, operator.passwordHash))) throw invalid;
  if (operator.status === PlatformOperatorStatus.DISABLED) throw invalid;

  const session = await issueOperatorSession(operator.id, req.headers["user-agent"]);

  res.json({
    data: {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      operator: presentOperator(operator),
    },
  });
}

export async function refresh(req: Request, res: Response) {
  const { refreshToken } = req.body as z.infer<typeof platformRefreshSchema>;

  const session = await prisma.platformOperatorSession.findUnique({
    where: { refreshToken },
    include: { operator: true },
  });

  /*
    One refusal for an unknown token, a revoked one, an expired one and a
    disabled operator. A caller holding a dead token learns only that it is
    dead, which is all they need to know to sign in again — and an operator
    who was disabled a minute ago cannot tell that from a token that simply
    aged out.
  */
  const expired = unauthorized("Your session has expired. Please sign in again.");
  if (!session || session.revokedAt || session.expiresAt < new Date()) throw expired;
  if (session.operator.status === PlatformOperatorStatus.DISABLED) throw expired;

  // Rotate: the presented token is retired as the new one is issued, so a
  // stolen refresh token is good for one use and its theft shows up as the
  // real session being signed out.
  await prisma.platformOperatorSession.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });

  const next = await issueOperatorSession(session.operatorId, req.headers["user-agent"]);

  res.json({
    data: {
      accessToken: next.accessToken,
      refreshToken: next.refreshToken,
      operator: presentOperator(session.operator),
    },
  });
}

/*
  Revoking by token rather than by operator, and with updateMany rather than
  update, so signing out of one browser does not sign the operator out of
  another and an already-dead token answers 204 rather than 404. There is
  nothing for a caller to learn from the difference.
*/
export async function logout(req: Request, res: Response) {
  await prisma.platformOperatorSession.updateMany({
    where: { refreshToken: (req.body as z.infer<typeof platformLogoutSchema>).refreshToken },
    data: { revokedAt: new Date() },
  });

  res.status(204).send();
}

export async function me(req: Request, res: Response) {
  const operator = await prisma.platformOperator.findUnique({
    where: { id: req.operator!.sub },
  });

  // `authenticateOwner` already refused a disabled operator, a revoked session
  // and an expired one before this handler ran, so this branch is now reachable
  // only if the account is disabled between that query and this one. Kept as
  // defence in depth, and answering with the bare refusal every other failure
  // on this surface gives: it was the one message left that varied with
  // account state.
  if (!operator || operator.status === PlatformOperatorStatus.DISABLED) {
    throw unauthorized();
  }

  res.json({ data: presentOperator(operator) });
}
