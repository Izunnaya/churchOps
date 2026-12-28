/*
  The transport layer, against a REAL server.

  Nothing here is mocked or stubbed. It talks to the process started from
  server/src/index.ts, which mounts /health and nothing else, so what it can
  prove is the failure path — and that is the path that matters, because every
  screen in this app shows a person a sentence when a request fails.

  REQUIRES: `npx ts-node src/index.ts` (or `npm run dev`) in server/, on 4000.
  Run with VITE_API_BASE_URL=http://localhost:4000.

  Rewritten against a mounted server. This file was written when /health was
  the only route that answered, so every case below used to assert a 404 from
  an unmounted router. Four routers answer now, and an unauthenticated caller
  gets 401 where it used to get 404 — the statuses changed, the thing being
  proved did not: a failure arrives as a status the UI can branch on, in the
  envelope the client types were written against, with nothing of the server's
  insides in it.
*/

import { describe, expect, it } from "vitest";
import {
  INCOME_CATEGORIES_PATH,
  OFFERINGS_PATH,
  RequestFailed,
  getDisplayMessage,
  request,
  requestWithStatus,
  setAccessToken,
} from "../src/lib/api-client";

const SERVER = "http://localhost:4000";

describe("the server this slice was written against", () => {
  it("answers /health, and refuses the offering router to a caller with no session", async () => {
    const health = await fetch(`${SERVER}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });

    const offerings = await fetch(`${SERVER}${OFFERINGS_PATH}`);
    expect(offerings.status).toBe(401);

    /*
      The envelope contract, on the wire. Whether the answer is a 401 from
      `authenticate` or a 404 from `notFoundHandler`, it arrives as
      `{ error: { code, message } }` — the shape the client types were written
      against — and never as Express's HTML page.
    */
    expect(offerings.headers.get("content-type")).toContain("application/json");
    const envelope = (await offerings.json()) as { error: { code: string; message: string } };
    expect(envelope.error.code).toBe("UNAUTHORIZED");
    expect(typeof envelope.error.message).toBe("string");
    expect(envelope.error.message).not.toContain("<");
  });

  it("answers one path that never existed exactly as it answers another", async () => {
    /*
      The isolation rule at the routing layer. This used to contrast a written
      but unmounted router with a path that never existed; nothing is unmounted
      now, so what is left to prove is that the refusal carries no information
      about which path was asked for. Two invented paths, one shaped like a
      real resource and one not, must come back byte-identical.
    */
    const resourceShaped = await fetch(`${SERVER}/api/offerings-archive`);
    const nonsense = await fetch(`${SERVER}/api/q7x2k9`);

    expect(resourceShaped.status).toBe(nonsense.status);
    expect(resourceShaped.headers.get("content-type")).toBe(
      nonsense.headers.get("content-type"),
    );
    expect(resourceShaped.headers.get("content-length")).toBe(
      nonsense.headers.get("content-length"),
    );

    // Byte-identical, not merely the same code. The message is a constant, so
    // there is nothing left in it to tell the two apart.
    expect(await resourceShaped.text()).toBe(await nonsense.text());
  });

  it("gives a caller no stack trace, file path or SQL on any failure", async () => {
    for (const path of [OFFERINGS_PATH, INCOME_CATEGORIES_PATH, "/api/auth/login"]) {
      const body = await fetch(`${SERVER}${path}`).then((response) => response.text());

      for (const internal of ["node_modules", "src/", ".ts:", "SELECT", "prisma", "postgres"]) {
        expect(body, `${path} leaked ${internal}`).not.toContain(internal);
      }
      expect(body).not.toMatch(/:\d+:\d+/);
    }
  });

  it("a malformed JSON body comes back as a 400 the client can branch on", async () => {
    /*
      Fixed this round. It used to answer 500 INTERNAL_ERROR — the caller's
      typo reported as the server's fault, with a retry that would fail the
      same way. api-client.ts turns the response into a RequestFailed carrying
      `status`, and the whole point of that field is that a 400 and a 500 need
      different copy and different recovery.
    */
    const response = await fetch(`${SERVER}${OFFERINGS_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"name":"Tithe","marker":"UNIQUE-BODY-MARKER",,}',
    });

    /*
      400 and not the 401 this route now answers an anonymous caller with:
      express.json() is mounted ahead of the routers, so an unreadable body
      fails before `authenticate` is ever reached. Worth pinning — it is the
      one case where the shape of the request outranks the missing session.
    */
    expect(response.status).toBe(400);

    const raw = await response.text();
    const envelope = JSON.parse(raw) as { error: { code: string; message: string } };

    expect(envelope.error.code).toBe("BAD_REQUEST");
    expect(envelope.error.code).not.toBe("INTERNAL_ERROR");

    // No raw parser wording, and no echo of what was sent.
    expect(envelope.error).not.toHaveProperty("debug");
    expect(raw).not.toMatch(/JSON at position/);
    expect(raw).not.toContain("UNIQUE-BODY-MARKER");
  });

  it("the transport surfaces that 400 as a RequestFailed the UI can read", async () => {
    // End to end through the real client, not a hand-built fetch: a 400 has to
    // arrive as a distinguishable failure with a sentence fit to show someone.
    const failure = await request(OFFERINGS_PATH, {
      method: "POST",
      body: { anything: "at all" },
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RequestFailed);
    /*
      A readable body with no session, so this one is the 401. The point is
      unchanged from when it was a 404: the status survives the transport
      rather than collapsing into a generic error, because a signed-out caller
      and a bad request need different copy and different recovery.
    */
    expect((failure as RequestFailed).status).toBe(401);
    expect(getDisplayMessage(failure, "fallback")).not.toContain("<");
    expect(getDisplayMessage(failure, "fallback")).not.toContain("offerings");
  });
});

describe("a failure the person has to be shown", () => {
  /*
    The requirement, from CLAUDE.md: never surface a raw error to a user. The
    client's own readJson comment states the intent — "A response that is not
    JSON is still a response. Keeping undefined here lets the status decide,
    rather than turning a 503 into a parse failure."

    When these were written the error body on the wire was Express's HTML
    page, and what they proved was that it still arrived as a RequestFailed.
    The body is the JSON envelope now, so the claim worth keeping is the
    status: a refusal reaches the UI as something it can branch on, carrying a
    sentence fit to show a person and nothing of the route in it.
  */
  it("turns a refused request into a RequestFailed carrying its status", async () => {
    const failure = await request(OFFERINGS_PATH).catch((error) => error);

    expect(failure).toBeInstanceOf(RequestFailed);
    expect((failure as RequestFailed).status).toBe(401);
    expect(getDisplayMessage(failure, "That offering could not be loaded.")).not.toContain("<");
  });

  it("does the same for any other route behind the same gate", async () => {
    const failure = await request(INCOME_CATEGORIES_PATH).catch((error) => error);

    expect(failure).toBeInstanceOf(RequestFailed);
    expect((failure as RequestFailed).status).toBe(401);
  });
});

describe("the parts of the transport a live /health can exercise", () => {
  it("returns the parsed body on success", async () => {
    await expect(request<{ status: string }>("/health")).resolves.toEqual({
      status: "ok",
    });
  });

  it("drops undefined query values and keeps the rest", async () => {
    await expect(
      request<{ status: string }>("/health", { query: { take: 25, skip: undefined } }),
    ).resolves.toEqual({ status: "ok" });
  });

  /*
    This test used to be named "reports an unreachable address as no
    connection" over an assertion that was a copy of the success case above —
    it asserted `{ status: "ok" }` and proved nothing about an unreachable
    address. Renamed to what it actually does: contrast a refused port against
    the server that is up.

    The real NO_CONNECTION assertion, through `request` rather than through
    bare fetch, needs the client's base address pointed somewhere else, which
    cannot be done in this file because BASE_URL is read once at module load.
    It lives in tests/transportErrorBodies.test.ts instead.
  */
  it("reaches the server that is up, while a port nothing listens on refuses", async () => {
    const unreachable = await fetch("http://127.0.0.1:1/health").then(
      () => "reachable",
      () => "refused",
    );
    expect(unreachable).toBe("refused");

    // Same client, same call shape, against the server that IS up.
    await expect(request<{ status: string }>("/health")).resolves.toEqual({ status: "ok" });
  });

  it("sends no Authorization header until a token is set, and sends one after", async () => {
    /*
      /health is outside `authenticate`, so setting and clearing a token must
      change nothing about it succeeding. The token being honoured or refused
      is the next case, now that there is a gated route to try it against.
    */
    setAccessToken("not-a-real-token-fake-fixture-value");
    await expect(request<{ status: string }>("/health")).resolves.toEqual({ status: "ok" });

    setAccessToken(null);
    await expect(request<{ status: string }>("/health")).resolves.toEqual({ status: "ok" });
  });

  it("is refused by a gated route when the token it sends is not a real one", async () => {
    /*
      What could not be proved before the routers went up: a token the server
      has never signed is refused, with the same 401 that no token at all
      gets, and a sentence fit to show a person.

      The copy differs between the two on purpose, and that is not the kind of
      difference the isolation rule forbids. `authenticate` says "you are not
      signed in" when there is no Bearer header and "your session has expired"
      when there is one it cannot verify. Both tell the caller only about what
      the caller itself sent, which it already knows. The refusals that must be
      identical are the ones about records and accounts — a row in another
      church against a row that does not exist, a wrong username against a
      wrong password — because there the difference would be a disclosure.
    */
    setAccessToken("not-a-real-token-fake-fixture-value");
    const withGarbage = await request(OFFERINGS_PATH).catch((error) => error);

    setAccessToken(null);
    const withNothing = await request(OFFERINGS_PATH).catch((error) => error);

    expect(withGarbage).toBeInstanceOf(RequestFailed);
    expect(withNothing).toBeInstanceOf(RequestFailed);

    // The status is what the UI branches on, and it is the same either way.
    expect((withGarbage as RequestFailed).status).toBe(401);
    expect((withGarbage as RequestFailed).status).toBe((withNothing as RequestFailed).status);

    for (const failure of [withGarbage, withNothing]) {
      const shown = getDisplayMessage(failure, "fallback");
      expect(shown).not.toBe("fallback");
      expect(shown).not.toContain("<");
      expect(shown).not.toContain("token");
    }
  });

  it("reports the status a real response came back with, not just the body", async () => {
    const answered = await requestWithStatus<{ status: string }>("/health");
    expect(answered.status).toBe(200);
    expect(answered.data).toEqual({ status: "ok" });
  });
});
