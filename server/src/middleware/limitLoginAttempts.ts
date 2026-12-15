import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";

/*
  Throttles POST /api/auth/login before any bcrypt work happens.

  bcrypt at 12 rounds on a single Node process means a few dozen concurrent
  attempts saturate the event loop, so the count is taken when the request
  arrives, not after the password check: a flood is refused before it costs
  anything. Two keys, because each covers what the other cannot — the address
  stops one machine trying many usernames, the username stops many machines
  trying one account.

  Counts live in this process's memory. That is correct for the single process
  this runs as today; a second instance would each keep its own count and
  multiply the allowance, and a restart forgets everything. Move it to a shared
  store before running more than one instance.

  The per-username limit means someone who knows a username can lock that
  person out for the window. That is the price of throttling by account, and is
  smaller than the price of unthrottled guessing.

  Behind a reverse proxy `req.ip` is the proxy's address unless Express's
  `trust proxy` is set, which would make every caller share one budget. It is
  not set here because nothing is deployed; set it with the real proxy.
*/

const WINDOW_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS_PER_ADDRESS = 20;
export const MAX_ATTEMPTS_PER_USERNAME = 8;

/// Bounds memory against a caller who invents a new username every request.
const MAX_TRACKED_KEYS = 10_000;

type Bucket = { count: number; resetsAt: number };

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

/// Test hook: forget every count.
export function resetLoginAttempts() {
  buckets.clear();
}

export function limitLoginAttempts(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  if (buckets.size >= MAX_TRACKED_KEYS) sweep(now);

  const username =
    typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";

  const byAddress = overLimit(`ip:${req.ip ?? "unknown"}`, MAX_ATTEMPTS_PER_ADDRESS, now);
  const byUsername = username
    ? overLimit(`user:${username.slice(0, 100)}`, MAX_ATTEMPTS_PER_USERNAME, now)
    : false;

  if (byAddress || byUsername) {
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
