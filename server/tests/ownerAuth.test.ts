import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { env } from "../src/lib/env";
import { prisma } from "../src/lib/prisma";
import { hashPassword, signAccessToken } from "../src/lib/auth";
import { signOwnerAccessToken } from "../src/lib/ownerAuth";
import { resetOwnerLoginAttempts } from "../src/middleware/limitOwnerLoginAttempts";
import { PlatformOperatorStatus, Role } from "../src/generated/prisma/enums";

/*
  Platform operator authentication (DEC-14/19, CONVENTIONS section 6):
  POST /api/owner/auth/login and GET /api/owner/auth/me.

  `PlatformOperator` carries no churchId and is reached by its own route and
  its own signing secret, deliberately never shared with the church `User` /
  `/api/auth` surface. This file proves that separation holds at the wire —
  not just that each surface accepts its own token, but that a token from one
  surface is refused by the other, in both directions.

  Runs against the same real database offeringsChurchIsolation.test.ts and
  incomeCategoryDuplicateNames.test.ts do, for the same reason: this suite
  provisions PlatformOperator rows directly through Prisma (there is no
  endpoint that creates one — see ownerAuth.router.ts's own comment on that)
  and signs in against them for real, which an in-memory fake cannot stand in
  for.
*/

const SETUP_TIMEOUT = 60_000;

/*
  A per-case budget for the whole file, following offeringsChurchIsolation and
  incomeCategoryDuplicateNames.

  Several cases here sign in for real, and a sign-in is a bcrypt verify at cost
  12 (~250-400ms, REVIEW-FINDINGS F-19) plus a round trip to a hosted database.
  "leaves the operator's other browsers signed in" does two sign-ins, a logout
  and a refresh — six such trips — and timed out at 5098ms against the 5000ms
  default on a full-suite run while passing in 40s when this file ran alone.
  A test that fails only when the machine is busy teaches people to re-run
  rather than to read.

  Hooks keep their own SETUP_TIMEOUT above; this is the per-case figure only.
*/
vi.setConfig({ testTimeout: 30_000 });

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/// Status plus the exact body text, as offeringsChurchIsolation.test.ts does:
/// two refusals are indistinguishable only if this string matches, which is a
/// stronger claim than "both were 401".
const signatureOf = (response: request.Response) => `${response.status} ${response.text}`;

const ACTIVE_EMAIL = "test-owner-auth-active@platform.example";
const DISABLED_EMAIL = "test-owner-auth-disabled@platform.example";
const PASSWORD = "a-fixture-password-12345";

let activeOperatorId: string;
let disabledOperatorId: string;
let databaseError: unknown = null;

function unsafeDatabaseTarget(): string | null {
  const url = process.env.DATABASE_URL ?? "";
  if (!/\/(?:[^/?]*test[^/?]*)(?:\?|$)/i.test(url)) {
    return "DATABASE_URL does not look like a test database (no 'test' in the database name).";
  }
  if (/-pooler\./.test(url)) {
    return "DATABASE_URL is the pooled connection string; use the direct one.";
  }
  return null;
}

async function emptyFixtureOperators() {
  await prisma.platformOperator.deleteMany({
    where: { email: { in: [ACTIVE_EMAIL, DISABLED_EMAIL] } },
  });
}

beforeAll(async () => {
  const unsafe = unsafeDatabaseTarget();
  if (unsafe !== null) {
    databaseError = new Error(unsafe);
    return;
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    databaseError = error;
    return;
  }

  await emptyFixtureOperators();

  const passwordHash = await hashPassword(PASSWORD);

  const active = await prisma.platformOperator.create({
    data: { email: ACTIVE_EMAIL, passwordHash, status: PlatformOperatorStatus.ACTIVE },
  });
  const disabled = await prisma.platformOperator.create({
    data: { email: DISABLED_EMAIL, passwordHash, status: PlatformOperatorStatus.DISABLED },
  });

  activeOperatorId = active.id;
  disabledOperatorId = disabled.id;
}, SETUP_TIMEOUT);

afterAll(async () => {
  if (databaseError === null) await emptyFixtureOperators();
  await prisma.$disconnect();
});

beforeEach(() => resetOwnerLoginAttempts());

describe("the database this suite needs", () => {
  it("is reachable, because nothing below can be proved without it", () => {
    expect(
      databaseError === null,
      "server/.env.test's DATABASE_URL is unreachable, so every platform " +
        "operator authentication case below was skipped. Point it at a " +
        "database the suite may empty and run `npx prisma migrate deploy` " +
        "against it. Nothing in src/ is implicated.",
    ).toBe(true);
  });
});

const withDatabase = describe.runIf(() => databaseError === null);

withDatabase("POST /api/owner/auth/login", () => {
  it("succeeds for an ACTIVE operator with the right email and password", async () => {
    const response = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: ACTIVE_EMAIL, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(typeof response.body.data.accessToken).toBe("string");
    expect(response.body.data.accessToken.length).toBeGreaterThan(0);
    expect(response.body.data.operator).toEqual({
      id: activeOperatorId,
      email: ACTIVE_EMAIL,
      status: "ACTIVE",
    });
    // Never the hash, never the password, and no field this response did not
    // name explicitly.
    expect(Object.keys(response.body.data.operator).sort()).toEqual(["email", "id", "status"]);
    expect(JSON.stringify(response.body)).not.toContain(PASSWORD);
  });

  it("answers a wrong email, a wrong password, and a disabled operator's right password identically", async () => {
    const wrongEmail = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: "no-such-operator@platform.example", password: PASSWORD });
    const wrongPassword = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: ACTIVE_EMAIL, password: "not-the-right-password" });
    const disabledCorrect = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: DISABLED_EMAIL, password: PASSWORD });

    expect(wrongEmail.status).toBe(401);
    expect(signatureOf(wrongEmail)).toBe(signatureOf(wrongPassword));
    expect(signatureOf(wrongPassword)).toBe(signatureOf(disabledCorrect));

    // No accessToken anywhere in any of the three refusals.
    for (const response of [wrongEmail, wrongPassword, disabledCorrect]) {
      expect(response.body).not.toHaveProperty("data.accessToken");
      expect(response.body.error).toBeDefined();
    }
  });

  it("writes nothing and signs in nobody when the password is wrong", async () => {
    const before = await prisma.platformOperator.findUnique({ where: { id: activeOperatorId } });

    await request(app)
      .post("/api/owner/auth/login")
      .send({ email: ACTIVE_EMAIL, password: "not-the-right-password" });

    const after = await prisma.platformOperator.findUnique({ where: { id: activeOperatorId } });
    expect(after).toEqual(before);
  });

  it("refuses a malformed body with 400, not 401, so a bad request is not mistaken for bad credentials", async () => {
    const noPassword = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: ACTIVE_EMAIL });
    const notAnEmail = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: "not-an-email", password: PASSWORD });

    expect(noPassword.status).toBe(400);
    expect(notAnEmail.status).toBe(400);
  });
});

withDatabase("rate limiting on POST /api/owner/auth/login", () => {
  it("trips the limiter once one email has failed enough times, and answers 429", async () => {
    // MAX_OWNER_ATTEMPTS_PER_EMAIL is 8; each failing attempt here is a wrong
    // password, which still reaches the limiter (it runs before the password
    // check) and still counts.
    let last: request.Response | null = null;
    for (let i = 0; i < 8; i++) {
      last = await request(app)
        .post("/api/owner/auth/login")
        .send({ email: "rate-limit-test-owner@platform.example", password: "wrong" });
      expect(last.status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: "rate-limit-test-owner@platform.example", password: "wrong" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_ATTEMPTS");
    expect(blocked.headers["retry-after"]).toBeDefined();
  }, 30_000);

  it("does not count one email's failures against another email", async () => {
    for (let i = 0; i < 8; i++) {
      await request(app)
        .post("/api/owner/auth/login")
        .send({ email: "rate-limit-test-owner-first@platform.example", password: "wrong" });
    }

    const other = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: "rate-limit-test-owner-second@platform.example", password: "wrong" });

    expect(other.status).toBe(401);
  }, 30_000);
});

withDatabase("GET /api/owner/auth/me", () => {
  it("returns only the signed-in operator's own identity, for a valid token", async () => {
    const login = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: ACTIVE_EMAIL, password: PASSWORD });
    const token = login.body.data.accessToken;

    const response = await request(app).get("/api/owner/auth/me").set(bearer(token));

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      id: activeOperatorId,
      email: ACTIVE_EMAIL,
      status: "ACTIVE",
    });
    expect(JSON.stringify(response.body)).not.toContain(DISABLED_EMAIL);
  });

  it("is refused with no token at all", async () => {
    const response = await request(app).get("/api/owner/auth/me");

    expect(response.status).toBe(401);
  });

  it("is refused with a malformed, garbage token the same way no token at all is refused", async () => {
    const noToken = await request(app).get("/api/owner/auth/me");
    const garbageToken = await request(app)
      .get("/api/owner/auth/me")
      .set(bearer("this-is-not-a-jwt-at-all"));

    expect(garbageToken.status).toBe(401);
    expect(signatureOf(garbageToken)).toBe(signatureOf(noToken));
  });

  it("is refused with an expired operator token", async () => {
    const expiredToken = jwt.sign(
      { sub: activeOperatorId, kind: "platform_operator" },
      env.ownerJwtSecret,
      { expiresIn: "-10s" },
    );

    const response = await request(app).get("/api/owner/auth/me").set(bearer(expiredToken));

    expect(response.status).toBe(401);
  });

  it("is refused for an operator who has since been disabled", async () => {
    const operatorToken = signOwnerAccessToken(disabledOperatorId);

    const response = await request(app).get("/api/owner/auth/me").set(bearer(operatorToken));

    expect(response.status).toBe(401);
  });

  it("the two token types are not interchangeable: a real church access token is refused here", async () => {
    const churchToken = signAccessToken({
      sub: "some-church-user-id",
      churchId: "some-church-id",
      roles: [Role.TREASURER],
      departmentIds: [],
    });

    const response = await request(app).get("/api/owner/auth/me").set(bearer(churchToken));

    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body)).not.toContain(activeOperatorId);
  });

  it("and the reverse: an operator token is refused by an existing church-protected route", async () => {
    const operatorToken = signOwnerAccessToken(activeOperatorId);

    const response = await request(app).get("/api/auth/me").set(bearer(operatorToken));

    expect(response.status).toBe(401);
  });
});

/*
  Staying signed in, and stopping.

  The access token is fifteen minutes on purpose, so these two endpoints are
  the whole reason an operator is not signed out every quarter of an hour. The
  claims that matter are that a refresh token is good exactly once, that a
  revoked or expired one is indistinguishable from an invented one, and that
  signing out of one browser leaves another browser alone.
*/

/// Signs in for real and hands back both halves, so each case below starts
/// from a session the server actually issued rather than a row written here.
async function signInForTokens() {
  const response = await request(app)
    .post("/api/owner/auth/login")
    .send({ email: ACTIVE_EMAIL, password: PASSWORD });

  expect(response.status).toBe(200);
  return {
    accessToken: response.body.data.accessToken as string,
    refreshToken: response.body.data.refreshToken as string,
  };
}

withDatabase("POST /api/owner/auth/refresh", () => {
  it("login issues a refresh token alongside the access token", async () => {
    const { refreshToken } = await signInForTokens();

    expect(typeof refreshToken).toBe("string");
    // 48 random bytes, base64url. Long enough that guessing is not a strategy.
    expect(refreshToken.length).toBeGreaterThanOrEqual(60);

    const stored = await prisma.platformOperatorSession.findUnique({ where: { refreshToken } });
    expect(stored?.operatorId).toBe(activeOperatorId);
    expect(stored?.revokedAt).toBeNull();
  });

  it("exchanges a valid refresh token for a working access token", async () => {
    const { refreshToken } = await signInForTokens();

    const refreshed = await request(app).post("/api/owner/auth/refresh").send({ refreshToken });

    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.operator).toEqual({
      id: activeOperatorId,
      email: ACTIVE_EMAIL,
      status: "ACTIVE",
    });

    /// The point of the whole endpoint: the token it returns opens /me.
    const me = await request(app)
      .get("/api/owner/auth/me")
      .set(bearer(refreshed.body.data.accessToken));

    expect(me.status).toBe(200);
    expect(me.body.data.id).toBe(activeOperatorId);
  });

  it("rotates, so a refresh token is good exactly once", async () => {
    const { refreshToken } = await signInForTokens();

    const first = await request(app).post("/api/owner/auth/refresh").send({ refreshToken });
    expect(first.status).toBe(200);

    const replayed = await request(app).post("/api/owner/auth/refresh").send({ refreshToken });
    expect(replayed.status).toBe(401);

    /// And the token it handed back is a different one, not the same string
    /// returned twice.
    expect(first.body.data.refreshToken).not.toBe(refreshToken);
  });

  it("refuses an invented, a revoked and an expired token identically", async () => {
    const invented = await request(app)
      .post("/api/owner/auth/refresh")
      .send({ refreshToken: "not-a-token-anybody-ever-issued" });

    const { refreshToken: toRevoke } = await signInForTokens();
    await request(app).post("/api/owner/auth/logout").send({ refreshToken: toRevoke });
    const revoked = await request(app)
      .post("/api/owner/auth/refresh")
      .send({ refreshToken: toRevoke });

    const { refreshToken: toExpire } = await signInForTokens();
    await prisma.platformOperatorSession.update({
      where: { refreshToken: toExpire },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await request(app)
      .post("/api/owner/auth/refresh")
      .send({ refreshToken: toExpire });

    expect(invented.status).toBe(401);
    /*
      Byte-identical, not merely all-401. A caller must not be able to tell an
      invented token from one that was real and is finished with — the second
      would confirm that a stolen string had once been a live session.
    */
    expect(signatureOf(revoked)).toBe(signatureOf(invented));
    expect(signatureOf(expired)).toBe(signatureOf(invented));
  });

  it("refuses an operator disabled since the session was issued", async () => {
    const { refreshToken } = await signInForTokens();

    await prisma.platformOperator.update({
      where: { id: activeOperatorId },
      data: { status: PlatformOperatorStatus.DISABLED },
    });

    try {
      const response = await request(app).post("/api/owner/auth/refresh").send({ refreshToken });

      /*
        The reason the access token is short. A disabled operator keeps working
        until their current access token runs out, and then cannot renew — so
        disabling an account takes effect within fifteen minutes without
        anything having to hunt down their sessions.
      */
      expect(response.status).toBe(401);
    } finally {
      await prisma.platformOperator.update({
        where: { id: activeOperatorId },
        data: { status: PlatformOperatorStatus.ACTIVE },
      });
    }
  });

  it("refuses a malformed body with 400, so a bad request is not read as a dead session", async () => {
    const response = await request(app).post("/api/owner/auth/refresh").send({});

    expect(response.status).toBe(400);
  });

  it("will not take a church refresh token", async () => {
    /*
      The two surfaces keep separate session tables, so a church refresh token
      is simply not a row here. This is the session-level half of the token
      separation the cases above prove for access tokens.
    */
    const churchSession = await prisma.session.findFirst({ where: { revokedAt: null } });

    if (churchSession) {
      const response = await request(app)
        .post("/api/owner/auth/refresh")
        .send({ refreshToken: churchSession.refreshToken });

      expect(response.status).toBe(401);
    }
  });
});

withDatabase("POST /api/owner/auth/logout", () => {
  it("revokes the session it was given and answers 204", async () => {
    const { refreshToken } = await signInForTokens();

    const response = await request(app).post("/api/owner/auth/logout").send({ refreshToken });

    expect(response.status).toBe(204);

    const stored = await prisma.platformOperatorSession.findUnique({ where: { refreshToken } });
    expect(stored?.revokedAt).not.toBeNull();
  });

  it("leaves the operator's other browsers signed in", async () => {
    const browserOne = await signInForTokens();
    const browserTwo = await signInForTokens();

    await request(app).post("/api/owner/auth/logout").send({ refreshToken: browserOne.refreshToken });

    const stillGood = await request(app)
      .post("/api/owner/auth/refresh")
      .send({ refreshToken: browserTwo.refreshToken });

    expect(stillGood.status).toBe(200);
  });

  it("answers 204 for a token that was never a session, so nothing is learned from it", async () => {
    const response = await request(app)
      .post("/api/owner/auth/logout")
      .send({ refreshToken: "not-a-token-anybody-ever-issued" });

    expect(response.status).toBe(204);
  });
});
