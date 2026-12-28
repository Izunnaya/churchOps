import type { NextFunction, Request, Response } from "express";
import { AppError } from "./errors";

/*
  The sliding-count throttle shared by every login route, factored out of
  `middleware/limitLoginAttempts.ts` so `middleware/limitOwnerLoginAttempts.ts`
  can use the same mechanism instead of copying it (CONVENTIONS section 1: "a
  helper used by two or more controllers can move to its own file in
  `src/lib/` once that reuse actually exists").

  bcrypt at 12 rounds on a single Node process means a few dozen concurrent
  attempts saturate the event loop, so the count is taken when the request
  arrives, not after the password check: a flood is refused before it costs
  anything. Two keys, because each covers what the other cannot — the address
  stops one machine trying many identities, the identity stops many machines
  trying one account.

  Counts live in this process's memory, in a Map private to each
  `createLoginThrottle` call — a church login throttle and the platform
  operator login throttle never share state, so a flood against one cannot
  spend the other's budget or vice versa. That is correct for the single
  process this runs as today; a second instance would each keep its own count
  and multiply the allowance, and a restart forgets everything. Move it to a
  shared store before running more than one instance.

  The per-identity limit means someone who knows a username or email can lock
  that account out for the window. That is the price of throttling by account,
  and is smaller than the price of unthrottled guessing.

  Behind a reverse proxy `req.ip` is the proxy's address unless Express's
  `trust proxy` is set, which would make every caller share one budget. It is
  set from TRUST_PROXY_HOPS in app.ts — a hop count, because trusting the whole
  X-Forwarded-For header lets a caller mint a new address, and a new budget, on
  every attempt. Unset means 0, which is correct for a server reached directly.
*/

const WINDOW_MS = 15 * 60 * 1000;

/// Bounds memory against a caller who invents a new identity every request.
const MAX_TRACKED_KEYS = 10_000;

type Bucket = { count: number; resetsAt: number };

export type LoginThrottleOptions = {
  maxAttemptsPerAddress: number;
  maxAttemptsPerIdentity: number;
  /// Distinguishes this throttle's bucket keys from any other
  /// `createLoginThrottle` caller's, in case two ever shared a Map — they
  /// don't today, but the prefix costs nothing and rules it out by construction.
  identityKeyPrefix: string;
  /// Pulls the per-account key out of the request body — a username, an
  /// email, whichever field this route's login form carries. Returns "" when
  /// the field is absent or not a string, which the limiter treats as
  /// "nothing to throttle by identity this request".
  identityFromBody: (body: unknown) => string;
  /// How much of the identity to key on. A long pasted value should not grow
  /// the bucket map without bound.
  identityMaxLength: number;
};

export type LoginThrottle = {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  /// Test hook: forget every count.
  reset: () => void;
};

export function createLoginThrottle(options: LoginThrottleOptions): LoginThrottle {
  const buckets = new Map<string, Bucket>();

  function sweep(now: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetsAt <= now) buckets.delete(key);
    }
  }

  /// Counts one attempt against `key`; returns true when it is over `max`.
  function overLimit(key: string, max: number, now: number): boolean {
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetsAt <= now) {
      bucket = { count: 0, resetsAt: now + WINDOW_MS };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket.count > max;
  }

  function middleware(req: Request, res: Response, next: NextFunction) {
    const now = Date.now();
    if (buckets.size >= MAX_TRACKED_KEYS) sweep(now);

    const identity = options.identityFromBody(req.body).trim().toLowerCase();

    const byAddress = overLimit(`ip:${req.ip ?? "unknown"}`, options.maxAttemptsPerAddress, now);
    const byIdentity = identity
      ? overLimit(
          `${options.identityKeyPrefix}:${identity.slice(0, options.identityMaxLength)}`,
          options.maxAttemptsPerIdentity,
          now,
        )
      : false;

    if (byAddress || byIdentity) {
      const retryAfter = Math.ceil(WINDOW_MS / 1000);
      res.set("Retry-After", String(retryAfter));
      return next(
        new AppError(
          429,
          "Too many sign-in attempts. Wait a few minutes and try again.",
          "TOO_MANY_ATTEMPTS",
        ),
      );
    }

    next();
  }

  function reset() {
    buckets.clear();
  }

  return { middleware, reset };
}
