import { createLoginThrottle } from "../lib/rateLimitBuckets";

/*
  Throttles POST /api/owner/auth/login before any bcrypt work happens.

  Same mechanism as `limitLoginAttempts.ts` — both import it from
  `lib/rateLimitBuckets.ts` rather than each keeping their own copy — but a
  separate throttle instance with its own buckets, so a flood against one
  login route never spends the other's budget. The operator login form has no
  username, only `email`, which is the one real difference from the church
  route's throttle.
*/

export const MAX_OWNER_ATTEMPTS_PER_ADDRESS = 20;
export const MAX_OWNER_ATTEMPTS_PER_EMAIL = 8;

const ownerLoginThrottle = createLoginThrottle({
  maxAttemptsPerAddress: MAX_OWNER_ATTEMPTS_PER_ADDRESS,
  maxAttemptsPerIdentity: MAX_OWNER_ATTEMPTS_PER_EMAIL,
  identityKeyPrefix: "email",
  identityMaxLength: 200,
  identityFromBody: (body) =>
    typeof (body as { email?: unknown })?.email === "string"
      ? (body as { email: string }).email
      : "",
});

export const limitOwnerLoginAttempts = ownerLoginThrottle.middleware;
export const resetOwnerLoginAttempts = ownerLoginThrottle.reset;
