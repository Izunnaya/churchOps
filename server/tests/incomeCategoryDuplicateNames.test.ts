import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signChurchTokenWithSession } from "./sessionFixtures";
import { Role, UserStatus } from "../src/generated/prisma/enums";

/*
  REVIEW-FINDINGS F-18: PATCH /api/income-categories/:id had no duplicate
  guard at all. POST already checked case-insensitively; a rename did not, so
  a church holding "Tithe" at 10% could rename a second category to "tithe"
  and keep both — the unique index on (churchId, name) is case-sensitive and
  never fired. The two rows then collide onto one bucket-rate key, and which
  one rates an offering becomes Postgres's choice (loadBucketRates has no
  orderBy to make that deterministic either).

  This file proves the fix: PATCH now refuses a rename that collides with
  another category in the same church, case-insensitively, the same way
  POST already does — and that a church may still change the capitals of its
  own name, that two different churches are never compared, and that two
  concurrent renames cannot both land.

  No migration here. CONVENTIONS section 5 Q8 is still open, and
  REVIEW-FINDINGS F-18 is explicit that a unique index on (churchId,
  lower(name)) is the wrong fix while it is — it would harden the free-text
  design Build Spec section 3 replaces with a category_type_id reference.
  This is the PATCH route catching up to what POST already enforced, nothing
  schema-level.

  Runs against the same real database offeringsChurchIsolation.test.ts does,
  for the same reason: only Postgres can prove a unique-index race is
  actually refused, not mocked.
*/

/*
  And it pays the same latency, so it takes the same budget. 17 Dec 2026: the
  concurrent-rename case below passed on its own and timed out at 5000ms inside
  a full run, because it issues a create and two racing patches and one of the
  two has to wait on the other's transaction. That is the case working, not
  hanging. See the same note in offeringsChurchIsolation.test.ts.
*/
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SETUP_TIMEOUT = 60_000;

const CHURCH_A = { id: "test-dup-church-a", slug: "test-dup-living-spring", name: "Living Spring Assembly" };
const CHURCH_B = { id: "test-dup-church-b", slug: "test-dup-everlasting-vine", name: "The Everlasting Vine Chapel" };

let treasurerAToken: string;
let treasurerBToken: string;
let databaseError: unknown = null;

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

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

async function emptyFixtureChurches() {
  const churchId = { in: [CHURCH_A.id, CHURCH_B.id] };
  await prisma.incomeCategory.deleteMany({ where: { churchId } });
  await prisma.userRole.deleteMany({ where: { churchId } });
  await prisma.session.deleteMany({ where: { user: { churchId } } });
  await prisma.user.deleteMany({ where: { churchId } });
  await prisma.member.deleteMany({ where: { churchId } });
  await prisma.church.deleteMany({ where: { id: { in: [CHURCH_A.id, CHURCH_B.id] } } });
}

async function buildChurch(church: typeof CHURCH_A, suffix: string): Promise<string> {
  await prisma.church.create({
    data: { id: church.id, slug: church.slug, name: church.name, enabledModules: ["offerings"] },
  });
  const member = await prisma.member.create({
    data: { id: `${church.id}-member-treasurer`, churchId: church.id, firstName: "Grace", lastName: "Adeyemi" },
  });
  const user = await prisma.user.create({
    data: {
      id: `${church.id}-user-treasurer`,
      churchId: church.id,
      memberId: member.id,
      email: `treasurer@${suffix}.example`,
      username: `treasurer.${suffix}`,
      phone: "+234 800 000 0000",
      passwordHash: "not-a-usable-hash",
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({ data: { churchId: church.id, userId: user.id, role: Role.TREASURER } });
  /// A real `Session` row, because `authenticate` now reads the one the token
  /// names and refuses a token naming none (CONVENTIONS section 6).
  return signChurchTokenWithSession({
    sub: user.id,
    churchId: church.id,
    roles: [Role.TREASURER],
    departmentIds: [],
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
  await emptyFixtureChurches();
  treasurerAToken = await buildChurch(CHURCH_A, "living-spring");
  treasurerBToken = await buildChurch(CHURCH_B, "everlasting-vine");
}, SETUP_TIMEOUT);

afterAll(async () => {
  if (databaseError === null) await emptyFixtureChurches();
  await prisma.$disconnect();
});

describe("the database this suite needs", () => {
  it("is reachable, because nothing below can be proved without it", () => {
    expect(
      databaseError === null,
      "server/.env.test's DATABASE_URL is unreachable, so every case below " +
        "was skipped. See offeringsChurchIsolation.test.ts for what to change.",
    ).toBe(true);
  });
});

const withDatabase = describe.runIf(() => databaseError === null);

withDatabase("renaming a category onto an existing name, case-insensitively", () => {
  let titheId: string;
  let welfareId: string;

  beforeEach(async () => {
    await prisma.incomeCategory.deleteMany({ where: { churchId: CHURCH_A.id } });
    const tithe = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurerAToken))
      .send({ name: "Tithe", bucketRatePercent: "10.00" });
    const welfare = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurerAToken))
      .send({ name: "Welfare", bucketRatePercent: "2.50" });
    titheId = tithe.body.data.id;
    welfareId = welfare.body.data.id;
  });

  it("is refused with the same 409 a duplicate create gets", async () => {
    const response = await request(app)
      .patch(`/api/income-categories/${welfareId}`)
      .set(bearer(treasurerAToken))
      .send({ name: "tithe" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CONFLICT");

    // The row must be untouched: still "Welfare", still its own rate. The rate
    // lives in BucketRate now, so it is read from there.
    // Decimal.toString() drops the trailing zero Prisma stored — "2.50"
    // reads back as "2.5" — so the comparison is numeric, not textual.
    const unchanged = await prisma.incomeCategory.findUnique({ where: { id: welfareId } });
    expect(unchanged?.name).toBe("Welfare");

    const rate = await prisma.bucketRate.findFirst({
      where: { incomeCategoryId: welfareId },
      orderBy: { effectiveFrom: "desc" },
    });
    expect(rate?.ratePercent.toNumber()).toBe(2.5);

    // And the collision target is untouched too.
    const target = await prisma.incomeCategory.findUnique({ where: { id: titheId } });
    expect(target?.name).toBe("Tithe");
  });

  it("is refused in either direction — the newer row renaming onto the older", async () => {
    const response = await request(app)
      .patch(`/api/income-categories/${titheId}`)
      .set(bearer(treasurerAToken))
      .send({ name: "WELFARE" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CONFLICT");
  });

  it("two concurrent renames onto the same new name: exactly one succeeds, the other gets the 409", async () => {
    // A third category, renamed from both sides at once onto the same target
    // name — the race the findFirst-then-update guard cannot fully close,
    // which is why the PATCH route also catches the unique-index violation,
    // same as POST already did.
    const third = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurerAToken))
      .send({ name: "Missions" });
    const thirdId = third.body.data.id;

    const [first, second] = await Promise.all([
      request(app)
        .patch(`/api/income-categories/${thirdId}`)
        .set(bearer(treasurerAToken))
        .send({ name: "Outreach" }),
      request(app)
        .patch(`/api/income-categories/${welfareId}`)
        .set(bearer(treasurerAToken))
        .send({ name: "outreach" }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winner = first.status === 200 ? first : second;
    const loser = first.status === 200 ? second : first;
    expect(winner.body.data.name.toLowerCase()).toBe("outreach");
    expect(loser.body.error.code).toBe("CONFLICT");

    // Exactly one row answers to "outreach" in the church afterward.
    const matches = await prisma.incomeCategory.findMany({
      where: { churchId: CHURCH_A.id, name: { equals: "outreach", mode: "insensitive" } },
    });
    expect(matches).toHaveLength(1);
  });
});

withDatabase("changing only the capitals of a category's own name", () => {
  it("still succeeds — a rename is not a clash with itself", async () => {
    const created = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurerAToken))
      .send({ name: "sunday school offering" });
    const id = created.body.data.id;

    const response = await request(app)
      .patch(`/api/income-categories/${id}`)
      .set(bearer(treasurerAToken))
      .send({ name: "Sunday School Offering" });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe("Sunday School Offering");

    const row = await prisma.incomeCategory.findUnique({ where: { id } });
    expect(row?.name).toBe("Sunday School Offering");
  });

  it("renaming to the exact same name it already has still succeeds", async () => {
    const created = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurerAToken))
      .send({ name: "Seed Faith" });
    const id = created.body.data.id;

    const response = await request(app)
      .patch(`/api/income-categories/${id}`)
      .set(bearer(treasurerAToken))
      .send({ name: "Seed Faith" });

    expect(response.status).toBe(200);
  });
});

withDatabase("two different churches", () => {
  it("may both hold a category with the same name — no cross-church comparison", async () => {
    await request(app).post("/api/income-categories").set(bearer(treasurerAToken)).send({ name: "Building Fund" });
    const inB = await request(app)
      .post("/api/income-categories")
      .set(bearer(treasurerBToken))
      .send({ name: "Welcome" });

    // Renaming church B's category onto "Building Fund" — a name that exists
    // in church A only — must succeed. A church's rename is never checked
    // against another church's rows.
    const response = await request(app)
      .patch(`/api/income-categories/${inB.body.data.id}`)
      .set(bearer(treasurerBToken))
      .send({ name: "Building Fund" });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe("Building Fund");
  });
});
