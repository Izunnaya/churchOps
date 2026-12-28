import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { ChurchStatus, Role, UserStatus } from "../generated/prisma/enums";
import {
  generateRefreshToken,
  generateResetToken,
  hashPassword,
  refreshTokenExpiry,
  signAccessToken,
  verifyPassword,
} from "../lib/auth";
import { badRequest, forbidden, notFound, unauthorized } from "../lib/errors";
import { composeFullName } from "../lib/names";

/// Build Spec section 6: five attempts on a verification code.
const MAX_VERIFY_ATTEMPTS = 5;

const password = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(200);

/*
  One exported schema per request type, at the top of the controller that uses
  it (BLUEPRINT section 3).
*/
export const verifyEmailSchema = z.object({
  email: z.email("Enter a valid email address"),
  code: z.string().trim().length(6, "The code is 6 digits"),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username"),
  password: z.string().min(1, "Enter your password"),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export const logoutSchema = z.object({ refreshToken: z.string().min(1) });

export const forgotPasswordSchema = z.object({
  email: z.email("Enter a valid email address"),
});

export const resetPasswordSchema = z.object({ token: z.string().min(1), password });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: password,
});

/// Everything the wire shape of a user needs, in one place, so every endpoint
/// that returns an account returns the same thing. The name comes from the
/// member record: `User` has no `fullName` of its own.
const userForResponse = {
  roles: true,
  member: { select: { firstName: true, lastName: true } },
} as const;

async function issueSession(userId: string, userAgent?: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { ...userForResponse, church: { select: { status: true } } },
  });

  // The church, not only the account. `scopeToChurch` refuses a church that is
  // not ACTIVE, but `/me` and `/change-password` do not go through it, so a
  // Treasurer at a suspended church could otherwise sign in and keep rotating
  // refresh tokens indefinitely. Refused here, in the one place every session
  // is issued, with the same wording scoping already uses: it never says which
  // of removed, suspended or closed, and never names the church.
  if (user.church.status !== ChurchStatus.ACTIVE) {
    throw forbidden("Your access has changed.");
  }

  const refreshToken = generateRefreshToken();
  const session = await prisma.session.create({
    data: {
      userId,
      refreshToken,
      userAgent: userAgent ?? null,
      expiresAt: refreshTokenExpiry(),
    },
  });

  // The one church this session acts for, read from the account row and signed
  // into the token so a client cannot choose it. DEC-02: an account belongs to
  // exactly one church, so there is never a second candidate to pick between.
  //
  // `sessionId` is the session row just created, so `authenticate` — the gate
  // every authenticated church route passes, scoped or not — can see that this
  // token's session has been signed out (CONVENTIONS section 6). Refresh
  // rotates through here as well, so a renewed token names the new session
  // rather than the retired one it came from.
  const accessToken = signAccessToken({
    sub: user.id,
    sessionId: session.id,
    churchId: user.churchId,
    roles: user.roles.map((role) => role.role),
    departmentIds: user.roles
      .map((role) => role.departmentId)
      .filter((id): id is string => Boolean(id)),
  });

  return { accessToken, refreshToken, user };
}

/// The church is deliberately absent from the response. The client never needs
/// it — every request is scoped from the session — and sending it invites
/// someone to start passing it back.
function presentUser(user: {
  id: string;
  email: string;
  phone: string;
  username: string;
  status: UserStatus;
  member: { firstName: string; lastName: string };
  roles: { role: Role; departmentId: string | null }[];
}) {
  return {
    id: user.id,
    fullName: composeFullName(user.member.firstName, user.member.lastName),
    email: user.email,
    phone: user.phone,
    username: user.username,
    status: user.status,
    roles: user.roles.map((role) => ({ role: role.role, departmentId: role.departmentId })),
  };
}

// --- signup cycle --------------------------------------------------------

/*
  There is no `/register`. Michael, 2026-10-19: an account is created by the
  Secretary from an existing member record, because every user is a member of
  the church first — otherwise someone who is not a member could hold the
  office of Treasurer. CLAUDE.md defers self-service signup and names manual
  provisioning as the current baseline, and Build Spec section 17 keeps
  provisioning out of the application for now.

  That leaves no endpoint that creates an account. Recorded as a gap in
  docs/REVIEW-FINDINGS.md, owned by Michael.
*/

/// Nothing issues an `EmailVerificationToken` any more — `/register` was the
/// only writer — so this endpoint is reachable but unreachable in practice
/// until provisioning exists and decides whether a Secretary-created account
/// verifies its email at all. Left standing rather than deleted, because
/// deleting it would also delete the attempt counter and the ten-minute expiry
/// that Build Spec section 6 asks for, and they would have to be rewritten.
export async function verifyEmail(req: Request, res: Response) {
  const { email, code } = req.body as { email: string; code: string };

  // Every failure answers the same way, so this cannot be used to discover
  // which addresses have accounts.
  const wrongCode = badRequest("That code is not right. Check and try again.");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw wrongCode;
  const userId = user.id;

  // A code only ever moves an account out of PENDING_VERIFICATION. Nothing
  // issues one today, but if provisioning later hands a code to an account
  // that is already ACTIVE, replaying it would demote a working Treasurer to
  // PENDING_APPROVAL and lock her out. Answered like every other failure
  // here, so it still discloses nothing about the address.
  if (user.status !== UserStatus.PENDING_VERIFICATION) throw wrongCode;

  const token = await prisma.emailVerificationToken.findFirst({
    where: { userId, usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!token) throw wrongCode;

  /*
    Expiry and the attempt ceiling answer with `wrongCode` too (finding
    F-26). Both branches are reachable only when the address resolves to an
    account holding an unused token, so a distinct sentence here is a yes/no
    oracle for "does this person have an account on this platform" — six
    posts against another church's Pastor's email would change the reply on
    the sixth. That is the brief's isolation item 4 and Build Spec 16.10, and
    it outranks telling a genuine owner which of the two went wrong. She asks
    for a new code either way, which is what the one message says.
  */
  if (token.expiresAt < new Date()) throw wrongCode;
  if (token.attempts >= MAX_VERIFY_ATTEMPTS) throw wrongCode;

  // Counted, not just compared: a 6-digit code is 10^6 guesses otherwise.
  if (token.token !== code) {
    await prisma.emailVerificationToken.update({
      where: { id: token.id },
      data: { attempts: { increment: 1 } },
    });
    throw wrongCode;
  }

  // Verified, but still not usable: the Secretary clears the account next.
  await prisma.$transaction([
    prisma.emailVerificationToken.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    }),
    // Conditional on the status as well as the id, so the check above cannot
    // be raced: a second request that arrives after the first has already
    // moved the account matches no row and changes nothing, rather than
    // setting a live account back to PENDING_APPROVAL.
    prisma.user.updateMany({
      where: { id: userId, status: UserStatus.PENDING_VERIFICATION },
      data: { emailVerifiedAt: new Date(), status: UserStatus.PENDING_APPROVAL },
    }),
  ]);

  res.json({
    data: { status: UserStatus.PENDING_APPROVAL },
    message: "Your email is confirmed. The church secretary will approve your account.",
  });
}

// --- sign in -------------------------------------------------------------

export async function login(req: Request, res: Response) {
  const { username, password: plain } = req.body as {
    username: string;
    password: string;
  };

  const user = await prisma.user.findUnique({
    where: { username },
    include: userForResponse,
  });

  // Same message either way, so the form cannot be used to discover usernames.
  const invalid = unauthorized("That username or password is not right.");
  if (!user) throw invalid;
  if (!(await verifyPassword(plain, user.passwordHash))) throw invalid;

  if (user.status === UserStatus.PENDING_VERIFICATION) {
    throw forbidden("Confirm your email address first.");
  }
  if (user.status === UserStatus.PENDING_APPROVAL) {
    throw forbidden("Your account is waiting for the church secretary to approve it.");
  }
  if (user.status === UserStatus.DISABLED) {
    throw forbidden("This account has been disabled. Speak to the church secretary.");
  }

  const session = await issueSession(user.id, req.headers["user-agent"]);
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  res.json({
    data: {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: presentUser(session.user),
    },
  });
}

export async function refresh(req: Request, res: Response) {
  const { refreshToken } = req.body as { refreshToken: string };

  const session = await prisma.session.findUnique({
    where: { refreshToken },
    include: { user: { include: userForResponse } },
  });

  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    throw unauthorized("Your session has expired. Please sign in again.");
  }
  if (session.user.status !== UserStatus.ACTIVE) {
    throw forbidden("This account is no longer active.");
  }

  // Rotate: the presented token is retired as the new one is issued.
  await prisma.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });

  const next = await issueSession(session.userId, req.headers["user-agent"]);

  res.json({
    data: {
      accessToken: next.accessToken,
      refreshToken: next.refreshToken,
      user: presentUser(next.user),
    },
  });
}

export async function logout(req: Request, res: Response) {
  await prisma.session.updateMany({
    where: { refreshToken: (req.body as { refreshToken: string }).refreshToken },
    data: { revokedAt: new Date() },
  });
  res.status(204).send();
}

// --- password ------------------------------------------------------------

export async function forgotPassword(req: Request, res: Response) {
  const { email } = req.body as { email: string };
  const user = await prisma.user.findUnique({ where: { email } });

  if (user) {
    const token = generateResetToken();
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    // TODO: hand `token` to the mailer once outbound email is wired up. Never
    // logged, for the same reason as the verification code.
    console.log(`[dev] password reset token issued for user ${user.id}`);
  }

  // Always the same answer, so the form cannot confirm who has an account.
  res.json({
    message: "If that email is on file, a reset link is on its way.",
  });
}

export async function resetPassword(req: Request, res: Response) {
  const { token, password: plain } = req.body as { token: string; password: string };

  const row = await prisma.passwordResetToken.findUnique({ where: { token } });
  if (!row || row.usedAt) throw badRequest("That reset link is no longer valid.");
  if (row.expiresAt < new Date()) throw badRequest("That reset link has expired.");

  await prisma.$transaction([
    prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash: await hashPassword(plain) },
    }),
    prisma.passwordResetToken.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    }),
    // Every existing session goes with the old password.
    prisma.session.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  res.json({ message: "Your password has been changed. Please sign in." });
}

// --- profile -------------------------------------------------------------

export async function me(req: Request, res: Response) {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.sub },
    include: userForResponse,
  });
  if (!user) throw notFound();

  res.json({ data: presentUser(user) });
}

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = req.body as {
    currentPassword: string;
    newPassword: string;
  };

  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw badRequest("That is not your current password.");
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword) },
    }),
    // The same revocation `resetPassword` performs. Someone who changes her
    // password because she thinks something is wrong has just taken the one
    // action available to her; leaving the old sessions alive would keep a
    // stolen refresh token working for its full thirty days. This signs out
    // the device doing the changing too, which is deliberate: the access
    // token now names its own session (CONVENTIONS section 6), so that one could be spared,
    // but sparing it is what a thief who has just changed the password would
    // be spared by. Everything goes, and the response says to sign in again.
    prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  res.json({
    message: "Your password has been changed. Please sign in again.",
  });
}
