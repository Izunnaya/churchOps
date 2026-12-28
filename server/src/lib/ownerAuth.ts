import jwt from "jsonwebtoken";
import { env } from "./env";

/*
  A platform operator's bearer token, deliberately not `AccessTokenPayload`
  from `./auth.ts`.

  DEC-14/19 (CONVENTIONS section 6): a platform operator carries no
  `churchId` and no `roles`, because it is a different account in a different
  table, never a church `User` wearing a platform hat. Signing it with its own
  secret (`env.ownerJwtSecret`, never `env.jwtSecret`) means a church session
  token cannot verify here at all — the failure happens at the signature
  check, before any claim is even read — and a genuine operator token
  likewise cannot be presented to a church route and pass `verifyAccessToken`
  there. `kind` is a second, belt-and-braces check on the decoded claims, in
  case the two secrets were ever accidentally set to the same value.
*/
const TOKEN_KIND = "platform_operator";

export type OwnerAccessTokenPayload = {
  sub: string;
  /// The `PlatformOperatorSession` row that minted this token, so signing out
  /// can end it (CONVENTIONS section 6). Same claim, same name, as the church token's.
  sessionId: string;
  kind: typeof TOKEN_KIND;
};

export function signOwnerAccessToken(operatorId: string, sessionId: string): string {
  return jwt.sign({ sub: operatorId, sessionId, kind: TOKEN_KIND }, env.ownerJwtSecret, {
    expiresIn: env.accessTokenTtl,
  } as jwt.SignOptions);
}

/// Throws on anything that is not a syntactically valid, correctly signed,
/// unexpired operator token carrying a session id — including a church access
/// token, which fails signature verification before this function ever
/// inspects `kind`. A token minted before the session claim has no `sessionId` and is
/// refused here, so a missing claim can never reach `authenticateOwner` and be
/// read as "no session to check".
export function verifyOwnerAccessToken(token: string): OwnerAccessTokenPayload {
  const decoded = jwt.verify(token, env.ownerJwtSecret);

  if (
    typeof decoded !== "object" ||
    decoded === null ||
    (decoded as { kind?: unknown }).kind !== TOKEN_KIND ||
    typeof (decoded as { sub?: unknown }).sub !== "string" ||
    typeof (decoded as { sessionId?: unknown }).sessionId !== "string"
  ) {
    throw new Error("Not a platform operator token.");
  }

  const claims = decoded as { sub: string; sessionId: string };
  return { sub: claims.sub, sessionId: claims.sessionId, kind: TOKEN_KIND };
}
