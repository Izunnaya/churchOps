import type { NextFunction, Request, Response } from "express";

/*
  Nothing this app returns may be stored, and nothing may be served to a second
  caller on the strength of its URL (finding F-27).

  Every church-scoped response is private to one account, but what identifies
  that account is the Authorization header, and a cache keys on the URL. Express
  puts an ETag on every JSON body and neither helmet nor cors sets a freshness
  directive, so a shared cache applying heuristic freshness to a 200 GET may
  answer `GET /api/offerings` for church B's Treasurer out of the copy it
  stored for church A's — the isolation rule broken by a cache rather than by a
  query.

  `no-store` says do not write it down at all, which is the right answer for
  financial figures and for the error envelopes alike; `Vary: Authorization`
  says the identity is in the header, so even a cache that ignores `no-store`
  cannot match one account's request to another's response. Both are set here
  rather than per route, because the next endpoint added must not have to
  remember.
*/
export function preventResponseCaching(_req: Request, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  res.vary("Authorization");
  next();
}
