/*
  Which token goes out with which request.

  --- why this file exists ---

  The console holds two sessions at once: a church user's and a platform
  operator's. They are separate accounts in separate tables signed with
  separate secrets (DEC-14/19), and `api-client` decides which access token to
  attach **from the path**, so that no hook can send the wrong one by
  forgetting to say which it meant.

  That decision used to be `path.startsWith("/api/owner/auth")`. It was right
  while the operator had nothing but a sign-in. The day `/api/owner/churches`
  was mounted, every request to it went out carrying the church surface's
  token — which on the owner console is null — and came back 401 with a screen
  reading "We could not load the churches just now." Nothing in 286 frontend
  tests saw it, because nothing asserted the pairing.

  So this asserts the pairing itself rather than any one endpoint: an operator
  path carries the operator's token, a church path carries the church's, and
  neither can ever carry the other's. A new operator endpoint is covered by
  the first case below without anyone adding a case for it.

  Like transportErrorBodies, this stands up a real node:http origin and sends
  real requests through the real global fetch. `fetch` is not stubbed and no
  module of src/ is replaced. The origin's only job is to report back which
  Authorization header it was given.
*/

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/// Distinguishable on sight, so a failure names which surface leaked.
const CHURCH_TOKEN = "church-surface-access-token";
const OWNER_TOKEN = "owner-surface-access-token";

let origin = "";
let server: Server;
let lastAuthorization: string | null = null;

beforeAll(async () => {
  server = createServer((incoming, response) => {
    lastAuthorization = incoming.headers.authorization ?? null;
    response.setHeader("Content-Type", "application/json");
    response.statusCode = 200;
    response.end(JSON.stringify({ data: {} }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  lastAuthorization = null;
});

/*
  A fresh copy of the real client with both surfaces signed in.

  Both at once on purpose. With only one token set, a client that attached the
  wrong surface's would send `undefined` and the case would still look like a
  routing failure; with both set, the header names which surface actually
  answered.
*/
async function signedInOnBothSurfaces() {
  vi.stubEnv("VITE_API_BASE_URL", origin);
  const client = await import("../src/lib/api-client");
  client.setAccessToken(CHURCH_TOKEN);
  client.setOwnerAccessToken(OWNER_TOKEN);
  return client;
}

/// The bearer token a request to `path` actually went out with.
async function tokenSentTo(path: string): Promise<string | null> {
  const { request } = await signedInOnBothSurfaces();
  await request(path);
  return lastAuthorization?.replace(/^Bearer /, "") ?? null;
}

describe("the operator's surface", () => {
  /*
    Every path under /api/owner, not only the sign-in ones. The churches entry
    is the regression; the rest are written out so an endpoint added to any of
    them is covered before it is built.
  */
  const operatorPaths = [
    "/api/owner/auth/me",
    "/api/owner/auth/refresh",
    "/api/owner/churches",
    "/api/owner/churches/some-church-id",
    "/api/owner/whatsapp/health",
    "/api/owner/notifications",
  ];

  it.each(operatorPaths)("sends the operator's token to %s", async (path) => {
    expect(await tokenSentTo(path)).toBe(OWNER_TOKEN);
  });

  it.each(operatorPaths)("never sends the church token to %s", async (path) => {
    // The half that matters for isolation. A church user's token reaching an
    // operator route is refused by the server at the signature check, but it
    // should never be sent in the first place.
    expect(await tokenSentTo(path)).not.toBe(CHURCH_TOKEN);
  });
});

describe("the church surface", () => {
  const churchPaths = [
    "/api/auth/me",
    "/api/offerings",
    "/api/offerings/some-offering-id",
    "/api/income-categories",
  ];

  it.each(churchPaths)("sends the church token to %s", async (path) => {
    expect(await tokenSentTo(path)).toBe(CHURCH_TOKEN);
  });

  it.each(churchPaths)("never sends the operator's token to %s", async (path) => {
    expect(await tokenSentTo(path)).not.toBe(OWNER_TOKEN);
  });

  it("is not fooled by a church path that merely contains the word owner", async () => {
    /*
      `startsWith`, not `includes`. A church-facing path with "owner" somewhere
      in it — a query, an id — must stay on the church surface, or a crude
      substring test here would hand a church screen the operator's token.
    */
    expect(await tokenSentTo("/api/offerings?recordedBy=owner")).toBe(CHURCH_TOKEN);
    expect(await tokenSentTo("/api/offerings/owner-of-record")).toBe(CHURCH_TOKEN);
  });
});

describe("signing out of one surface", () => {
  it("leaves the other one signed in", async () => {
    // The two sessions are independent: an operator signing out on a shared
    // machine must not end a church user's session in the same browser, and a
    // single shared token slot is how that would happen.
    const client = await signedInOnBothSurfaces();

    client.setOwnerAccessToken(null);

    await client.request("/api/offerings");
    expect(lastAuthorization).toBe(`Bearer ${CHURCH_TOKEN}`);

    // No header at all, rather than the church token standing in for the one
    // that was just cleared. The origin records a missing header as null.
    await client.request("/api/owner/churches");
    expect(lastAuthorization).toBeNull();
  });
});
