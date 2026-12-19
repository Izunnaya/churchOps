import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
