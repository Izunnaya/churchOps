/*
  The one place that owns the transport. Every hook in api/ goes through
  `request`; nothing else in the app calls fetch, reads the base address, or
  decides how a failure is shaped. It sits in lib/ rather than api/ because
  api/ is one file per backend resource exporting its hooks, and this is
  neither.

  The session scheme is a bearer token in the `Authorization` header, settled
  in CONVENTIONS section 6 ("Session transport", decided 2026-10-12), which
  also records what that choice costs. It is not reopened here.

  Reversing it is three lines in this file — drop the Authorization header,
  drop the token holder below, add `credentials: "include"` — and that is why
  the scheme lives in one place. No hook, page or form knows which is in use.
*/

import type { ErrorEnvelope } from "@/types";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

/*
  One exported constant per resource.

  docs/BUILD-PLAN.md 3.2 writes this singular — `POST /api/offering` — while
  server/src/index.ts mounts nothing at all yet. The routers themselves are
  resource-shaped and plural, so these follow them. Michael settles the spelling
  when 3.2 lands; it changes these two lines and nothing else.
*/
export const AUTH_PATH = "/api/auth";

/*
  The platform operator's own surface. Never under AUTH_PATH: DEC-14/19 makes an
  operator a separate account in a separate table with its own signing secret,
  so the two sessions below are kept apart in this file as well.
*/
export const OWNER_AUTH_PATH = "/api/owner/auth";
/*
  Everything the operator reaches, sign-in included. `surfaceFor` keys on this
  rather than on OWNER_AUTH_PATH, so an operator endpoint added later is on the
  operator's surface by virtue of its path instead of by somebody remembering
  to widen a condition — which is exactly what went wrong when
  `/api/owner/churches` was mounted and every request to it went out carrying
  the church surface's (absent) token and came back 401.
*/
export const OWNER_PATH = "/api/owner";
export const OFFERINGS_PATH = "/api/offerings";
export const INCOME_CATEGORIES_PATH = "/api/income-categories";

/*
  Every failure, carrying enough to tell them apart. A 409 on the revision
  endpoint means "this correction collided with another one" and needs its own
  copy and its own recovery; a 500 does not. Throwing a bare Error would make
  those the same thing.

  `message` is the server's own wording from errorHandler.ts, written for the
  person reading the screen. Showing it is safe. Showing `code` is not — it is
  for branching in code, never for display.
*/
export class RequestFailed extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorEnvelope["error"]["details"];

  constructor(
    status: number,
    code: string,
    message: string,
    details?: ErrorEnvelope["error"]["details"],
  ) {
    super(message);
    this.name = "RequestFailed";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/// No response at all: the device is offline, or the server could not be
/// reached. Status 0 because there was none.
export const NO_CONNECTION = "NO_CONNECTION";

/// The server answered, but the session that asked has since ended.
export const SESSION_CHANGED = "SESSION_CHANGED";

export function isNoConnection(error: unknown): boolean {
  return error instanceof RequestFailed && error.code === NO_CONNECTION;
}

/*
  What to put in front of the person. The server writes its own messages for
  them, so a RequestFailed is shown as it stands. Anything else — a bug in this
  app, a parse failure — falls back to the caller's wording, because a raw error
  is never shown.
*/
export function getDisplayMessage(error: unknown, fallback: string): string {
  return error instanceof RequestFailed && error.message ? error.message : fallback;
}

/*
  Set after sign-in and cleared on sign-out. Held in memory on purpose: nothing
  protected survives a closed tab, and a browser Back after sign-out has no
  token to replay. Slice 1.4a owns where it is set from.
*/
/*
  Two sessions, held apart.

  A church user and a platform operator are different accounts, signed with
  different secrets, and either may be signed in without the other. One slot
  would mean signing in as an operator silently ended the church session on the
  same device — and worse, that whichever token happened to be in the slot got
  sent to both surfaces, so a refusal would look like an expired session rather
  than a token presented to the wrong door.

  Which one is sent is decided by the path, not by the caller, so no hook can
  send the wrong token by forgetting to say which it meant.
*/
type Surface = "church" | "owner";

const tokens: Record<Surface, string | null> = { church: null, owner: null };

function surfaceFor(path: string): Surface {
  return path.startsWith(OWNER_PATH) ? "owner" : "church";
}

export function setAccessToken(token: string | null) {
  tokens.church = token;
}

export function setOwnerAccessToken(token: string | null) {
  tokens.owner = token;
}

/*
  Whether a surface currently holds an access token, so the session queries can
  tell "freshly loaded, renew first" from "signed out". Returns the fact, never
  the token: nothing outside this file needs to read one.
*/
export function hasAccessToken(surface: Surface): boolean {
  return tokens[surface] !== null;
}

export function hasOwnerAccessToken(): boolean {
  return hasAccessToken("owner");
}

export function hasChurchAccessToken(): boolean {
  return hasAccessToken("church");
}

/*
  What to do when the server stops accepting the token. main.tsx sets it,
  because ending a session means emptying the query cache and this file knows
  nothing about that cache.
*/
const onSessionExpired: Record<Surface, (() => void) | null> = { church: null, owner: null };

/*
  How a surface renews its own access token, registered by the API module that
  knows how. Returns the new access token, or null when the session is really
  over.

  This exists because the access token is fifteen minutes and a person's work
  is not. Without it, the fifteenth minute of reading a screen ends the session
  and the next click is a redirect to sign-in — which is the same complaint as
  losing the session on reload, arriving later.
*/
type Renewer = () => Promise<string | null>;

const renewers: Record<Surface, Renewer | null> = { church: null, owner: null };

export function setSessionRenewer(surface: Surface, renew: Renewer | null) {
  renewers[surface] = renew;
}

/*
  One renewal in flight per surface, shared by everything waiting on it.

  A screen that fires four queries at once would otherwise send four refresh
  requests with the same token. The server rotates on use, so the first would
  succeed and the other three would present a token that had just been retired
  — signing the person out precisely because they had renewed. Everything joins
  the same promise instead.
*/
const renewalInFlight: Record<Surface, Promise<string | null> | null> = {
  church: null,
  owner: null,
};

function renewOnce(surface: Surface): Promise<string | null> {
  const existing = renewalInFlight[surface];
  if (existing) return existing;

  const renew = renewers[surface];
  if (!renew) return Promise.resolve(null);

  const attempt = renew().finally(() => {
    renewalInFlight[surface] = null;
  });

  renewalInFlight[surface] = attempt;
  return attempt;
}

/// The paths that must never trigger a renewal: they are how renewal and
/// sign-in happen, so retrying them through it would recurse.
function isSessionEndpoint(path: string): boolean {
  return (
    path === `${AUTH_PATH}/login` ||
    path === `${AUTH_PATH}/refresh` ||
    path === `${OWNER_AUTH_PATH}/login` ||
    path === `${OWNER_AUTH_PATH}/refresh`
  );
}

export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired.church = handler;
}

export function setOwnerSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired.owner = handler;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | undefined>;
};

/// What came back, with the status it came back with. The revision endpoint is
/// the reason: 201 recorded a correction, 200 replayed one already recorded,
/// and the body is identical either way.
export type Answered<T> = { data: T; status: number };

export async function requestWithStatus<T>(
  path: string,
  options: RequestOptions = {},
  /// Set only by the retry below, so one request can be renewed once and never
  /// loop. Not part of the public shape.
  alreadyRenewed = false,
): Promise<Answered<T>> {
  const { method = "GET", body, query } = options;
  const surface = surfaceFor(path);
  const sentToken = tokens[surface];

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}${toQueryString(query)}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestFailed(
      0,
      NO_CONNECTION,
      "Check your connection and try again.",
    );
  }

  const payload = await readJson(response);

  /*
    A 401 ends the session only if it refused the token still in use. A late
    answer to an older token must not sign out whoever signed in since, and a
    401 from the sign-in endpoint means a wrong password, not an expired session.
  */
  /*
    A 401 is a dead access token, a dead session, or a wrong password. Only the
    first is recoverable, so it is tried first: renew once, and if that works,
    send the request again. The session is only declared over when renewal has
    been tried and failed.

    The guards are the same ones as before plus the renewal flag. A late answer
    to an older token must not disturb whoever signed in since, and the sign-in
    and refresh endpoints answer 401 for reasons renewal cannot fix.
  */
  if (
    response.status === 401 &&
    sentToken !== null &&
    sentToken === tokens[surface] &&
    !isSessionEndpoint(path)
  ) {
    const renewed = alreadyRenewed ? null : await renewOnce(surface);

    if (renewed) return requestWithStatus<T>(path, options, true);

    tokens[surface] = null;
    onSessionExpired[surface]?.();
  }

  if (!response.ok) {
    const failure = readErrorEnvelope(payload);
    throw new RequestFailed(
      response.status,
      failure.code ?? "UNKNOWN",
      failure.message ?? "Something went wrong. Please try again.",
      failure.details,
    );
  }

  /*
    An answer belongs to the session that asked for it. Emptying the cache on
    sign-out does not stop a write already on its way, and that write's success
    callback would put the old account's offering back for the next person to
    read. Refusing it here covers every hook. The wording does not say the
    write failed, because it may well have been saved.
  */
  if (sentToken !== tokens[surface]) {
    throw new RequestFailed(
      0,
      SESSION_CHANGED,
      "You were signed out before this finished. Sign in again to check whether it was saved.",
    );
  }

  return { data: payload as T, status: response.status };
}

/// The usual case, where only the body matters.
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const answered = await requestWithStatus<T>(path, options);
  return answered.data;
}

/*
  Only some failures carry the server's envelope. An unmounted route, a proxy
  502 or a gateway timeout answers with HTML or with nothing, so `payload` is
  `undefined` and every step down to the field has to be checked. Reaching
  through a missing `error` is what turned a 404 into a TypeError on the
  screen — the opposite of what readJson below is for.

  A field that is present but not a string is treated as absent, so nothing
  that was never written for a person can reach a toast.
*/
function readErrorEnvelope(payload: unknown): {
  code?: string;
  message?: string;
  details?: ErrorEnvelope["error"]["details"];
} {
  if (typeof payload !== "object" || payload === null) return {};

  const { error } = payload as { error?: unknown };
  if (typeof error !== "object" || error === null) return {};

  const { code, message, details } = error as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };

  return {
    ...(typeof code === "string" && code ? { code } : {}),
    ...(typeof message === "string" && message ? { message } : {}),
    ...(typeof details === "object" && details !== null
      ? { details: details as ErrorEnvelope["error"]["details"] }
      : {}),
  };
}

async function readJson(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;

  try {
    return await response.json();
  } catch {
    // A response that is not JSON is still a response. Keeping undefined here
    // lets the status decide, rather than turning a 503 into a parse failure.
    return undefined;
  }
}

function toQueryString(query: RequestOptions["query"]): string {
  if (!query) return "";

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) search.set(key, String(value));
  }

  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}
