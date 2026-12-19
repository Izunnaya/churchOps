import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { verifyOwnerAccessToken, type OwnerAccessTokenPayload } from "../lib/ownerAuth";
import { unauthorized } from "../lib/errors";

declare global {
  namespace Express {
    interface Request {
      operator?: OwnerAccessTokenPayload;
    }
  }
}

/*
  The operator equivalent of `authenticate.ts`, kept as its own file rather
  than a branch inside that one: the two must never share a code path that a
  future edit could blur into accepting either token on either side (DEC-14).

  Two refusals, not three. A missing header, a malformed token, a token
  signed with the wrong secret (including a real church access token, which
  fails here for exactly that reason) and a token that parses but is not
  shaped like an operator token all answer with the same message: none of
  them is "a session that existed and has since expired", so that copy would
  be actively misleading for any of them. An EXPIRED operator token is the one
  case that genuinely was a session, so it alone gets the other message —
  the same distinction `authenticate.ts` draws for church tokens.
*/
export function authenticateOwner(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const notSignedIn = unauthorized();
  if (!header?.startsWith("Bearer ")) return next(notSignedIn);

  try {
    req.operator = verifyOwnerAccessToken(header.slice(7));
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(unauthorized("Your session has expired. Please sign in again."));
    }
    next(notSignedIn);
  }
}
