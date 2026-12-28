import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "./env";
import { Role } from "../generated/prisma/enums";

const SALT_ROUNDS = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export type AccessTokenPayload = {
  sub: string;
  /// The `Session` row that minted this token, so signing out can end it
  /// (CONVENTIONS section 6). Without it the middleware has no way to find the row and
  /// `revokedAt` cannot be consulted, which left a token lifted from a browser
  /// working for the rest of its fifteen minutes after the person signed out.
  /// Named `sessionId` on both surfaces; the operator token carries the same
  /// claim for the same reason.
  sessionId: string;
  /// The one church this session acts for. The brief gives no church switcher,
  /// so a session is never for more than one, whatever DEC-02 decides about an
  /// account spanning churches. It is signed into the token precisely so a
  /// client cannot choose it.
  churchId: string;
  roles: Role[];
  /// Departments this user leads, for scoping a leader to their own reports.
  departmentIds: string[];
};

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.accessTokenTtl,
  } as jwt.SignOptions);
}

/*
  Throws on anything that is not a correctly signed, unexpired church access
  token carrying a session id.

  The `sessionId` check is deliberately here, at the point the claims are
  first read, rather than left to the middleware. A token minted before the session claim
  was fixed has no such claim, and a middleware reading `token.sessionId` off
  it would look up `undefined`, find no row, and — depending on how the query
  were written — could silently fall through to "no session check". Refusing
  the token outright is the only shape where a missing claim cannot mean
  "skip the check". Every already-issued token is therefore dead on deploy,
  which costs one sign-in and is the point.
*/
export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.jwtSecret);

  if (
    typeof decoded !== "object" ||
    decoded === null ||
    typeof (decoded as { sub?: unknown }).sub !== "string" ||
    typeof (decoded as { sessionId?: unknown }).sessionId !== "string"
  ) {
    throw new Error("Not a church access token.");
  }

  return decoded as AccessTokenPayload;
}

/*
  An opaque bearer credential: 48 random bytes, enough that it cannot be
  guessed and need not be slow to check.

  It is stored AS IT IS in `Session.refreshToken`, with a unique index. The
  index enforces uniqueness; it is not a hash and gives no protection. Anyone
  who reads that table — a backup, a replica, a logged Prisma error — holds
  every signed-in session, across every church, without needing a password.
  Michael knows and has accepted that for now; see REVIEW-FINDINGS. The fix,
  when it is wanted, is to store a SHA-256 of this value and return the
  plaintext only to the client. bcrypt is deliberately NOT the tool: it is slow
  on purpose to frustrate cracking a human-chosen password, and there is
  nothing to crack in 48 random bytes.
*/
export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function generateResetToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function refreshTokenExpiry(): Date {
  const expires = new Date();
  expires.setDate(expires.getDate() + env.refreshTokenTtlDays);
  return expires;
}
