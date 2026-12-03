import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app";

/*
  The failure envelope, on the wire.

  notFoundHandler and errorHandler are mounted for the first time in this
  slice, so `{ error: { code, message } }` now exists as a contract a client can
  be written against. frontend/src/lib/api-client.ts already is: it reads
  `error.code` to tell a 409 from a 500 and shows `error.message` to the person
  at the screen.

  These cases come from the rules, not from errorHandler.ts:

  - "Never surface the words tenant, JWT, API, transaction or RBAC — or a raw
    error — to a user." (CLAUDE.md)
  - A record from another church is indistinguishable from one that does not
    exist, so a 404 must never hint at what else is there.
  - Every failure is JSON, because the client parses every response as JSON and
    an HTML page during an incident is unreadable to it.
  - Bad input is the caller's 400. A 500 means the server broke.

  No database and no port. The app is exercised directly through supertest.

  ---------------------------------------------------------------------------
  REWRITTEN 2026-12-02, when /api/auth, /api/offerings and /api/income-categories
  were mounted.

  Fourteen cases in this file asserted that those three routers were NOT
  mounted. An unauthenticated request to a mounted path is now a 401 from
  `authenticate`, not a 404 from `notFoundHandler`, so every one of them
  failed. They were translated rather than deleted, and what each was
  protecting is named where it moved to:

  - The byte-identity of the 404 is unchanged as a requirement; only the probe
    paths moved to prefixes that are genuinely unmatched (`/api/q7x2k9`,
    `/nope`). `/api/offerings` is no longer an unmatched path and cannot stand
    in for one.
  - "A written-but-unmounted router must not be distinguishable from one that
    never existed" has no subject left: all three routers are mounted and the
    repository holds no fourth. The rule it generalises to — one absent thing
    is indistinguishable from another — is asserted directly below, over
    unmatched prefixes.
  - `no offering endpoint is reachable` became `every offering endpoint is
    mounted`, which is the opposite assertion about the same list, plus a new
    one the old version did not make: that the 401 is byte-identical across
    every path and id under the mount, so an unauthenticated caller cannot use
    it to learn which ids exist.
  - One case in that list probed `POST /api/auth/sign-in`. There is no
    `sign-in` route; the implemented path is `POST /api/auth/login`
    (BUILD-PLAN 1.3). It passed because it was asking for a route that has
    never existed under any slice, so it proved nothing about the auth router.
    It is replaced by `the auth router's sign-in path`, which asserts both
    halves: `/login` answers, `/sign-in` does not.
  ---------------------------------------------------------------------------
*/

/*
  Paths no router is mounted under and no route declares. Everything that has
  to be true of "an absent thing" is probed through these, so the file keeps
  working when the next slice mounts another router.
*/
const UNMATCHED_PREFIX = "/api/q7x2k9";
const UNMATCHED_PATHS = [UNMATCHED_PREFIX, `${UNMATCHED_PREFIX}/abc`, "/nope", "/api/members"];

/// Set by vitest.config.mts for every run in this package.
const RUNNING_AS = process.env.NODE_ENV;

const ENVELOPE_KEYS = ["code", "message"];

/// Anything that would tell a caller how the server is built or where it lives.
const INTERNALS = [
  "node_modules",
  "src/",
  "src\\",
  ".ts:",
  "at Object.",
  "at Module.",
  "Error:",
  "SELECT",
  "INSERT",
  "prisma",
  "Prisma",
  "postgres",
  "churchId",
  "passwordHash",
  "DATABASE_URL",
  "JWT_SECRET",
];

/// Words the product is never allowed to put in front of a user.
const FORBIDDEN_VOCABULARY = ["tenant", "JWT", "RBAC", "transaction"];

const assertSafeEnvelope = (body: unknown, raw: string) => {
  expect(body).toHaveProperty("error");
  const envelope = (body as { error: Record<string, unknown> }).error;

  for (const key of ENVELOPE_KEYS) expect(envelope).toHaveProperty(key);
  expect(typeof envelope.code).toBe("string");
  expect(typeof envelope.message).toBe("string");

  for (const internal of INTERNALS) {
    expect(raw).not.toContain(internal);
  }
  for (const word of FORBIDDEN_VOCABULARY) {
    expect(String(envelope.message)).not.toContain(word);
  }
  // A stack trace has line/column pairs in it. None may reach the wire.
  expect(raw).not.toMatch(/:\d+:\d+/);
};

describe("the environment a server test runs in", () => {
  it("is NODE_ENV=test, so isProduction is false for every case below", () => {
    expect(RUNNING_AS).toBe("test");
  });
});

describe("an unmatched route", () => {
  it("answers 404 in the envelope, as JSON", async () => {
    const response = await request(app).get("/definitely-not-a-route");

    expect(response.status).toBe(404);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body.error.code).toBe("NOT_FOUND");
    assertSafeEnvelope(response.body, response.text);
  });

  it("answers one unmatched prefix exactly as it answers another", async () => {
    /*
      Two paths, neither of which any router is mounted under. One of them —
      /api/members — is a resource the build plan will add, and the other is
      nonsense. A caller must not be able to tell a path that is coming from a
      path that never will be, because that difference is a map of the backlog.
    */
    const planned = await request(app).get("/api/members");
    const nonsense = await request(app).get(UNMATCHED_PREFIX);

    expect(planned.status).toBe(nonsense.status);
    expect(planned.headers["content-type"]).toBe(nonsense.headers["content-type"]);
    // Byte-identical, not merely the same code.
    expect(planned.text).toBe(nonsense.text);
    expect(planned.headers["content-length"]).toBe(nonsense.headers["content-length"]);
  });

  it("answers a child path of an unmatched prefix the same as the prefix itself", async () => {
    const child = await request(app).get(`${UNMATCHED_PREFIX}/some-id`);
    const prefix = await request(app).get(UNMATCHED_PREFIX);

    expect(child.status).toBe(prefix.status);
    expect(child.text).toBe(prefix.text);
  });

  it("gives up nothing about what does exist", async () => {
    // Deliberately an unmatched path. The earlier version probed
    // /api/offerings, which is now mounted, and its 401 passed the "no auth"
    // assertion only because `UNAUTHORIZED` is upper case.
    const response = await request(app).get(UNMATCHED_PREFIX);

    expect(response.text).not.toContain("health");
    expect(response.text.toLowerCase()).not.toContain("auth");
    expect(response.text.toLowerCase()).not.toContain("offering");
    expect(response.text.toLowerCase()).not.toContain("categor");
    assertSafeEnvelope(response.body, response.text);
  });
});

describe("a method the route does not have", () => {
  // /health is declared GET-only. Express falls through to notFoundHandler, so
  // the answer is a 404 rather than a 405. That is the right answer for this
  // product: a 405 would confirm the path exists.
  it.each(["post", "put", "patch", "delete"] as const)(
    "%s /health answers in the envelope and confirms nothing",
    async (method) => {
      const response = await request(app)[method]("/health");

      expect(response.headers["content-type"]).toMatch(/application\/json/);
      assertSafeEnvelope(response.body, response.text);

      const nonsense = await request(app)[method]("/q7x2k9");
      expect(response.status).toBe(nonsense.status);
      expect(response.body.error.code).toBe(nonsense.body.error.code);
    },
  );
});

describe("a malformed JSON body", () => {
  /*
    The requirement: invalid input is 400, and nothing about the server's
    internals reaches the caller.

    How it is met: express.json() throws a SyntaxError carrying `status: 400`
    and `type: "entity.parse.failed"`, and errorHandler's `clientErrorStatus`
    reads both, so the caller is told the request was wrong rather than that
    the server broke.

    `express.json()` is mounted above the routers, so these refusals happen
    before `authenticate` and the 400 arrives with no token — which is why the
    path below being a mounted router makes no difference to any of them.
  */
  const malformed = '{"name":"Tithe",,}';

  it("is still JSON in the envelope", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(malformed);

    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body).toHaveProperty("error.code");
    expect(response.body).toHaveProperty("error.message");
  });

  it("answers 400 with a client-error code: the caller's mistake, not ours", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(malformed);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
    expect(response.body.error.code).not.toBe("INTERNAL_ERROR");
  });

  it("tells the caller to check what they sent, rather than blaming the server", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(malformed);

    // "Something went wrong on our end. Please try again." invites a retry that
    // will fail the same way, and tells the person it was not their doing.
    expect(response.body.error.message).not.toContain("our end");
    expect(response.body.error.message.toLowerCase()).toContain("check what you sent");
  });

  it("carries no `debug`, and no parser wording at all", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(malformed);

    // CLAUDE.md: never surface a raw error to a user. The parser's own
    // sentence, with its character offset, is one.
    expect(response.body.error).not.toHaveProperty("debug");
    expect(response.text).not.toMatch(/JSON at position/);
    expect(response.text).not.toContain("SyntaxError");
    expect(response.text).not.toContain("double-quoted");
  });

  it("carries only code and message, with nothing extra alongside them", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(malformed);

    expect(Object.keys(response.body)).toEqual(["error"]);
    expect(Object.keys(response.body.error).sort()).toEqual(["code", "message"]);
  });

  it("does not echo the body it failed to parse", async () => {
    // Whatever the treasurer was sending, it must not come back out in an
    // error. A request body is the one place real figures live.
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send('{"transferAmount":"4350000","note":"SENSITIVE-MARKER",,}');

    expect(response.text).not.toContain("SENSITIVE-MARKER");
    expect(response.text).not.toContain("4350000");
  });

  it("leaks no file path, stack frame or SQL in any case", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(malformed);

    for (const internal of INTERNALS) {
      expect(response.text).not.toContain(internal);
    }
  });
});

describe("a body that is not JSON at all", () => {
  // express.json() ignores a body it was not given as JSON, so these two reach
  // the router and are refused there. The envelope is the same either way,
  // which is the point.
  it("text/plain still answers in the envelope", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "text/plain")
      .send("not json");

    expect(response.headers["content-type"]).toMatch(/application\/json/);
    assertSafeEnvelope(response.body, response.text);
  });

  it("an empty body answers in the envelope", async () => {
    const response = await request(app).post("/api/offerings");

    expect(response.headers["content-type"]).toMatch(/application\/json/);
    assertSafeEnvelope(response.body, response.text);
  });
});

describe("what the 404 message carries", () => {
  it("reflects nothing of the request back to the caller", async () => {
    /*
      The message is a constant now. It used to be `No route for ${method}
      ${path}`, so a link could choose the sentence that appeared inside the
      app's error panel, and an internal route name reached someone with no use
      for one.
    */
    /*
      Every probe is a path nothing is mounted under, so what comes back is
      `notFoundHandler`'s constant and nothing else. The marker used to sit
      under /api/offerings; that is a mounted router now and would answer 401
      before the handler ever saw the path, which would have made this case
      pass without probing reflection at all.
    */
    const probes = [
      "/%3Cscript%3Ealert(1)%3C/script%3E",
      `${UNMATCHED_PREFIX}/UNIQUE-REFLECTION-MARKER`,
      "/..%2f..%2fetc%2fpasswd",
    ];

    for (const path of probes) {
      const response = await request(app).get(path);

      expect(response.body.error.message).toBe(
        "We could not find what you were looking for.",
      );
      expect(response.text).not.toContain("script");
      expect(response.text).not.toContain("UNIQUE-REFLECTION-MARKER");
      expect(response.text).not.toContain("passwd");
      expect(response.text).not.toContain("offerings");
    }
  });

  it("is byte-identical for every unmatched path and method", async () => {
    // The isolation rule at the routing layer: a caller must not be able to
    // tell one absent thing from another by the shape of the refusal.
    const bodies = new Set<string>();

    for (const path of UNMATCHED_PATHS) {
      bodies.add((await request(app).get(path)).text);
      bodies.add((await request(app).post(path)).text);
      bodies.add((await request(app).delete(path)).text);
      bodies.add((await request(app).patch(path)).text);
      bodies.add((await request(app).put(path)).text);
    }

    expect(bodies.size).toBe(1);
    // Named, so a change to the constant is a change to this file too, and the
    // isolation suite can assert a record-level refusal against the same text.
    expect([...bodies][0]).toBe(
      '{"error":{"code":"NOT_FOUND","message":"We could not find what you were looking for."}}',
    );
  });

  it("carries no details key, so a refusal cannot be told apart by its shape", async () => {
    // `errorHandler` spreads `details: err.details` for every AppError, and
    // `notFound()` takes no argument, so the key has to be absent rather than
    // present and null. A present-but-null key would be one byte of difference
    // between a missing row and, say, a rejected amount.
    for (const path of UNMATCHED_PATHS) {
      const response = await request(app).get(path);

      expect(Object.keys(response.body)).toEqual(["error"]);
      expect(Object.keys(response.body.error).sort()).toEqual(["code", "message"]);
      expect(response.body.error).not.toHaveProperty("details");
    }
  });

  it("stays a fixed-shape envelope however odd the path", async () => {
    for (const path of ["/..%2f..%2fetc%2fpasswd", "/%00", "/a".repeat(200)]) {
      const response = await request(app).get(path);
      expect(response.headers["content-type"]).toMatch(/application\/json/);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  });
});

describe("every offering endpoint is mounted", () => {
  /*
    The same list the previous version asserted was unreachable, asserted the
    other way round. The frontend's hooks are written against these paths, so
    the README's status table and OfferingApi.tsx both claim they answer.

    401 is the proof of the mount: it can only come from `authenticate`, which
    is the first thing the router runs. A 404 here would mean the path fell
    through to notFoundHandler, which is what it did before this slice.
  */
  const offeringPaths: [string, "get" | "post" | "patch" | "delete"][] = [
    ["/api/offerings", "get"],
    ["/api/offerings", "post"],
    ["/api/offerings/abc", "get"],
    ["/api/offerings/abc/finalize", "post"],
    ["/api/offerings/abc/approve", "post"],
    ["/api/offerings/abc/revisions", "post"],
    ["/api/offerings/abc/comments", "post"],
    ["/api/offerings/abc/categories", "post"],
    ["/api/offerings/abc/categories/def", "patch"],
    ["/api/offerings/abc/categories/def", "delete"],
    ["/api/income-categories", "get"],
    ["/api/income-categories", "post"],
    ["/api/income-categories/abc", "patch"],
    ["/api/income-categories/abc", "delete"],
  ];

  it.each(offeringPaths)(
    "%s (%s) refuses an unauthenticated caller with 401",
    async (path, method) => {
      const response = await request(app)[method](path);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHORIZED");
      assertSafeEnvelope(response.body, response.text);
    },
  );

  it("refuses every one of them with a byte-identical body", async () => {
    /*
      What the old `no offering endpoint is reachable` block was really
      protecting, kept and strengthened: the refusal an unauthenticated caller
      meets must not vary with the path or the id, or it becomes a way to
      enumerate what exists before signing in at all.
    */
    const bodies = new Set<string>();

    for (const [path, method] of offeringPaths) {
      bodies.add((await request(app)[method](path)).text);
    }
    // Ids a caller would try. None of them may change the answer.
    for (const id of ["abc", "seed-living-spring-offering", "../../etc/passwd", "%00"]) {
      bodies.add((await request(app).get(`/api/offerings/${id}`)).text);
    }

    expect(bodies.size).toBe(1);
    expect([...bodies][0]).toBe(
      '{"error":{"code":"UNAUTHORIZED","message":"You are not signed in."}}',
    );
  });

  it("names no record, no church and no role in that refusal", async () => {
    const response = await request(app).get("/api/offerings/abc");

    expect(response.text.toLowerCase()).not.toContain("offering");
    expect(response.text.toLowerCase()).not.toContain("church");
    expect(response.text.toLowerCase()).not.toContain("treasurer");
    expect(response.text.toLowerCase()).not.toContain("abc");
  });
});

describe("the auth router's sign-in path", () => {
  /*
    `POST /api/auth/sign-in` was in the old unreachable list and passed, which
    read as proof the auth router was unmounted. It was not: there has never
    been a `sign-in` route under any slice. BUILD-PLAN 1.3 names
    `POST /api/auth/login`, and that is what auth.router.ts declares.

    So the old case asserted a typo. Both halves are asserted here, because a
    404 on its own cannot tell "wrong path" from "router not mounted".
  */
  it("is /login, which answers rather than falling through", async () => {
    const response = await request(app).post("/api/auth/login").send({});

    // 400 from `validate`, which only runs if the route matched. No database
    // is reached: validation refuses the empty body before the user lookup.
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("is not /sign-in, which is an unmatched path like any other", async () => {
    const signIn = await request(app).post("/api/auth/sign-in").send({});
    const nonsense = await request(app).post(UNMATCHED_PREFIX);

    expect(signIn.status).toBe(404);
    expect(signIn.text).toBe(nonsense.text);
  });
});

describe("the other client errors express.json raises", () => {
  it("an oversized body answers 413, not 500", async () => {
    // express.json()'s default limit is 100kb, and it throws with status 413.
    const tooLarge = JSON.stringify({ notes: "x".repeat(200_000) });

    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .send(tooLarge);

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("REQUEST_TOO_LARGE");
    expect(response.body.error).not.toHaveProperty("debug");
    // The body it refused must not come back out.
    expect(response.text).not.toContain("xxxx");
  });

  it("an unsupported charset answers 415, not 500", async () => {
    // Has to be a charset iconv-lite genuinely does not know. utf-7 and
    // iso-8859-* are decoded without complaint; a made-up name is not.
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json; charset=not-a-charset")
      .send("{}");

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("UNSUPPORTED_FORMAT");
    expect(response.body.error).not.toHaveProperty("debug");
    expect(response.text).not.toContain("not-a-charset");
  });

  it("an unsupported content-encoding answers 415, not 500", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "bogus")
      .send("{}");

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("UNSUPPORTED_FORMAT");
    expect(response.text).not.toContain("bogus");
  });

  it("a body that decodes to nothing readable answers 400", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set("Content-Type", "application/json; charset=utf-32")
      .send("{}");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("no client error ever carries a 500 code or a debug key", async () => {
    const cases: [string, string][] = [
      ["application/json", '{"a":,}'],
      ["application/json; charset=not-a-charset", "{}"],
    ];

    for (const [contentType, body] of cases) {
      const response = await request(app)
        .post("/api/offerings")
        .set("Content-Type", contentType)
        .send(body);

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
      expect(response.body.error.code).not.toBe("INTERNAL_ERROR");
      expect(response.body.error).not.toHaveProperty("debug");
    }
  });
});
