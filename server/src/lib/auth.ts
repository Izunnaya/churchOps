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

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.jwtSecret) as AccessTokenPayload;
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
