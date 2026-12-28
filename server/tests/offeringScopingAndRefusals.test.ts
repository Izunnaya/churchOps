import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
/*
  Static imports. vitest hoists `vi.mock` and `vi.hoisted` above the import
  statements, so src/app.ts resolves its prisma import to the recorder below.
  `await import(...)` was the earlier shape and does not compile: this package
  is CommonJS, so a top-level await is a TS1378.
*/
import app from "../src/app";
import { signAccessToken } from "../src/lib/auth";
import { Role } from "../src/generated/prisma/enums";
import { liveSessionRowFor } from "./sessionRowDouble";

/*
  Where each mounted endpoint gets its church from, and which layer refuses
  first — both measured, on a machine with no Postgres.

  ---------------------------------------------------------------------------
  WHAT THIS FILE PROVES, AND WHAT IT DELIBERATELY DOES NOT.

  It proves:
  - Every query a church-owned endpoint issues carries a `churchId`, and that
    `churchId` is the one signed into the session — not one from the body, the
    query string, a header, or the row being reached for.
  - Every row a church-owned endpoint writes carries the same.
  - Which layer answers first. A refusal that arrives before the row is read
    cannot vary with the id, and that is half of "a foreign row is
    indistinguishable from a missing one".

  It does NOT prove that Postgres filters by church. The client below is a
  recorder: it never applies a `where` and never filters anything, precisely
  so it cannot flatter the code. A fake that implemented church filtering
  would pass whether or not the handler asked for it, which is the one thing a
  fake must not do here. End-to-end proof against two real churches is
  tests/offeringsChurchIsolation.test.ts, and that needs a database.

  Read together: this file proves the handler *asks* for the right church, and
  that file proves the database *honours* it. Neither substitutes for the other.
  ---------------------------------------------------------------------------
*/

const SESSION_CHURCH = "church-of-the-caller";
const OTHER_CHURCH = "church-of-someone-else";

type Call = { model: string; operation: string; args: Record<string, unknown> };

const database = vi.hoisted(() => {
  const calls: { model: string; operation: string; args: Record<string, unknown> }[] = [];

  /// A row shaped the way `offeringInclude` asks for it, so `presentOffering`
  /// can run over a create without a database. Every relation is empty: this
  /// file asserts what was asked for and written, never a computed total.
  const asOfferingRow = (data: Record<string, unknown>) => ({
    ...data,
    id: "offering-just-created",
    status: "DRAFT",
    notes: null,
    service: { id: String(data.serviceId), name: "Sunday Service", kind: "SUNDAY_SERVICE", heldOn: new Date("2026-11-01") },
    categories: [],
    revisions: [],
    comments: [],
    recordedBy: null,
    finalizedBy: null,
    approvedBy: null,
    finalizedAt: null,
    approvedAt: null,
    createdAt: new Date("2026-11-01"),
    updatedAt: new Date("2026-11-01"),
  });

  const asIncomeCategoryRow = (data: Record<string, unknown>) => ({
    ...data,
    id: "category-just-created",
    name: String(data.name ?? "Tithe"),
    isCashByDefault: data.isCashByDefault ?? true,
    bucketRatePercent: null,
    sortOrder: 0,
    active: true,
  });

  /*
    Returns the blandest legal answer for each operation and nothing else. A
    read finds nothing, so every id — foreign, missing or malformed — reaches
    the handler's "not found" branch by the same route, and the status that
    comes back is decided by the handler rather than by this file.
  */
  /*
    `authenticate` refuses a session whose `userId` is not the token's `sub`,
    so this recorder has to hand back an account id that matches. It carries
    one, after the prefix, for the same reason the account id carries its
    roles: no mutable state between requests.
  */
  const sessionIdToAccountId = (sessionId: string) => sessionId.slice("session::".length);

  const answerFor = (model: string, operation: string, args: Record<string, unknown>) => {
    /*
      The session check `scopeToChurch` runs above every route (finding F-21).
      It reads the ACCOUNT, not the church, and the roles it finds there
      REPLACE the token's — so the roles have to come from here, not from
      whatever the test signed.

      They are carried in the account id, after a "::", so each request
      describes the account it wants without this file holding mutable state
      between requests. A test that issues three requests as three different
      roles in one case would otherwise be fighting a shared variable.
    */
    if (model === "user" && operation === "findUnique") {
      const id = (args.where as { id: string }).id;
      const roles = (id.split("::")[1] ?? "")
        .split(",")
        .filter((role) => role.length > 0)
        .map((role) => ({ role, departmentId: null }));

      return {
        id,
        churchId: "church-of-the-caller",
        status: "ACTIVE",
        church: { id: "church-of-the-caller", status: "ACTIVE" },
        roles,
      };
    }
    /*
      The session this token names, live, read by `authenticate` on every
      authenticated route (CONVENTIONS section 6). Returned unconditionally, like every
      other answer here: this recorder never applies a `where`, so it cannot be
      the thing that decides a session is revoked, expired or missing. Those
      three are proved against a real row in
      tests/offeringsChurchIsolation.test.ts.
    */
    if (model === "session" && operation === "findUnique") {
      /*
        The row's shape is tests/sessionRowDouble.ts, shared with
        tests/mountedRoutes.test.ts, so `authenticate`'s `select` is written
        down once. It covers the account's status and its church's status as
        well, which `authenticate` reads here for the sake of the two routes
        that never reach `scopeToChurch`.

        It is called, not inlined, at request time: this recorder is inside
        `vi.hoisted`, which runs before the imports, and only a lazy reference
        is safe there.
      */
      return liveSessionRowFor(sessionIdToAccountId((args.where as { id: string }).id));
    }
    /*
      The one read that succeeds, and it succeeds UNCONDITIONALLY — the
      `where` is recorded and then ignored. That is what lets the POST reach
      its create, so the church on the written row can be inspected. If this
      filtered on churchId the test would be asserting this file's logic.
    */
    if (model === "service" && operation === "findFirst") {
      return { id: (args.where as { id: string }).id, churchId: OTHER_CHURCH };
    }
    if (model === "offering" && operation === "create") {
      return asOfferingRow(args.data as Record<string, unknown>);
    }
    if (model === "incomeCategory" && operation === "create") {
      return asIncomeCategoryRow(args.data as Record<string, unknown>);
    }

    if (operation === "findMany") return [];
    if (operation === "count") return 0;
    if (operation === "updateMany" || operation === "deleteMany") return { count: 0 };
    return null;
  };

  const modelProxy = (model: string) =>
    new Proxy(
      {},
      {
        get: (_target, operation: string) =>
          async (args: Record<string, unknown> = {}) => {
            calls.push({ model, operation: String(operation), args });
            return answerFor(model, String(operation), args);
          },
      },
    );

  const client: Record<string, unknown> = {
    $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(clientProxy),
  };

  const clientProxy: Record<string, unknown> = new Proxy(client, {
    get(target, property: string) {
      if (property in target) return target[property];
      if (typeof property !== "string" || property.startsWith("$")) return undefined;
      return modelProxy(property);
    },
  });

  return { calls, client: clientProxy, reset: () => void (calls.length = 0) };
});

vi.mock("../src/lib/prisma", () => ({
  default: database.client,
  prisma: database.client,
}));

/*
  The roles in the token are deliberately the SAME as the ones the recorder
  will hand back for this account, so these cases exercise the roles the
  product grants rather than a disagreement between the two. The disagreement
  itself — a token claiming a role the account no longer holds — is covered in
  tests/mountedRoutes.test.ts, which is where F-21 belongs.

  The account id carries the roles, because `scopeToChurch` now overwrites
  `req.user.roles` from the database and the recorder's only clue to what this
  request wants is the id it is asked for.
*/
/// There is no database here, so no row backs the session these tokens name;
/// the recorder answers live whatever id it is asked for, and carries the
/// account id in that id so `authenticate`'s "this session belongs to this
/// account" check can be satisfied without shared state. The claim itself is
/// not optional: `verifyAccessToken` refuses a token carrying none before any
/// middleware sees it (CONVENTIONS section 6).
const sessionIdFor = (accountId: string) => `session::${accountId}`;

const tokenFor = (...roles: (typeof Role)[keyof typeof Role][]) => {
  const sub = `user-of-the-caller::${roles.join(",")}`;
  return signAccessToken({
    sub,
    sessionId: sessionIdFor(sub),
    churchId: SESSION_CHURCH,
    roles,
    departmentIds: [],
  });
};

const treasurer = tokenFor(Role.TREASURER);
const secretary = tokenFor(Role.SECRETARY);
const pastor = tokenFor(Role.PASTOR);
const usher = tokenFor(Role.USHER);
const roleless = tokenFor();

/// A valid UUID, so the revisions endpoint's validator is satisfied when the
/// case is about something other than the key.
const VALID_KEY = "9f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/*
  Every call except the session check `scopeToChurch` makes on every request.

  ---------------------------------------------------------------------------
  A JUDGEMENT CALL, MADE DELIBERATELY RATHER THAN TRANSLATED.

  Several cases below assert `churchOwnedCalls()` is empty — "the refusal
  arrives before any row is read". When `scopeToChurch` only looked up the
  church, that filter removed one query and the assertion was very nearly
  "no query ran at all". `scopeToChurch` now re-reads the account on every
  request (F-21), so a literal "no query ran" assertion would be false.

  The lazy fix would be to delete those cases. The property they protect is
  still live and still worth protecting, so they are kept and the property is
  stated exactly: **no CHURCH-OWNED row is read before the refusal.** An
  offering, a category, a service — anything whose existence a caller could
  infer from a difference in the answer. `User` is not one of those: it is the
  caller's own account, it is read for every request regardless of path, id or
  outcome, and it therefore cannot distinguish one id from another.

  What was lost by widening the filter is recovered by
  `sessionCheckOnly()` below, which asserts the session check is the ONLY
  query — so "the refusal costs one query and reads nothing else" is still
  pinned, and an endpoint that started reading rows before refusing would
  still fail these cases.
  ---------------------------------------------------------------------------
*/
const churchOwnedCalls = (): Call[] =>
  database.calls.filter((call) => call.model !== "user" && call.model !== "session");

/// The exact call list of a request refused before it reached a row: the two
/// checks every authenticated request makes, and nothing else. `authenticate`
/// reads the session the token names (CONVENTIONS section 6), then `scopeToChurch` reads the
/// account (F-21). Neither is a church-owned row and neither varies with the
/// id asked for, so neither can distinguish a foreign row from a missing one.
const sessionCheckOnly = (): string[] =>
  database.calls.map((call) => `${call.model}.${call.operation}`);

/// What `sessionCheckOnly()` holds for a request refused before it read a row.
const SESSION_AND_ACCOUNT_CHECKS = ["session.findUnique", "user.findUnique"];

beforeEach(() => {
  database.reset();
});

describe("the church every church-owned query carries", () => {
  /*
    Build Spec 16.12 and CLAUDE.md's non-negotiable: "every query is scoped to
    the caller's church on the server. Never from a client-supplied church id."
    Asserted as a property of the whole set rather than endpoint by endpoint,
    so an endpoint added later without a scope fails this without anyone
    having to remember to extend a list.
  */
  const everyEndpoint: [string, () => request.Test][] = [
    ["GET /api/offerings", () => request(app).get("/api/offerings").set(bearer(treasurer))],
    ["GET /api/offerings/:id", () => request(app).get("/api/offerings/an-id").set(bearer(treasurer))],
    [
      "POST /api/offerings",
      () => request(app).post("/api/offerings").set(bearer(treasurer)).send({ serviceId: "a-service" }),
    ],
    [
      "POST /api/offerings/:id/categories",
      () =>
        request(app)
          .post("/api/offerings/an-id/categories")
          .set(bearer(treasurer))
          .send({ incomeCategoryId: "an-income-category", isCash: true }),
    ],
    [
      "PATCH /api/offerings/:id/categories/:categoryId",
      () =>
        request(app)
          .patch("/api/offerings/an-id/categories/a-category")
          .set(bearer(treasurer))
          .send({ name: "Tithe" }),
    ],
    [
      "DELETE /api/offerings/:id/categories/:categoryId",
      () => request(app).delete("/api/offerings/an-id/categories/a-category").set(bearer(treasurer)),
    ],
    ["POST /api/offerings/:id/finalize", () => request(app).post("/api/offerings/an-id/finalize").set(bearer(treasurer))],
    ["POST /api/offerings/:id/approve", () => request(app).post("/api/offerings/an-id/approve").set(bearer(pastor))],
    [
      "POST /api/offerings/:id/comments",
      () => request(app).post("/api/offerings/an-id/comments").set(bearer(pastor)).send({ body: "A question" }),
    ],
    [
      "POST /api/offerings/:id/revisions",
      () =>
        request(app)
          .post("/api/offerings/an-id/revisions")
          .set(bearer(treasurer))
          .send({
            reason: "Late transfer",
            incomeCategoryId: "an-income-category",
            receivedAs: "TRANSFER",
            deltaAmount: "5000",
            idempotencyKey: VALID_KEY,
          }),
    ],
    ["GET /api/income-categories", () => request(app).get("/api/income-categories").set(bearer(treasurer))],
    [
      "POST /api/income-categories",
      () => request(app).post("/api/income-categories").set(bearer(treasurer)).send({ name: "Tithe" }),
    ],
    [
      "PATCH /api/income-categories/:id",
      () => request(app).patch("/api/income-categories/an-id").set(bearer(treasurer)).send({ name: "Tithe" }),
    ],
    ["DELETE /api/income-categories/:id", () => request(app).delete("/api/income-categories/an-id").set(bearer(treasurer))],
  ];

  it.each(everyEndpoint)("%s reads at least one church-owned row", async (_label, send) => {
    // Guards every assertion below from being vacuous: a call list this file
    // never populated would satisfy "every call carries the right church".
    await send();

    expect(churchOwnedCalls().length).toBeGreaterThan(0);
  });

  it.each(everyEndpoint)("%s scopes its first church-owned read", async (_label, send) => {
    await send();

    const [first] = churchOwnedCalls();
    const where = first.args.where as Record<string, unknown> | undefined;

    expect(where, `${first.model}.${first.operation} has no where clause`).toBeDefined();
    expect(where!.churchId).toBe(SESSION_CHURCH);
  });

  it.each(everyEndpoint)("%s names no other church anywhere", async (_label, send) => {
    /*
      The strong form: not just the first read, but every argument of every
      call. OTHER_CHURCH is what the fake's service row claims as its owner, so
      a handler that took the church from the row it found rather than from the
      session would be caught here.
    */
    await send();

    for (const call of churchOwnedCalls()) {
      expect(
        JSON.stringify(call.args),
        `${call.model}.${call.operation}`,
      ).not.toContain(OTHER_CHURCH);
    }
  });
});

describe("a church id the caller supplies", () => {
  /// The same request, with a church of the caller's choosing added in each of
  /// the four places a client can put one.
  it("in the body is ignored on a read", async () => {
    await request(app)
      .post("/api/offerings")
      .set(bearer(treasurer))
      .send({ serviceId: "a-service", churchId: OTHER_CHURCH });

    const lookup = churchOwnedCalls().find((call) => call.model === "service");
    expect((lookup!.args.where as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
  });

  it("in the body is ignored on a write", async () => {
    /*
      The one that would actually move money into the wrong congregation. The
      response is a 201, so the create happened; the assertion is on the church
      that landed on the row.
    */
    const response = await request(app)
      .post("/api/offerings")
      .set(bearer(treasurer))
      .send({ serviceId: "a-service", churchId: OTHER_CHURCH });

    expect(response.status).toBe(201);

    const create = churchOwnedCalls().find(
      (call) => call.model === "offering" && call.operation === "create",
    );
    expect((create!.args.data as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
  });

  it("in the body is ignored when a category is created", async () => {
    const response = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurer))
      .send({ name: "Tithe", churchId: OTHER_CHURCH, sortOrder: 99 });

    expect(response.status).toBe(201);

    const create = churchOwnedCalls().find(
      (call) => call.model === "incomeCategory" && call.operation === "create",
    );
    expect((create!.args.data as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
  });

  it("in the query string is ignored", async () => {
    await request(app)
      .get("/api/offerings")
      .query({ churchId: OTHER_CHURCH, church: OTHER_CHURCH })
      .set(bearer(treasurer));

    for (const call of churchOwnedCalls()) {
      expect((call.args.where as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
    }
  });

  it("in a header is ignored", async () => {
    await request(app)
      .get("/api/offerings")
      .set(bearer(treasurer))
      .set("X-Church-Id", OTHER_CHURCH)
      .set("X-Tenant", OTHER_CHURCH);

    for (const call of churchOwnedCalls()) {
      expect((call.args.where as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
    }
  });

  it("on the row it reached for is ignored", async () => {
    /*
      The fake's service row claims to belong to OTHER_CHURCH. Nothing
      downstream may take the church from it: the offering is created under the
      session's church or not at all.
    */
    await request(app)
      .post("/api/offerings")
      .set(bearer(treasurer))
      .send({ serviceId: "a-service" });

    const create = churchOwnedCalls().find(
      (call) => call.model === "offering" && call.operation === "create",
    );
    expect((create!.args.data as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
  });
});

describe("a role the route does not allow", () => {
  /*
    Route-level role refusals deliberately stay 403, not 404: `authorize()`
    names no row, so every id gets the same answer and nothing is confirmed.
    That is only true while the check runs BEFORE the row is read, which is
    what the second case here asserts.
  */
  const forbiddenCalls: [string, () => request.Test][] = [
    ["an usher listing offerings", () => request(app).get("/api/offerings").set(bearer(usher))],
    ["an usher reading one offering", () => request(app).get("/api/offerings/an-id").set(bearer(usher))],
    [
      "a secretary creating an offering",
      () => request(app).post("/api/offerings").set(bearer(secretary)).send({ serviceId: "a-service" }),
    ],
    [
      "a pastor adding a category",
      () =>
        request(app)
          .post("/api/offerings/an-id/categories")
          .set(bearer(pastor))
          .send({ incomeCategoryId: "an-income-category", isCash: true }),
    ],
    ["a secretary finalizing", () => request(app).post("/api/offerings/an-id/finalize").set(bearer(secretary))],
    ["a treasurer approving", () => request(app).post("/api/offerings/an-id/approve").set(bearer(treasurer))],
    [
      "a secretary recording a revision",
      () =>
        request(app)
          .post("/api/offerings/an-id/revisions")
          .set(bearer(secretary))
          .send({
            reason: "Late transfer",
            incomeCategoryId: "an-income-category",
            receivedAs: "TRANSFER",
            deltaAmount: "5000",
            idempotencyKey: VALID_KEY,
          }),
    ],
    [
      "a secretary reading the rate table",
      () => request(app).get("/api/income-categories").set(bearer(secretary)),
    ],
    [
      "a pastor editing the rate table",
      () => request(app).patch("/api/income-categories/an-id").set(bearer(pastor)).send({ name: "Tithe" }),
    ],
    [
      "a pastor retiring a category",
      () => request(app).delete("/api/income-categories/an-id").set(bearer(pastor)),
    ],
    ["an account holding no role at all", () => request(app).get("/api/offerings").set(bearer(roleless))],
  ];

  it.each(forbiddenCalls)("%s is refused with 403", async (_label, send) => {
    const response = await send();

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
    expect(response.body.error.message).toBe("You do not have access to that.");
  });

  it.each(forbiddenCalls)("%s reads no row before being refused", async (_label, send) => {
    // If a row were read first, the 403 could differ between an id that exists
    // and one that does not — by its timing if nothing else.
    await send();

    expect(churchOwnedCalls()).toEqual([]);
    // And the one query that did run is the session check, nothing more.
    expect(sessionCheckOnly()).toEqual(SESSION_AND_ACCOUNT_CHECKS);
  });

  it("gives the same 403 for a foreign id, a missing id and a malformed one", async () => {
    /*
      Every id here stays inside the route. `../../etc/passwd` is deliberately
      not in the list: superagent normalises it away before the request is
      sent, so the server sees /etc/passwd/finalize, answers 404 from
      notFoundHandler, and the case would be measuring the HTTP client rather
      than this app. Measured, not assumed — it was in this list first and
      produced exactly that.
    */
    const bodies = new Set<string>();

    for (const id of [
      "an-id",
      "seed-everlasting-vine-offering",
      "%00",
      "an id with spaces",
      "9f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      "a".repeat(300),
    ]) {
      const response = await request(app)
        .post(`/api/offerings/${id}/finalize`)
        .set(bearer(secretary));
      bodies.add(`${response.status} ${response.text}`);
    }

    expect(bodies.size).toBe(1);
  });

  it("names no role, no church and no record in the refusal", async () => {
    const response = await request(app).get("/api/offerings").set(bearer(usher));

    expect(response.text.toLowerCase()).not.toContain("usher");
    expect(response.text.toLowerCase()).not.toContain("treasurer");
    expect(response.text.toLowerCase()).not.toContain("role");
    expect(response.text).not.toContain(SESSION_CHURCH);
    expect(response.body.error).not.toHaveProperty("details");
  });
});

describe("the validator is not itself a distinguisher", () => {
  /*
    The ordering hazard: `validate` runs after `authorize` and before the row
    lookup, so a 400 arrives without the offering ever being read. That is
    only safe while the 400 is identical whatever the id — otherwise a caller
    could post a deliberately invalid body at an id and read the difference.
  */
  const invalidBodyCases: [string, (id: string) => request.Test][] = [
    [
      "a category with no name",
      (id) => request(app).post(`/api/offerings/${id}/categories`).set(bearer(treasurer)).send({ name: "" }),
    ],
    [
      "a cash category carrying a transfer amount",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/categories`)
          .set(bearer(treasurer))
          .send({ name: "Tithe", isCash: true, transferAmount: "5000" }),
    ],
    [
      "a revision with no reason",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/revisions`)
          .set(bearer(treasurer))
          .send({ reason: "", deltaAmount: "5000", idempotencyKey: VALID_KEY }),
    ],
    [
      /*
        A too-large amount, not a non-numeric one. A non-numeric amount
        answers 500 rather than 400 today, which is finding F-28 below; it has
        its own block so the defect is pinned loudly instead of being one
        amber row in a table about something else. ₦30,000,000 exceeds the
        Int column ceiling and is refused cleanly, which is what this table
        needs: a genuine 400 from the validator.
      */
      "a revision above the amount ceiling",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/revisions`)
          .set(bearer(treasurer))
          .send({ reason: "Late transfer", deltaAmount: "30000000", idempotencyKey: VALID_KEY }),
    ],
    [
      "a comment with an empty body",
      (id) => request(app).post(`/api/offerings/${id}/comments`).set(bearer(pastor)).send({ body: "   " }),
    ],
    [
      /*
        Moved from PATCH to POST /:id/rates in slice T-0: a rate is appended,
        never edited, so the PATCH no longer accepts one at all. The property
        this case exists for is unchanged — the validator refuses before any
        church-owned row is read, so a bad body cannot probe which rows exist.
      */
      "a rate above 100",
      (id) =>
        request(app)
          .post(`/api/income-categories/${id}/rates`)
          .set(bearer(treasurer))
          .send({ ratePercent: "140" }),
    ],
  ];

  it.each(invalidBodyCases)("%s answers 400", async (_label, send) => {
    const response = await send("an-id");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it.each(invalidBodyCases)("%s answers the same 400 whatever the id", async (_label, send) => {
    const foreign = await send("seed-everlasting-vine-offering");
    const missing = await send("q7x2k9-no-such-row");
    const malformed = await send("not%20an%20id");

    expect(foreign.status).toBe(missing.status);
    expect(foreign.text).toBe(missing.text);
    expect(foreign.text).toBe(malformed.text);
  });

  it.each(invalidBodyCases)("%s writes nothing and reads no row", async (_label, send) => {
    await send("an-id");

    expect(churchOwnedCalls()).toEqual([]);
    expect(sessionCheckOnly()).toEqual(SESSION_AND_ACCOUNT_CHECKS);
  });

  it("echoes no figure from the body it refused", async () => {
    const response = await request(app)
      .post("/api/offerings/an-id/revisions")
      .set(bearer(treasurer))
      .send({
        reason: "",
        // A valid amount, so this case measures echoing rather than the
        // non-numeric 500 of F-28 below.
        deltaAmount: "4350000",
        incomeCategoryId: "SENSITIVE-MARKER",
        receivedAs: "TRANSFER",
        idempotencyKey: VALID_KEY,
      });

    expect(response.status).toBe(400);
    expect(response.text).not.toContain("SENSITIVE-MARKER");
    expect(response.text).not.toContain("4350000");
  });
});

describe("FINDING F-28: an amount that is not a number answers 500, not 400", () => {
  /*
    ---------------------------------------------------------------------------
    THESE CASES FAIL. THE CODE IS WRONG, NOT THE TEST.

    The requirement, from CLAUDE.md and from this repository's own
    tests/errorEnvelope.test.ts: "Bad input is the caller's 400. A 500 means
    the server broke", and a refusal must "tell the caller to check what they
    sent, rather than blaming the server". A 500 reading "Something went wrong
    on our end. Please try again." invites a retry that will fail identically
    and tells the Treasurer it was not her doing.

    What happens instead. `OfferingController.ts` builds both amount validators
    as `z.string().regex(...).refine(withinColumnCeiling, ...)`, and
    `withinColumnCeiling` calls `nairaToKobo`, which is documented to THROW on
    a string that is not an amount. Zod 4 runs every check on a string schema
    rather than stopping at the first failure, so the refinement is handed the
    very input the regex just rejected. `safeParse` does not catch an exception
    thrown inside a refinement, so `validate()` throws a raw Error and
    `errorHandler` answers 500.

    Reduced to a unit, outside HTTP, and measured on zod 4.6.5:

      signedAmount.safeParse("3,500")        -> THROWS  Not an amount: 3,500
      signedAmount.safeParse("five")         -> THROWS  Not an amount: five
      signedAmount.safeParse("")             -> THROWS  Not an amount:
      signedAmount.safeParse("3500 ")        -> rejects cleanly (nairaToKobo trims)
      signedAmount.safeParse("99999999999")  -> rejects cleanly (parses, then fails the ceiling)

    So it is exactly the NON-NUMERIC inputs that break, and those are the ones
    a person actually types: a comma-grouped figure copied off the counting
    sheet, a naira sign, or a field cleared to empty.

    Affected, because both validators are built the same way:
      POST  /api/offerings/:id/revisions            deltaAmount
      POST  /api/offerings/:id/categories           transferAmount
      PATCH /api/offerings/:id/categories/:catId    transferAmount

    Not fixed here: QA does not edit src/. The shape of the fix is a decision
    for the engineer — `.refine` that returns false instead of throwing, a
    `superRefine` guarded on the earlier issue, or splitting the ceiling check
    out of the schema — and the choice interacts with the reopened Int-ceiling
    decision (CONVENTIONS section 6, finding F-13).
    ---------------------------------------------------------------------------
  */
  const nonNumericAmounts = ["3,500", "five thousand", "₦3500", "", "3500.00.00"];

  it.each(nonNumericAmounts)(
    "a revision deltaAmount of %j is the caller's 400",
    async (deltaAmount) => {
      const response = await request(app)
        .post("/api/offerings/an-id/revisions")
        .set(bearer(treasurer))
        .send({ reason: "Late transfer", deltaAmount, idempotencyKey: VALID_KEY });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("BAD_REQUEST");
    },
  );

  it.each(nonNumericAmounts)(
    "a transfer category amount of %j is the caller's 400",
    async (transferAmount) => {
      const response = await request(app)
        .post("/api/offerings/an-id/categories")
        .set(bearer(treasurer))
        .send({ name: "Tithe", isCash: false, transferAmount });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("BAD_REQUEST");
    },
  );

  it("does not blame the server for a comma in an amount", async () => {
    const response = await request(app)
      .post("/api/offerings/an-id/revisions")
      .set(bearer(treasurer))
      .send({ reason: "Late transfer", deltaAmount: "3,500", idempotencyKey: VALID_KEY });

    expect(response.body.error.message).not.toContain("our end");
  });

  it("does not echo the amount it could not read", async () => {
    /*
      The one assertion here that passes today, and worth keeping: the 500
      branch logs the raw error in full and sends none of it, so the figure
      does not come back out even though the status is wrong.
    */
    const response = await request(app)
      .post("/api/offerings/an-id/revisions")
      .set(bearer(treasurer))
      .send({ reason: "Late transfer", deltaAmount: "4,350,000", idempotencyKey: VALID_KEY });

    expect(response.text).not.toContain("4,350,000");
    expect(response.text).not.toContain("Not an amount");
  });

  it("writes nothing, whichever status it answers with", async () => {
    // The saving grace: the throw happens in `validate`, above the handler, so
    // no row is touched. That is what makes this a wrong-status defect rather
    // than a money defect.
    await request(app)
      .post("/api/offerings/an-id/revisions")
      .set(bearer(treasurer))
      .send({ reason: "Late transfer", deltaAmount: "3,500", idempotencyKey: VALID_KEY });

    expect(churchOwnedCalls()).toEqual([]);
  });
});

describe("the revision endpoint's idempotency key", () => {
  /*
    `idempotencyKey` is `z.string().trim().uuid(...)`. In zod 4 that is RFC
    9562 conformance, not "a 36-character hex string with dashes": the version
    nibble and the variant nibble are both checked. Measured below rather than
    assumed, because the key is what stops a double tap recording a late
    transfer twice, and a client whose generator is not RFC-conformant would
    be refused on every retry with a message that tells the Treasurer to
    reload — which would never help.

    `crypto.randomUUID()`, which frontend/src/api/OfferingApi.tsx uses, is a
    conformant v4 and is accepted. The cases that are not are recorded here so
    the constraint is a decision rather than a surprise.
  */
  const postKey = (idempotencyKey: string) =>
    request(app)
      .post("/api/offerings/an-id/revisions")
      .set(bearer(treasurer))
      .send({
        reason: "Late transfer",
        incomeCategoryId: "an-income-category",
        receivedAs: "TRANSFER",
        deltaAmount: "5000",
        idempotencyKey,
      });

  it("accepts an RFC-conformant v4, which is what the client generates", async () => {
    const response = await postKey("9f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d");

    // Past the validator, so the handler's own answer — here a 404, because
    // the recorder finds no offering.
    expect(response.status).not.toBe(400);
  });

  it("accepts the uuid crypto.randomUUID actually produces", async () => {
    const response = await postKey(crypto.randomUUID());

    expect(response.status).not.toBe(400);
  });

  it("refuses a uuid whose variant nibble is not RFC 9562", async () => {
    // Everything about this string is a uuid except the 17th hex digit, which
    // is 0 rather than one of 8, 9, a, b.
    const response = await postKey("9f1b2c3d-4e5f-4a6b-0c7d-9e0f1a2b3c4d");

    expect(response.status).toBe(400);
    expect(response.body.error.details.fields.idempotencyKey).toBe(
      "This correction could not be saved. Reload the page and try again.",
    );
  });

  it("refuses a uuid whose version nibble is not a known version", async () => {
    const response = await postKey("9f1b2c3d-4e5f-0a6b-8c7d-9e0f1a2b3c4d");

    expect(response.status).toBe(400);
  });

  it("refuses a cuid, which is what every id in this schema actually is", async () => {
    /*
      Worth stating plainly: the ids on these rows are cuids, and the
      idempotency key is the one field that must be a uuid. Anyone generating
      the key the way the rest of the app generates an id is refused.
    */
    const response = await postKey("clz1abcd0000abcdefghijkl");

    expect(response.status).toBe(400);
  });

  it("refuses all of those identically, whatever the offering id", async () => {
    const bodies = new Set<string>();

    for (const id of ["an-id", "seed-everlasting-vine-offering", "q7x2k9"]) {
      const response = await request(app)
        .post(`/api/offerings/${id}/revisions`)
        .set(bearer(treasurer))
        .send({
          reason: "Late transfer",
          incomeCategoryId: "an-income-category",
          receivedAs: "TRANSFER",
          deltaAmount: "5000",
          idempotencyKey: "not-a-uuid",
        });
      bodies.add(`${response.status} ${response.text}`);
    }

    expect(bodies.size).toBe(1);
  });

  it("writes nothing when the key is refused", async () => {
    await postKey("not-a-uuid");

    expect(churchOwnedCalls()).toEqual([]);
    expect(sessionCheckOnly()).toEqual(SESSION_AND_ACCOUNT_CHECKS);
  });
});

describe("a list run by a caller whose church holds nothing", () => {
  /*
    The recorder answers every findMany with an empty array, so these cases
    are not proof that another church's rows are filtered out — that needs a
    database. What they do prove is that the endpoints answer from a scoped
    query and from nothing else: no fallback list, no unscoped count, no
    "helpful" suggestion assembled somewhere the where clause does not reach.
  */
  it("GET /api/offerings returns an empty page and counts with the same scope", async () => {
    const response = await request(app).get("/api/offerings").set(bearer(treasurer));

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.page.total).toBe(0);

    const operations = churchOwnedCalls().map((call) => `${call.model}.${call.operation}`);
    expect(operations).toEqual(["offering.findMany", "offering.count"]);
    for (const call of churchOwnedCalls()) {
      expect((call.args.where as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
    }
  });

  it("GET /api/offerings keeps its scope when a status filter is applied", async () => {
    const response = await request(app)
      .get("/api/offerings")
      .query({ status: "APPROVED" })
      .set(bearer(treasurer));

    expect(response.status).toBe(200);
    for (const call of churchOwnedCalls()) {
      const where = call.args.where as Record<string, unknown>;
      expect(where.churchId).toBe(SESSION_CHURCH);
      expect(where.status).toBe("APPROVED");
    }
  });

  it("GET /api/income-categories returns an empty list from one scoped query", async () => {
    const response = await request(app).get("/api/income-categories").set(bearer(treasurer));

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);

    const operations = churchOwnedCalls().map((call) => `${call.model}.${call.operation}`);
    expect(operations).toEqual(["incomeCategory.findMany"]);
  });

  it("the duplicate-name check on a new category is scoped too", async () => {
    /*
      Build Spec 16.12 names duplicate checks explicitly. "Tithe" exists in
      both churches in the fixtures, so a check that forgot its scope would
      refuse a perfectly legal category because another congregation already
      had one by that name — and in doing so would confirm that congregation
      exists.
    */
    await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurer))
      .send({ name: "Tithe" });

    const duplicateCheck = churchOwnedCalls().find(
      (call) => call.model === "incomeCategory" && call.operation === "findFirst",
    );

    expect(duplicateCheck).toBeDefined();
    expect((duplicateCheck!.args.where as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
  });

  it("the sort-order count on a new category is scoped too", async () => {
    await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurer))
      .send({ name: "Tithe" });

    const count = churchOwnedCalls().find(
      (call) => call.model === "incomeCategory" && call.operation === "count",
    );

    expect(count).toBeDefined();
    expect((count!.args.where as Record<string, unknown>).churchId).toBe(SESSION_CHURCH);
  });
});

describe("what a row the caller cannot have looks like", () => {
  /*
    The recorder finds nothing for any id, so every one of these is the
    handler's "not found" branch. That makes it the right place to assert the
    SHAPE of that refusal — one constant, no details key, identical to the
    unmatched-route body — and leaves "a foreign row really does reach this
    branch" to the database-backed suite.
  */
  const lookups: [string, (id: string) => request.Test][] = [
    ["GET /api/offerings/:id", (id) => request(app).get(`/api/offerings/${id}`).set(bearer(treasurer))],
    [
      "POST /api/offerings/:id/categories",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/categories`)
          .set(bearer(treasurer))
          .send({ incomeCategoryId: "an-income-category", isCash: true }),
    ],
    [
      "PATCH /api/offerings/:id/categories/:categoryId",
      (id) =>
        request(app)
          .patch(`/api/offerings/${id}/categories/a-category`)
          .set(bearer(treasurer))
          .send({ name: "Tithe" }),
    ],
    [
      "DELETE /api/offerings/:id/categories/:categoryId",
      (id) => request(app).delete(`/api/offerings/${id}/categories/a-category`).set(bearer(treasurer)),
    ],
    ["POST /api/offerings/:id/finalize", (id) => request(app).post(`/api/offerings/${id}/finalize`).set(bearer(treasurer))],
    ["POST /api/offerings/:id/approve", (id) => request(app).post(`/api/offerings/${id}/approve`).set(bearer(pastor))],
    [
      "POST /api/offerings/:id/comments",
      (id) => request(app).post(`/api/offerings/${id}/comments`).set(bearer(pastor)).send({ body: "A question" }),
    ],
    [
      "POST /api/offerings/:id/revisions",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/revisions`)
          .set(bearer(treasurer))
          .send({
            reason: "Late transfer",
            incomeCategoryId: "an-income-category",
            receivedAs: "TRANSFER",
            deltaAmount: "5000",
            idempotencyKey: VALID_KEY,
          }),
    ],
    /*
      `POST /api/offerings` with a foreign `serviceId` belongs in this list by
      requirement and is NOT in it by honesty: the recorder answers the service
      lookup unconditionally, so the handler never reaches its `notFound()`
      branch here and a case asserting 404 would be asserting this file's
      stub. The scope on that lookup is proved above; that its 404 is
      byte-identical to a missing service's is proved in
      tests/offeringsChurchIsolation.test.ts, against two real churches.
    */
    [
      "PATCH /api/income-categories/:id",
      (id) => request(app).patch(`/api/income-categories/${id}`).set(bearer(treasurer)).send({ name: "Tithe" }),
    ],
    ["DELETE /api/income-categories/:id", (id) => request(app).delete(`/api/income-categories/${id}`).set(bearer(treasurer))],
  ];

  /// The exact bytes `notFoundHandler` sends for a path no router claims.
  const UNMATCHED_ROUTE_BODY =
    '{"error":{"code":"NOT_FOUND","message":"We could not find what you were looking for."}}';

  it("is the unmatched-route body, to the byte, on every lookup", async () => {
    /*
      `POST /api/offerings` is the one that reaches a *service*, not an
      offering, and its refusal has to read the same: a service in another
      church must be as absent as an offering in another church.
    */
    for (const [label, send] of lookups) {
      const response = await send("some-id");

      expect(response.status, label).toBe(404);
      expect(response.text, label).toBe(UNMATCHED_ROUTE_BODY);
    }
  });

  it("matches what an unmatched route actually sends, read from the app", async () => {
    // Not hardcoded twice: the constant above is compared with the live body,
    // so a change to NOT_FOUND_MESSAGE breaks this rather than drifting.
    const unmatched = await request(app).get("/api/q7x2k9");

    expect(unmatched.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("carries no details key on any of them", async () => {
    for (const [label, send] of lookups) {
      const response = await send("some-id");

      expect(Object.keys(response.body.error).sort(), label).toEqual(["code", "message"]);
      expect(response.body.error, label).not.toHaveProperty("details");
    }
  });

  it("writes nothing on any of them", async () => {
    for (const [label, send] of lookups) {
      database.reset();
      await send("some-id");

      const writes = churchOwnedCalls().filter((call) =>
        ["create", "createMany", "update", "updateMany", "delete", "deleteMany", "upsert"].includes(
          call.operation,
        ),
      );
      expect(writes.map((write) => `${write.model}.${write.operation}`), label).toEqual([]);
    }
  });
});
