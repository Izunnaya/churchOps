import request from "supertest";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";
/*
  Static imports, and they still see the mock below: vitest hoists every
  `vi.mock` call and every `vi.hoisted` block above the import statements, so
  by the time src/app.ts is evaluated its prisma import already resolves to the
  recorder. `await import(...)` was the earlier shape here and it does not
  compile — this package is CommonJS, so a top-level await is a TS1378.
*/
import app from "../src/app";
import { env } from "../src/lib/env";
import { signAccessToken } from "../src/lib/auth";
import { Role, UserStatus, ChurchStatus } from "../src/generated/prisma/enums";
import { liveSessionRowFor } from "./sessionRowDouble";

/*
  What mounting three routers changed about the app itself, measured on the
  wire: the health probe, the security headers, and the CORS allow-list.

  ---------------------------------------------------------------------------
  WHY THE DATABASE CLIENT IS REPLACED HERE RATHER THAN CONNECTED TO.

  Two of these requirements cannot be asserted against a real database at all:

  - "/health runs no query." A passing request against a working database
    proves nothing — the query would succeed and the test would be green. The
    only way to see a query that must not happen is to make every query
    observable, so the client below records each call and the assertion is on
    the count.
  - "helmet's headers are on a 500." A 500 has to be provoked. With a healthy
    database the 500 branch is unreachable from outside, and provoking it by
    stopping Postgres is not a test anyone can re-run.

  Nothing about church scoping is asserted in this file. A replaced client
  cannot prove that Postgres filters by church, and pretending otherwise is
  the one mistake a fake must not make. That is
  tests/offeringsChurchIsolation.test.ts, which needs a real database.
  ---------------------------------------------------------------------------
*/

/*
  Hoisted so vi.mock can reach it. Every property access on the client is
  recorded, including the ones that are never called, because "did anything
  touch the database" is the question and a getter is where the answer starts.
*/
const database = vi.hoisted(() => {
  const calls: string[] = [];
  let accountLookupFails = false;
  let accountIsReachable = false;

  const client: Record<string, unknown> = {
    /*
      `authenticate` reads the session this token names, on every
      authenticated route (CONVENTIONS section 6), so it is the FIRST query of any
      request that gets past the signature check. It answers live here
      unconditionally: a signed-out, aged-out or unknown session is proved
      against a real row in tests/offeringsChurchIsolation.test.ts, and a stub
      deciding it would be asserting this file's own logic.
    */
    session: {
      findUnique: async () => {
        calls.push("session.findUnique");
        /*
          The row's shape is tests/sessionRowDouble.ts, shared with
          tests/offeringScopingAndRefusals.test.ts, so `authenticate`'s
          `select` — the session, the account's status and the church's
          status — is written down once rather than in both fakes.

          Called at request time rather than inlined: this client is built
          inside `vi.hoisted`, which runs before the imports, so only a lazy
          reference to an imported binding is safe.
        */
        return liveSessionRowFor("test-user");
      },
    },
    /*
      `scopeToChurch` reads the ACCOUNT, not the church (finding F-21): one
      query returns the account's status, its church's status and the roles the
      database holds now, because a signed token is a 15-minute snapshot and a
      revoked Pastor must not still be able to approve an offering. This stub
      shape follows that select exactly.
    */
    user: {
      findUnique: async (args: { where: { id: string } }) => {
        calls.push("user.findUnique");
        if (accountLookupFails) {
          /*
            Shaped like the failure this branch exists for: a Prisma error
            naming the host, the user and an absolute source path. None of it
            may reach the caller, and the headers must still be set.
          */
          throw new Error(
            "\nInvalid `prisma.user.findUnique()` invocation in\n" +
              "C:/Users/MichaelUgorji/Desktop/Projects/Church-ops/server/src/lib/prisma.ts:12:20\n" +
              "Can't reach database server at `db.example.internal:5432`",
          );
        }
        if (!accountIsReachable) return null;
        return {
          id: args.where.id,
          // A literal, not the module const below: this block is hoisted
          // above every other statement in the file.
          churchId: "test-church",
          status: UserStatus.ACTIVE,
          church: { id: "test-church", status: ChurchStatus.ACTIVE },
          roles: [{ role: Role.TREASURER, departmentId: null }],
        };
      },
    },
  };

  /// Any model this suite has not named explicitly records the call and then
  /// fails loudly, so a handler reaching further than expected is visible
  /// rather than silently returning undefined.
  const recordingClient = new Proxy(client, {
    get(target, property: string) {
      if (property in target) return target[property];
      calls.push(`${String(property)}.<accessed>`);
      return new Proxy(
        {},
        {
          get: (_inner, operation: string) => async () => {
            calls.push(`${String(property)}.${String(operation)}`);
            throw new Error(
              `tests/mountedRoutes.test.ts does not stub ${String(property)}.${String(operation)}`,
            );
          },
        },
      );
    },
  });

  return {
    calls,
    client: recordingClient,
    reset: () => {
      calls.length = 0;
      accountLookupFails = false;
      accountIsReachable = false;
    },
    /// Makes `scopeToChurch`'s one query throw, which is the only way in from
    /// outside to errorHandler's 500 branch.
    failAccountLookup: () => {
      accountLookupFails = true;
    },
    /// Lets the session through `scopeToChurch`, so a case can reach a layer
    /// past it. Off by default, which is how the R1 cases below get their 403.
    allowTheAccount: () => {
      accountIsReachable = true;
    },
  };
});

vi.mock("../src/lib/prisma", () => ({
  default: database.client,
  prisma: database.client,
}));

/// The session id every token in this file names. No row backs it — this
/// suite has no database — and the stub above answers live whatever is asked
/// for. The claim is still required: `verifyAccessToken` refuses a token
/// carrying none before any middleware runs (CONVENTIONS section 6).
const SESSION_ID = "test-session";

/// A signed, unexpired session. Everything after `authenticate` needs one, and
/// signing it here is how the 403/500 branches become reachable without a
/// sign-in round trip.
const treasurerToken = signAccessToken({
  sub: "test-user",
  sessionId: SESSION_ID,
  churchId: "test-church",
  roles: [Role.TREASURER],
  departmentIds: [],
});

/*
  helmet's defaults, as this version sets them. Listed by name rather than
  checked as "some headers are present", because the point of putting helmet
  first was that these specific protections reach the refusals too, and a
  loosened default would otherwise pass unnoticed.
*/
const HELMET_HEADERS: [string, string][] = [
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "SAMEORIGIN"],
  ["referrer-policy", "no-referrer"],
  ["strict-transport-security", "max-age=31536000; includeSubDomains"],
  ["cross-origin-opener-policy", "same-origin"],
  ["cross-origin-resource-policy", "same-origin"],
  ["x-permitted-cross-domain-policies", "none"],
  ["x-download-options", "noopen"],
  ["x-dns-prefetch-control", "off"],
];

const ALLOWED_ORIGIN = env.corsOrigins[0];
const DISALLOWED_ORIGIN = "https://offerings.attacker.example";

beforeEach(() => {
  database.reset();
});

describe("GET /health after the routers were mounted", () => {
  it("still answers 200 with a plain ok", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.text).toBe('{"status":"ok"}');
  });

  it("still runs no query", async () => {
    /*
      Guards the comment above app.get("/health"). A liveness probe that fails
      when Postgres is down answers a different question from the one the
      deployment platform is asking, and the three routers mounted beside it
      are the reason someone might reach for a query here.
    */
    await request(app).get("/health");

    expect(database.calls).toEqual([]);
  });

  it("is unaffected by a database that cannot be reached", async () => {
    database.failAccountLookup();

    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(database.calls).toEqual([]);
  });
});

describe("the security headers", () => {
  /*
    F-06 and F-07 were closed by putting helmet() first. "First" is the whole
    claim, and it is only observable on a response that never reaches a
    router: a 404 from notFoundHandler, a 401 from authenticate, and a 500
    from errorHandler.
  */
  const responses: [string, () => Promise<request.Response>][] = [
    ["a 200", () => request(app).get("/health")],
    ["a 404", () => request(app).get("/api/q7x2k9")],
    ["a 401", () => request(app).get("/api/offerings")],
    [
      "a 500",
      async () => {
        database.failAccountLookup();
        return request(app)
          .get("/api/offerings")
          .set("Authorization", `Bearer ${treasurerToken}`);
      },
    ],
  ];

  it.each(responses)("are all present on %s", async (_label, send) => {
    const response = await send();

    for (const [header, value] of HELMET_HEADERS) {
      expect(response.headers[header], header).toBe(value);
    }
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
  });

  it.each(responses)("leave no x-powered-by on %s", async (_label, send) => {
    const response = await send();

    expect(response.headers).not.toHaveProperty("x-powered-by");
  });

  it("the 500 case really is a 500, so the row above is not vacuous", async () => {
    database.failAccountLookup();

    const response = await request(app)
      .get("/api/offerings")
      .set("Authorization", `Bearer ${treasurerToken}`);

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("INTERNAL_ERROR");
  });

  it("sends nothing of the failure itself on that 500", async () => {
    database.failAccountLookup();

    const response = await request(app)
      .get("/api/offerings")
      .set("Authorization", `Bearer ${treasurerToken}`);

    // Everything the planted Prisma error carries.
    expect(response.text).not.toContain("db.example.internal");
    expect(response.text).not.toContain("prisma.ts");
    expect(response.text).not.toContain("C:/Users");
    expect(response.text).not.toContain("findUnique");
    expect(response.text).not.toMatch(/:\d+:\d+/);
    // NODE_ENV is "test", so the development-only debug key must be absent.
    expect(response.body.error).not.toHaveProperty("debug");
  });
});

describe("the CORS allow-list", () => {
  it("short-circuits a preflight from a disallowed origin with a bare 204", async () => {
    const response = await request(app)
      .options("/api/offerings")
      .set("Origin", DISALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "POST");

    expect(response.status).toBe(204);
    expect(response.headers).not.toHaveProperty("access-control-allow-origin");
    // The list this app accepts is not published to an origin it refuses.
    expect(response.headers).not.toHaveProperty("access-control-allow-methods");
    expect(response.headers).not.toHaveProperty("access-control-allow-headers");
    expect(response.text).toBe("");
  });

  it("answers that preflight the same way whether the path exists or not", async () => {
    // The short-circuit runs above the routers and above notFoundHandler, so a
    // refused origin cannot use a preflight to find out which paths are
    // mounted. Both are the same bare 204.
    const mounted = await request(app)
      .options("/api/offerings/abc")
      .set("Origin", DISALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "PATCH");
    const unmatched = await request(app)
      .options("/api/q7x2k9")
      .set("Origin", DISALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "PATCH");

    expect(mounted.status).toBe(204);
    expect(unmatched.status).toBe(204);
    expect(mounted.text).toBe(unmatched.text);
    expect(mounted.text).toBe("");
  });

  it("does not reach the router or the database on that preflight", async () => {
    await request(app)
      .options("/api/offerings")
      .set("Origin", DISALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "POST");

    expect(database.calls).toEqual([]);
  });

  it("still answers a preflight from an allowed origin", async () => {
    const response = await request(app)
      .options("/api/offerings")
      .set("Origin", ALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");

    expect(response.status).toBeLessThan(300);
    expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
    expect(response.headers["access-control-allow-methods"]).toBeDefined();
  });

  it("gives an allowed origin its header on an ordinary GET", async () => {
    const response = await request(app).get("/health").set("Origin", ALLOWED_ORIGIN);

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
  });

  it("withholds that header from a disallowed origin on an ordinary GET", async () => {
    /*
      The request is still answered — a simple cross-origin GET is not a
      preflight and short-circuiting it would break nothing but would also
      protect nothing. The missing header is what makes the browser throw the
      response away.
    */
    const response = await request(app).get("/health").set("Origin", DISALLOWED_ORIGIN);

    expect(response.status).toBe(200);
    expect(response.headers).not.toHaveProperty("access-control-allow-origin");
  });

  it("leaves a request with no Origin alone", async () => {
    // Not a browser cross-origin request at all. The short-circuit is gated on
    // the Origin header precisely so a server-to-server OPTIONS, a health
    // checker or curl is not answered with a bare 204.
    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: "ok" });

    const preflight = await request(app)
      .options("/api/offerings")
      .set("Access-Control-Request-Method", "POST");

    /*
      cors answered it, not the short-circuit: Access-Control-Allow-Methods is
      the header the short-circuit exists to withhold, so its presence is the
      proof that branch did not fire. There is still no allow-origin, because
      there was no origin to echo.
    */
    expect(preflight.headers["access-control-allow-methods"]).toBeDefined();
    expect(preflight.headers).not.toHaveProperty("access-control-allow-origin");

    const unmatched = await request(app).get("/api/q7x2k9");
    expect(unmatched.status).toBe(404);
    expect(unmatched.body.error.code).toBe("NOT_FOUND");
  });

  it("does not let a disallowed origin turn a 401 into a readable response", async () => {
    // The refusal itself is still unreadable cross-origin, which is what stops
    // a page on another site probing the mount points from a browser.
    const response = await request(app)
      .get("/api/offerings")
      .set("Origin", DISALLOWED_ORIGIN);

    expect(response.status).toBe(401);
    expect(response.headers).not.toHaveProperty("access-control-allow-origin");
  });
});

describe("the order the mounted routers refuse in", () => {
  /*
    Which layer answers first is an isolation property, not a detail: if the
    role check or the validator ran before the row lookup told the caller
    nothing, a refusal could still differ between a foreign id and a missing
    one. These cases pin the layers that answer before any row is read, so the
    database-backed suite only has to prove the lookup itself.
  */
  it("authenticates before it reads anything", async () => {
    await request(app).get("/api/offerings/seed-living-spring-offering");

    expect(database.calls).toEqual([]);
  });

  it("rejects a token it cannot verify without reading anything", async () => {
    const response = await request(app)
      .get("/api/offerings")
      .set("Authorization", "Bearer not.a.real.token");

    expect(response.status).toBe(401);
    expect(database.calls).toEqual([]);
  });

  it("rejects a token signed with the wrong secret", async () => {
    const forged = jwt.sign(
      { sub: "x", churchId: "test-church", roles: [Role.TREASURER], departmentIds: [] },
      "not-the-signing-secret",
    );

    const response = await request(app)
      .get("/api/offerings")
      .set("Authorization", `Bearer ${forged}`);

    expect(response.status).toBe(401);
    expect(database.calls).toEqual([]);
  });

  it("re-reads the account before it looks at a role or an id", async () => {
    /*
      `scopeToChurch` is mounted above every route in the offerings router, so
      its ONE query is the first query of any authenticated request — whatever
      the role and whatever the id. It reads the account rather than the church
      (finding F-21), because the token's roles are a 15-minute snapshot and a
      revoked Pastor must not still satisfy `authorize(Role.PASTOR)`.

      An account the database does not return is answered 403 "Your access has
      changed." (state R1) and no offering is read. `allowTheAccount` is not
      called here, so that is the branch under test.
    */
    const response = await request(app)
      .get("/api/offerings/seed-living-spring-offering")
      .set("Authorization", `Bearer ${treasurerToken}`);

    /*
      Two queries, in this order and no others: `authenticate`'s session read
      (CONVENTIONS section 6), then `scopeToChurch`'s account read (F-21). The account is still
      read exactly once — the case below pins that — and neither of them is an
      offering.
    */
    expect(database.calls).toEqual(["session.findUnique", "user.findUnique"]);
    expect(response.status).toBe(403);
    expect(response.body.error.message).toBe("Your access has changed.");
  });

  it("reads the account exactly once per request", async () => {
    // One query answers account status, church status and current roles. If a
    // later change split it, this is where the extra round trip shows up.
    // `authenticate`'s session read is a different query about a different
    // row and is counted separately, which is why this filters by name.
    database.allowTheAccount();

    await request(app).get("/api/offerings").set("Authorization", `Bearer ${treasurerToken}`);

    expect(database.calls.filter((call) => call === "user.findUnique")).toHaveLength(1);
  });

  it("takes the roles from the database, not from the token", async () => {
    /*
      The whole point of F-21. The token below is signed with no roles at all;
      the stubbed account holds TREASURER. If `authorize` still read the token
      this would be a 403, and a revoked role would likewise still work for up
      to fifteen minutes.
    */
    database.allowTheAccount();

    const rolelessToken = signAccessToken({
      sub: "test-user",
      sessionId: SESSION_ID,
      churchId: "test-church",
      roles: [],
      departmentIds: [],
    });

    const response = await request(app)
      .get("/api/offerings")
      .set("Authorization", `Bearer ${rolelessToken}`);

    /*
      Getting PAST `authorize` is the whole assertion. What happens next is a
      500, because this file's recorder deliberately stubs no offering read —
      and reaching for one is the proof: the request was allowed through on the
      database's TREASURER grant while its token named no role at all.
    */
    expect(response.status).not.toBe(403);
    expect(database.calls).toContain("offering.findMany");
  });

  it("ignores a role the token claims that the account does not hold", async () => {
    /*
      The mirror, and the one that matters for finance: the token claims
      PASTOR, the account holds only TREASURER, and approval is the Pastor's
      alone. A token-trusting server would let this write an AuditEvent naming
      an approver who no longer holds the office.
    */
    database.allowTheAccount();

    const forgedRoleToken = signAccessToken({
      sub: "test-user",
      sessionId: SESSION_ID,
      churchId: "test-church",
      roles: [Role.PASTOR],
      departmentIds: [],
    });

    const response = await request(app)
      .post("/api/offerings/some-id/approve")
      .set("Authorization", `Bearer ${forgedRoleToken}`);

    expect(response.status).toBe(403);
    expect(response.body.error.message).toBe("You do not have access to that.");
  });

  it("gives the same 403 for every id when the account cannot act", async () => {
    // So a session whose account has been disabled cannot be used to probe
    // which ids exist by reading the refusal.
    const bodies = new Set<string>();

    for (const path of [
      "/api/offerings",
      "/api/offerings/seed-living-spring-offering",
      "/api/offerings/seed-everlasting-vine-offering",
      "/api/offerings/q7x2k9",
      "/api/income-categories",
    ]) {
      const response = await request(app)
        .get(path)
        .set("Authorization", `Bearer ${treasurerToken}`);
      bodies.add(`${response.status} ${response.text}`);
    }

    expect(bodies.size).toBe(1);
    expect([...bodies][0]).toBe(
      '403 {"error":{"code":"FORBIDDEN","message":"Your access has changed."}}',
    );
  });

  it("names no church in that refusal", async () => {
    const response = await request(app)
      .get("/api/offerings")
      .set("Authorization", `Bearer ${treasurerToken}`);

    expect(response.text).not.toContain("test-church");
    expect(response.text).not.toContain("living-spring");
    expect(response.text).not.toContain("suspend");
  });
});
