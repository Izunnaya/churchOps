import { createLoginThrottle } from "../lib/rateLimitBuckets";

/*
  Throttles POST /api/auth/login before any bcrypt work happens.

  The mechanism — two keyed buckets, a sliding window, the 429 and
  Retry-After shape — lives in `lib/rateLimitBuckets.ts` now, shared with
  `limitOwnerLoginAttempts.ts`. See that file for the reasoning; this file is
  just this route's two numbers and which body field is the per-account key.
*/

export const MAX_ATTEMPTS_PER_ADDRESS = 20;
export const MAX_ATTEMPTS_PER_USERNAME = 8;

const loginThrottle = createLoginThrottle({
  maxAttemptsPerAddress: MAX_ATTEMPTS_PER_ADDRESS,
  maxAttemptsPerIdentity: MAX_ATTEMPTS_PER_USERNAME,
  identityKeyPrefix: "user",
  identityMaxLength: 100,
  identityFromBody: (body) =>
    typeof (body as { username?: unknown })?.username === "string"
      ? (body as { username: string }).username
      : "",
});

export const limitLoginAttempts = loginThrottle.middleware;
export const resetLoginAttempts = loginThrottle.reset;
