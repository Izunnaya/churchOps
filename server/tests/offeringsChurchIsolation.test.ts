import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/lib/auth";
import {
  createChurchSession,
  SESSION_ID_THAT_NAMES_NOTHING,
  sessionStates,
  signChurchTokenWithSession,
} from "./sessionFixtures";
import { OfferingStatus, Role, ServiceKind, UserStatus } from "../src/generated/prisma/enums";

/*
  Two churches, deliberately confusable, against a real database.

  Build Spec 16.12: "Two churches with deliberately similar data — same
  category names, a member with the same name, a user with a similar email —
  exist in the test fixtures. For every church-owned endpoint there is a test
  proving church B's user cannot read, change or discover church A's row, and
  that the refusal is indistinguishable from a missing record. A new
  church-owned endpoint without this test is incomplete."

  ---------------------------------------------------------------------------
  WHICH DATABASE THIS RUNS AGAINST, AND WHY THE GUARD BELOW STAYS.

  Written 2026-12-02 against no database at all — `.env.test` then pointed at
  localhost:5432, and this machine has no Postgres, no client and no Docker,
  so the whole file was unrunnable and said so. Michael settled it on
  2026-12-03: `.env.test` now points at a dedicated `churchops_test` database
  on the same Neon endpoint as development, on the DIRECT (un-pooled) host,
  with both migrations applied. Every case below has been executed since.

  The reachability guard is kept rather than removed. If the database goes
  away again, the only end-to-end proof of tenant isolation in this repository
  stops running, and that has to be loud: one named failure saying so, and a
  skip count saying how much went unproved. A suite that quietly skipped it
  would read as green.

  It is not the development database. `tests/testDatabaseSafety.test.ts`
  enforces that as its own assertions: a different database name from `.env`,
  a name that announces itself as a test database, and no test file building
  its own client or carrying a URL. These cases truncate what they find, so
  that guard is load-bearing.

  The companion suite tests/offeringScopingAndRefusals.test.ts runs with no
  database and proves the complementary half — that each handler *asks* for
  the caller's church. It cannot prove that Postgres honours the ask, and it
  does not try. This file is the half that can.
  ---------------------------------------------------------------------------
*/

/// Generous: the first case pays for the connection and the fixture build.
const SETUP_TIMEOUT = 60_000;

/*
  Hosted-database latency, not a hang.

  This suite runs against a Neon database over the public internet. Measured on
  this machine: about 258ms per authenticated request, because every one of
  them makes at least two round trips — `scopeToChurch`'s account read, then
  the handler's own query. vitest's default per-test budget is 5000ms, so any
  case issuing more than about eighteen requests runs out of time while
  working perfectly.

  That budget used to be raised case by case, by name, with a note here saying
  a case exceeding it would be a finding rather than a reason to raise it
  again. 17 Dec 2026: it is a finding, and this is it. Three cases timed out at
  5000ms, were given the raised budget by name, and three DIFFERENT cases timed
  out on the very next run — so the cases were never the problem. The link got
  slower. The whole file now takes around 300 seconds for 333 tests, which puts
  the average authenticated case near a second and anything doing five or six
  round trips over the default.

  So the budget is stated once, for the file, which is what
  errorHandlerEnvironments.test.ts already does and for the same reason: a test
  that fails only when the network is slow teaches people to re-run rather than
  to read, and a suite nobody trusts is worse than a slow one. 30 seconds is
  still far short of the minute of patience that would hide a real hang, and
  the two heaviest cases keep their own larger budget below.

  If a case ever exceeds 30 seconds, treat that as the link being broken rather
  than slow, and look at the connection before touching this number.
*/
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const MANY_REQUESTS_TIMEOUT = 60_000;

/*
  Confusable on purpose, mirroring prisma/seed.ts. A query that forgets its
  church finds a Grace Adeyemi, a "Tithe" category and a Sunday service either
  way, and looks like it worked.
*/
const CHURCH_A = { id: "test-iso-church-a", slug: "test-iso-living-spring", name: "Living Spring Assembly" };
const CHURCH_B = { id: "test-iso-church-b", slug: "test-iso-everlasting-vine", name: "The Everlasting Vine Chapel" };

/// Same category names in both churches. `IncomeCategory` is unique on
/// (churchId, name), so this is legal and is exactly the collision to test.
const CATEGORY_NAMES = ["Tithe", "Offering", "Building Fund"];

/// A random id of the same shape as a real one. Nothing owns it in either
/// church, so it is the control every foreign-id refusal is compared against.
const NO_SUCH_ID = "test-iso-nothing-owns-this-id";

/// The exact bytes notFoundHandler sends for a path no router claims. Every
/// record-level refusal has to match this, byte for byte — state U1.
const UNMATCHED_ROUTE_BODY =
  '{"error":{"code":"NOT_FOUND","message":"We could not find what you were looking for."}}';

type Fixture = {
  churchId: string;
  /// Needed by the session cases below, which mint their own tokens for this
  /// account in states a live session is not in.
  treasurerUserId: string;
  treasurerToken: string;
  secretaryToken: string;
  pastorToken: string;
  draftOfferingId: string;
  finalizedOfferingId: string;
  draftCategoryId: string;
  serviceIdWithoutOffering: string;
  titheCategoryId: string;
  /// Seeded but deliberately NOT on either offering, so adding it is a genuine
  /// add rather than a duplicate.
  buildingFundCategoryId: string;
};

let churchAFixture: Fixture;
let churchBFixture: Fixture;
let databaseError: unknown = null;

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/// Status plus the exact body text. Two refusals are indistinguishable only if
/// this string matches, which is a stronger claim than "both were 404".
const signatureOf = (response: request.Response) => `${response.status} ${response.text}`;

async function emptyTheFixtureChurches() {
  /*
    Only the two fixture churches, by id, and in dependency order because eight
    of Church's relations are RESTRICT rather than CASCADE (REVIEW-FINDINGS
    F-09). Nothing here touches a row this file did not create.
  */
  const churchId = { in: [CHURCH_A.id, CHURCH_B.id] };

  await prisma.auditEvent.deleteMany({ where: { churchId } });
  await prisma.approvalComment.deleteMany({ where: { churchId } });
  await prisma.offeringRevision.deleteMany({ where: { churchId } });
  await prisma.denominationCount.deleteMany({ where: { churchId } });
  await prisma.offeringCategory.deleteMany({ where: { churchId } });
  await prisma.offering.deleteMany({ where: { churchId } });
  await prisma.incomeCategory.deleteMany({ where: { churchId } });
  await prisma.service.deleteMany({ where: { churchId } });
  await prisma.userRole.deleteMany({ where: { churchId } });
  await prisma.session.deleteMany({ where: { user: { churchId } } });
  await prisma.user.deleteMany({ where: { churchId } });
  await prisma.member.deleteMany({ where: { churchId } });
  await prisma.church.deleteMany({ where: { id: { in: [CHURCH_A.id, CHURCH_B.id] } } });
}

async function buildChurch(
  church: typeof CHURCH_A,
  suffix: string,
): Promise<Fixture> {
  await prisma.church.create({
    data: { id: church.id, slug: church.slug, name: church.name, enabledModules: ["offerings"] },
  });

  /*
    The same five names in both churches, and emails that differ only by the
    church's slug — the shape DEC-02 forces, since email and username are
    unique platform-wide.
  */
  const accountFor = async (key: string, firstName: string, lastName: string, role: Role) => {
    const member = await prisma.member.create({
      data: { id: `${church.id}-member-${key}`, churchId: church.id, firstName, lastName },
    });
    const user = await prisma.user.create({
      data: {
        id: `${church.id}-user-${key}`,
        churchId: church.id,
        memberId: member.id,
        email: `${key}@${suffix}.example`,
        username: `${key}.${suffix}`,
        phone: "+234 800 000 0000",
        // Not a credential: nothing signs in through this file, and every
        // token below is signed directly.
        passwordHash: "not-a-usable-hash",
        status: UserStatus.ACTIVE,
      },
    });
    await prisma.userRole.create({
      data: { churchId: church.id, userId: user.id, role },
    });
    return user;
  };

  const treasurer = await accountFor("treasurer", "Grace", "Adeyemi", Role.TREASURER);
  const secretary = await accountFor("secretary", "Daniel", "Okonkwo", Role.SECRETARY);
  const pastor = await accountFor("pastor", "Samuel", "Eze", Role.PASTOR);

  /// Each account gets a real `Session` row and signs its id, the way a real
  /// sign-in would: `authenticate` reads that row on every request and refuses
  /// a token naming none (CONVENTIONS section 6).
  const tokenFor = (userId: string, roles: Role[]) =>
    signChurchTokenWithSession({ sub: userId, churchId: church.id, roles, departmentIds: [] });

  const serviceWithDraft = await prisma.service.create({
    data: {
      id: `${church.id}-service-draft`,
      churchId: church.id,
      name: "Sunday First Service",
      kind: ServiceKind.SUNDAY_FIRST,
      heldOn: new Date("2026-11-01"),
    },
  });
  const serviceWithFinalized = await prisma.service.create({
    data: {
      id: `${church.id}-service-finalized`,
      churchId: church.id,
      name: "Sunday First Service",
      kind: ServiceKind.SUNDAY_FIRST,
      heldOn: new Date("2026-11-08"),
    },
  });
  const serviceWithoutOffering = await prisma.service.create({
    data: {
      id: `${church.id}-service-free`,
      churchId: church.id,
      name: "Midweek Service",
      kind: ServiceKind.MIDWEEK,
      heldOn: new Date("2026-11-11"),
    },
  });

  for (const [index, name] of CATEGORY_NAMES.entries()) {
    const incomeCategory = await prisma.incomeCategory.create({
      data: {
        id: `${church.id}-income-${name.toLowerCase().replace(/\s+/g, "-")}`,
        churchId: church.id,
        name,
        sortOrder: index,
      },
    });

    // The rate is a dated row now, never a column. Dated from the epoch so it
    // is in force for every service date these fixtures use.
    if (name === "Tithe") {
      await prisma.bucketRate.create({
        data: {
          churchId: church.id,
          incomeCategoryId: incomeCategory.id,
          ratePercent: "10.00",
          effectiveFrom: new Date(0),
        },
      });
    }
  }

  /// The id of one of this church's seeded categories, by name.
  const incomeCategoryId = (name: string) =>
    `${church.id}-income-${name.toLowerCase().replace(/\s+/g, "-")}`;

  const draftOffering = await prisma.offering.create({
    data: {
      id: `${church.id}-offering-draft`,
      churchId: church.id,
      serviceId: serviceWithDraft.id,
      recordedById: treasurer.id,
      status: OfferingStatus.DRAFT,
    },
  });
  const draftCategory = await prisma.offeringCategory.create({
    data: {
      id: `${church.id}-offering-category`,
      churchId: church.id,
      offeringId: draftOffering.id,
      incomeCategoryId: incomeCategoryId("Tithe"),
      isCash: true,
      sortOrder: 0,
    },
  });
  await prisma.denominationCount.create({
    data: {
      churchId: church.id,
      categoryId: draftCategory.id,
      denomination: 1000,
      // ₦18,000, the worked example in REVIEW-FINDINGS F-02d.
      quantity: 18,
    },
  });

  const finalizedService = serviceWithFinalized;
  const finalizedOffering = await prisma.offering.create({
    data: {
      id: `${church.id}-offering-finalized`,
      churchId: church.id,
      serviceId: finalizedService.id,
      recordedById: treasurer.id,
      finalizedById: treasurer.id,
      finalizedAt: new Date("2026-11-09"),
      status: OfferingStatus.FINALIZED,
    },
  });
  await prisma.offeringCategory.create({
    data: {
      churchId: church.id,
      offeringId: finalizedOffering.id,
      incomeCategoryId: incomeCategoryId("Tithe"),
      isCash: false,
      transferAmountKobo: 2_500_000,
      bucketRateSnapshot: "10.00",
      sortOrder: 0,
    },
  });

  return {
    churchId: church.id,
    treasurerUserId: treasurer.id,
    treasurerToken: await tokenFor(treasurer.id, [Role.TREASURER]),
    secretaryToken: await tokenFor(secretary.id, [Role.SECRETARY]),
    pastorToken: await tokenFor(pastor.id, [Role.PASTOR]),
    draftOfferingId: draftOffering.id,
    finalizedOfferingId: finalizedOffering.id,
    draftCategoryId: draftCategory.id,
    serviceIdWithoutOffering: serviceWithoutOffering.id,
    titheCategoryId: `${church.id}-income-tithe`,
    buildingFundCategoryId: `${church.id}-income-building-fund`,
  };
}

/*
  The database this process is actually connected to must announce itself as a
  test database before any fixture write or delete.

  `src/lib/env.ts` loads .env.test without `override`, so a DATABASE_URL already
  present in the shell wins over the file, and `SELECT 1` would pass against a
  development database. testDatabaseSafety.test.ts checks the files, not the
  live environment, and does not run when this file is selected alone.

  Returns a message, never the URL: it carries a password.
*/
function unsafeDatabaseTarget(): string | null {
  const name = /\/([^/?]+)(?:\?|$)/.exec(
    (process.env.DATABASE_URL ?? "").replace(/^[a-z]+:\/\//i, ""),
  )?.[1];

  if (!name) return "DATABASE_URL has no readable database name.";
  if (!/test/i.test(name)) {
    return `DATABASE_URL names the database "${name}", which is not a test database. Unset DATABASE_URL in your shell so server/.env.test applies.`;
  }
  return null;
}

beforeAll(async () => {
  // Checked before connecting, so a wrong target is never written to. Setting
  // databaseError also makes afterAll skip its delete.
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

  await emptyTheFixtureChurches();
  churchAFixture = await buildChurch(CHURCH_A, "living-spring");
  churchBFixture = await buildChurch(CHURCH_B, "everlasting-vine");
}, SETUP_TIMEOUT);

afterAll(async () => {
  if (databaseError === null) await emptyTheFixtureChurches();
  await prisma.$disconnect();
});

describe("the database this suite needs", () => {
  it("is reachable, because nothing below can be proved without it", () => {
    /*
      A failure here is not a defect in src/. It means DATABASE_URL in
      server/.env.test points somewhere that is not answering, so the only
      end-to-end proof of tenant isolation in the repository did not run. See
      the note at the top of this file for what to change.
    */
    expect(
      databaseError === null,
      "server/.env.test's DATABASE_URL is unreachable, so every two-church " +
        "isolation case below was skipped. Point it at a database the suite " +
        "may empty — a Neon branch on the direct (non -pooler) host — and run " +
        "`npx prisma migrate deploy` against it. Nothing in src/ is implicated.",
    ).toBe(true);
  });
});

/*
  Everything below needs the fixtures. `runIf` makes them SKIPPED rather than
  failed when the database is absent, so the one failure above is the whole
  signal and the skip count says how much went unproved.
*/
const withDatabase = describe.runIf(() => databaseError === null);

withDatabase("church B reading church A's offering", () => {
  it("is refused exactly as an id nobody owns is refused", async () => {
    const foreign = await request(app)
      .get(`/api/offerings/${churchAFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));
    const missing = await request(app)
      .get(`/api/offerings/${NO_SUCH_ID}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(foreign.status).toBe(404);
    expect(signatureOf(foreign)).toBe(signatureOf(missing));
    expect(foreign.headers["content-length"]).toBe(missing.headers["content-length"]);
    expect(foreign.headers["content-type"]).toBe(missing.headers["content-type"]);
  });

  it("is refused in the same bytes an unmatched route is refused in", async () => {
    const foreign = await request(app)
      .get(`/api/offerings/${churchAFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("carries no details key, so the refusal has no shape of its own", async () => {
    const foreign = await request(app)
      .get(`/api/offerings/${churchAFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(Object.keys(foreign.body)).toEqual(["error"]);
    expect(Object.keys(foreign.body.error).sort()).toEqual(["code", "message"]);
    expect(foreign.body.error).not.toHaveProperty("details");
  });

  it("answers the same for a finalized offering as for a draft one", async () => {
    // The status of the hidden row must not change the refusal either. A
    // FINALIZED row that answered differently from a DRAFT one would let a
    // caller read the other church's workflow state.
    const draft = await request(app)
      .get(`/api/offerings/${churchAFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));
    const finalized = await request(app)
      .get(`/api/offerings/${churchAFixture.finalizedOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(signatureOf(draft)).toBe(signatureOf(finalized));
  });

  it("is refused the same way for every role church B holds", async () => {
    /*
      A Secretary and a Pastor may both read finance in their own church, so
      all three roles reach the row lookup. None of them may tell a foreign row
      from a missing one.
    */
    for (const token of [
      churchBFixture.treasurerToken,
      churchBFixture.secretaryToken,
      churchBFixture.pastorToken,
    ]) {
      const foreign = await request(app)
        .get(`/api/offerings/${churchAFixture.draftOfferingId}`)
        .set(bearer(token));
      const missing = await request(app).get(`/api/offerings/${NO_SUCH_ID}`).set(bearer(token));

      expect(signatureOf(foreign)).toBe(signatureOf(missing));
      expect(foreign.status).toBe(404);
    }
  });

  it("works in both directions", async () => {
    // Asserted both ways round so the test cannot pass because of an accident
    // of which church was created first.
    const response = await request(app)
      .get(`/api/offerings/${churchBFixture.draftOfferingId}`)
      .set(bearer(churchAFixture.treasurerToken));

    expect(response.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("still lets each church read its own", async () => {
    // The control. Without it every assertion above would pass on a server
    // that refused everybody.
    const own = await request(app)
      .get(`/api/offerings/${churchBFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(own.status).toBe(200);
    expect(own.body.data.id).toBe(churchBFixture.draftOfferingId);
    expect(own.body.data.totals.categoriesTotalKobo).toBe(1_800_000);
  });
});

withDatabase("church B changing church A's offering", () => {
  /// Every write a church B user could aim at a church A row, with the
  /// matching read against an id nobody owns.
  const writesAtAnOffering: [string, (id: string) => request.Test][] = [
    [
      "adding a category",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/categories`)
          .set(bearer(churchBFixture.treasurerToken))
          .send({ incomeCategoryId: churchBFixture.buildingFundCategoryId, isCash: true }),
    ],
    [
      "finalizing",
      (id) => request(app).post(`/api/offerings/${id}/finalize`).set(bearer(churchBFixture.treasurerToken)),
    ],
    [
      "approving",
      (id) => request(app).post(`/api/offerings/${id}/approve`).set(bearer(churchBFixture.pastorToken)),
    ],
    [
      "commenting",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/comments`)
          .set(bearer(churchBFixture.pastorToken))
          .send({ body: "Please check this figure." }),
    ],
    [
      "recording a revision",
      (id) =>
        request(app)
          .post(`/api/offerings/${id}/revisions`)
          .set(bearer(churchBFixture.treasurerToken))
          .send({
            reason: "A late transfer",
            incomeCategoryId: churchBFixture.titheCategoryId,
            receivedAs: "TRANSFER",

            deltaAmount: "5000",
            idempotencyKey: "9f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
          }),
    ],
  ];

  it.each(writesAtAnOffering)(
    "%s is refused exactly as an id nobody owns is refused",
    async (_label, send) => {
      const foreign = await send(churchAFixture.draftOfferingId);
      const missing = await send(NO_SUCH_ID);

      expect(foreign.status).toBe(404);
      expect(signatureOf(foreign)).toBe(signatureOf(missing));
      expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
    },
  );

  it("patching a category under church A's offering is refused the same way", async () => {
    const foreign = await request(app)
      .patch(`/api/offerings/${churchAFixture.draftOfferingId}/categories/${churchAFixture.draftCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ denominations: [{ denomination: 1000, quantity: 1 }] });
    const missing = await request(app)
      .patch(`/api/offerings/${NO_SUCH_ID}/categories/${NO_SUCH_ID}`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ denominations: [{ denomination: 1000, quantity: 1 }] });

    expect(signatureOf(foreign)).toBe(signatureOf(missing));
    expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("deleting a category under church A's offering is refused the same way", async () => {
    const foreign = await request(app)
      .delete(`/api/offerings/${churchAFixture.draftOfferingId}/categories/${churchAFixture.draftCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken));
    const missing = await request(app)
      .delete(`/api/offerings/${NO_SUCH_ID}/categories/${NO_SUCH_ID}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(signatureOf(foreign)).toBe(signatureOf(missing));
  });

  it("naming church A's own category id under church B's own offering is refused", async () => {
    /*
      The crossed case: the offering is the caller's, the category is not. It
      has to read as missing rather than as a mismatch, because a mismatch
      would confirm the category id is real somewhere.
    */
    const crossed = await request(app)
      .delete(`/api/offerings/${churchBFixture.draftOfferingId}/categories/${churchAFixture.draftCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken));
    const missing = await request(app)
      .delete(`/api/offerings/${churchBFixture.draftOfferingId}/categories/${NO_SUCH_ID}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(signatureOf(crossed)).toBe(signatureOf(missing));
    expect(crossed.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("leaves every one of church A's rows exactly as it was", async () => {
    const before = await prisma.offering.findMany({
      where: { churchId: CHURCH_A.id },
      include: { categories: { include: { denominations: true } }, revisions: true, comments: true },
      orderBy: { id: "asc" },
    });

    for (const [, send] of writesAtAnOffering) {
      await send(churchAFixture.draftOfferingId);
    }
    await request(app)
      .delete(`/api/offerings/${churchAFixture.draftOfferingId}/categories/${churchAFixture.draftCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken));

    const after = await prisma.offering.findMany({
      where: { churchId: CHURCH_A.id },
      include: { categories: { include: { denominations: true } }, revisions: true, comments: true },
      orderBy: { id: "asc" },
    });

    expect(after).toEqual(before);
  });

  it("writes no comment, revision or audit row against church A", async () => {
    // The relations that would carry the attempt even if the offering itself
    // were untouched.
    expect(await prisma.approvalComment.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
    expect(await prisma.offeringRevision.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
    expect(await prisma.auditEvent.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
  });
});

withDatabase("a write that references another church's row", () => {
  it("creating an offering against church A's service is refused as missing", async () => {
    const foreign = await request(app)
      .post("/api/offerings")
      .set(bearer(churchBFixture.treasurerToken))
      .send({ serviceId: churchAFixture.serviceIdWithoutOffering });
    const missing = await request(app)
      .post("/api/offerings")
      .set(bearer(churchBFixture.treasurerToken))
      .send({ serviceId: NO_SUCH_ID });

    expect(foreign.status).toBe(404);
    expect(signatureOf(foreign)).toBe(signatureOf(missing));
    expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("writes nothing when it is refused", async () => {
    const before = await prisma.offering.count();

    await request(app)
      .post("/api/offerings")
      .set(bearer(churchBFixture.treasurerToken))
      .send({ serviceId: churchAFixture.serviceIdWithoutOffering });

    expect(await prisma.offering.count()).toBe(before);
    expect(
      await prisma.offering.count({
        where: { serviceId: churchAFixture.serviceIdWithoutOffering },
      }),
    ).toBe(0);
  });

  it("does not leak that church A's service is already spoken for", async () => {
    /*
      A service church A has ALREADY started an offering for. The duplicate
      check answers 409 with the offering's id in `details`, so if the service
      lookup ran second — or not at all — church B would learn both that the
      service exists and what the offering's id is. It has to be the same 404.
    */
    const takenService = `${CHURCH_A.id}-service-draft`;

    const foreign = await request(app)
      .post("/api/offerings")
      .set(bearer(churchBFixture.treasurerToken))
      .send({ serviceId: takenService });

    expect(foreign.status).toBe(404);
    expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
    expect(foreign.text).not.toContain(churchAFixture.draftOfferingId);
  });

  it("is refused by the database too, not only by the handler", async () => {
    /*
      Belt and braces, and worth asserting because it is the guarantee that
      survives a handler someone edits later: `Offering.service` is a composite
      foreign key on (churchId, serviceId) referencing Service(churchId, id),
      so a row pairing church B with church A's service cannot exist at all.
    */
    await expect(
      prisma.offering.create({
        data: {
          churchId: CHURCH_B.id,
          serviceId: churchAFixture.serviceIdWithoutOffering,
        },
      }),
    ).rejects.toThrow();

    expect(
      await prisma.offering.count({
        where: { serviceId: churchAFixture.serviceIdWithoutOffering },
      }),
    ).toBe(0);
  });

  it("refuses an offering category pointing at the other church's offering", async () => {
    // The same composite-key guarantee one level down.
    await expect(
      prisma.offeringCategory.create({
        data: {
          churchId: CHURCH_B.id,
          offeringId: churchAFixture.draftOfferingId,
          incomeCategoryId: churchBFixture.titheCategoryId,
        },
      }),
    ).rejects.toThrow();
  });
});

withDatabase("the lists, counts and duplicate checks", () => {
  it("GET /api/offerings shows church B only its own", async () => {
    const response = await request(app)
      .get("/api/offerings")
      .query({ take: 100 })
      .set(bearer(churchBFixture.treasurerToken));

    expect(response.status).toBe(200);

    const ids = response.body.data.map((offering: { id: string }) => offering.id);
    expect(ids).toContain(churchBFixture.draftOfferingId);
    expect(ids).not.toContain(churchAFixture.draftOfferingId);
    expect(ids).not.toContain(churchAFixture.finalizedOfferingId);
  });

  it("GET /api/offerings counts only church B's", async () => {
    const response = await request(app)
      .get("/api/offerings")
      .query({ take: 100 })
      .set(bearer(churchBFixture.treasurerToken));

    const ownCount = await prisma.offering.count({ where: { churchId: CHURCH_B.id } });

    expect(response.body.page.total).toBe(ownCount);
    expect(response.body.data).toHaveLength(ownCount);
  });

  it("names nothing of church A in any field of that list", async () => {
    /*
      The whole serialized page, not just the ids. An actor's name, a service
      name, a category name or a comment body belonging to the other church
      would all be a leak, and all of them are nested several levels down.
    */
    const response = await request(app)
      .get("/api/offerings")
      .query({ take: 100 })
      .set(bearer(churchBFixture.treasurerToken));

    const page = JSON.stringify(response.body);

    expect(page).not.toContain(CHURCH_A.id);
    expect(page).not.toContain(churchAFixture.draftOfferingId);
    expect(page).not.toContain(churchAFixture.finalizedOfferingId);
    expect(page).not.toContain(churchAFixture.draftCategoryId);
    expect(page).not.toContain(`${CHURCH_A.id}-user-treasurer`);
    expect(page).not.toContain(CHURCH_A.slug);
  });

  it("a status filter does not widen the list past church B", async () => {
    // Both churches hold a FINALIZED offering, so a filter that replaced the
    // church scope rather than adding to it would show church A's.
    const response = await request(app)
      .get("/api/offerings")
      .query({ status: "FINALIZED", take: 100 })
      .set(bearer(churchBFixture.treasurerToken));

    const ids = response.body.data.map((offering: { id: string }) => offering.id);
    expect(ids).toEqual([churchBFixture.finalizedOfferingId]);
    expect(response.body.page.total).toBe(1);
  });

  it("paging cannot be walked into church A", async () => {
    // skip past the end of church B's own rows. A scope applied after the page
    // was taken would start returning church A's here.
    const response = await request(app)
      .get("/api/offerings")
      .query({ take: 100, skip: 2 })
      .set(bearer(churchBFixture.treasurerToken));

    expect(response.body.data).toEqual([]);
    expect(JSON.stringify(response.body)).not.toContain(CHURCH_A.id);
  });

  it("GET /api/income-categories shows church B only its own", async () => {
    const response = await request(app)
      .get("/api/income-categories")
      .set(bearer(churchBFixture.treasurerToken));

    expect(response.status).toBe(200);

    const ids = response.body.data.map((category: { id: string }) => category.id);
    expect(ids).toHaveLength(CATEGORY_NAMES.length);
    expect(ids).toContain(`${CHURCH_B.id}-income-tithe`);
    expect(ids).not.toContain(`${CHURCH_A.id}-income-tithe`);
    expect(JSON.stringify(response.body)).not.toContain(CHURCH_A.id);
  });

  it("shows the same category names in both churches, which is the point", async () => {
    // The fixtures are only confusable if this is true. If the names ever
    // stopped colliding, every isolation case above would get easier and stop
    // proving what it claims.
    const forA = await request(app)
      .get("/api/income-categories")
      .set(bearer(churchAFixture.treasurerToken));
    const forB = await request(app)
      .get("/api/income-categories")
      .set(bearer(churchBFixture.treasurerToken));

    const namesOf = (response: request.Response) =>
      response.body.data.map((category: { name: string }) => category.name).sort();

    expect(namesOf(forA)).toEqual(namesOf(forB));
    expect(namesOf(forA)).toEqual([...CATEGORY_NAMES].sort());
    // Same names, different rows.
    expect(forA.body.data[0].id).not.toBe(forB.body.data[0].id);
  });

  it("the duplicate-name check does not see the other church", async () => {
    /*
      "Tithe" exists in both churches. A check that forgot its scope would
      refuse church B a name it is entitled to, and the 409 would say
      "Tithe is already on the list" — confirming another congregation's row
      through a name collision.

      Church B already holds "Tithe", so the legal answer here is 409 for
      "Tithe" and 201 for a name only church A holds. The fixtures give both
      churches the same three names, so this uses a fourth that is created in
      church A alone.
    */
    await prisma.incomeCategory.create({
      data: {
        id: `${CHURCH_A.id}-income-only-a`,
        churchId: CHURCH_A.id,
        name: "Harvest Thanksgiving",
      },
    });

    const response = await request(app)
      .post("/api/income-categories")
      .set(bearer(churchBFixture.treasurerToken))
      .send({ name: "Harvest Thanksgiving" });

    expect(response.status).toBe(201);
    expect(response.body.data.id).not.toBe(`${CHURCH_A.id}-income-only-a`);

    const created = await prisma.incomeCategory.findUnique({
      where: { id: response.body.data.id },
    });
    expect(created!.churchId).toBe(CHURCH_B.id);

    // Church A's row is untouched and still its own.
    const churchARow = await prisma.incomeCategory.findUnique({
      where: { id: `${CHURCH_A.id}-income-only-a` },
    });
    expect(churchARow!.churchId).toBe(CHURCH_A.id);

    // By id, not by name: a third church may hold a category of this name.
    await prisma.incomeCategory.deleteMany({
      where: { id: { in: [`${CHURCH_A.id}-income-only-a`, response.body.data.id] } },
    });
  });
});

withDatabase("church B editing church A's income category", () => {
  it("PATCH is refused exactly as an id nobody owns is refused", async () => {
    const foreign = await request(app)
      .patch(`/api/income-categories/${churchAFixture.titheCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ bucketRatePercent: "99.00" });
    const missing = await request(app)
      .patch(`/api/income-categories/${NO_SUCH_ID}`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ bucketRatePercent: "99.00" });

    expect(foreign.status).toBe(404);
    expect(signatureOf(foreign)).toBe(signatureOf(missing));
    expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
  });

  it("DELETE is refused exactly as an id nobody owns is refused", async () => {
    const foreign = await request(app)
      .delete(`/api/income-categories/${churchAFixture.titheCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken));
    const missing = await request(app)
      .delete(`/api/income-categories/${NO_SUCH_ID}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(signatureOf(foreign)).toBe(signatureOf(missing));
  });

  it("leaves church A's rate and active flag exactly as they were", async () => {
    /*
      The rate is the one field whose silent change moves money. If church B
      could set church A's Tithe rate to 99%, church A's next finalize would
      set aside almost all of Sunday's offering.
    */
    const before = await prisma.incomeCategory.findUnique({
      where: { id: churchAFixture.titheCategoryId },
    });

    await request(app)
      .patch(`/api/income-categories/${churchAFixture.titheCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ bucketRatePercent: "99.00", active: false, name: "Renamed by church B" });
    await request(app)
      .delete(`/api/income-categories/${churchAFixture.titheCategoryId}`)
      .set(bearer(churchBFixture.treasurerToken));

    const after = await prisma.incomeCategory.findUnique({
      where: { id: churchAFixture.titheCategoryId },
    });

    expect(after).toEqual(before);
    expect(after!.name).toBe("Tithe");
    expect(after!.active).toBe(true);
    expect(after!.updatedById).toBeNull();

    // And the rate, which lives in its own table now, is equally untouched.
    const rates = await prisma.bucketRate.findMany({
      where: { incomeCategoryId: churchAFixture.titheCategoryId },
    });
    expect(rates).toHaveLength(1);
    expect(rates[0].ratePercent.toString()).toBe("10");
  });

  it("still lets church B set its own rate", async () => {
    // The control again. A rate change appends a row; it never edits one.
    const response = await request(app)
      .post(`/api/income-categories/${churchBFixture.titheCategoryId}/rates`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ ratePercent: "12.50" });

    expect(response.status).toBe(201);
    expect(response.body.data.bucketRatePercent).toBe("12.50");

    // The earlier rate is still there. That is the point of the table.
    const rates = await prisma.bucketRate.findMany({
      where: { incomeCategoryId: churchBFixture.titheCategoryId },
      orderBy: { effectiveFrom: "asc" },
    });
    expect(rates).toHaveLength(2);
    expect(rates[0].ratePercent.toString()).toBe("10");

    await prisma.bucketRate.deleteMany({
      where: { incomeCategoryId: churchBFixture.titheCategoryId, effectiveFrom: { gt: new Date(0) } },
    });
  });
});

withDatabase("a church id the caller supplies, against a real database", () => {
  it("in the body does not move the offering it creates", async () => {
    const response = await request(app)
      .post("/api/offerings")
      .set(bearer(churchBFixture.treasurerToken))
      .send({ serviceId: churchBFixture.serviceIdWithoutOffering, churchId: CHURCH_A.id });

    expect(response.status).toBe(201);

    const created = await prisma.offering.findUnique({ where: { id: response.body.data.id } });
    expect(created!.churchId).toBe(CHURCH_B.id);

    await prisma.offering.delete({ where: { id: response.body.data.id } });
  });

  it("in a header does not move the category it creates", async () => {
    const response = await request(app)
      .post("/api/income-categories")
      .set(bearer(churchBFixture.treasurerToken))
      .set("X-Church-Id", CHURCH_A.id)
      .send({ name: "Mission Fund", churchId: CHURCH_A.id });

    expect(response.status).toBe(201);

    const created = await prisma.incomeCategory.findUnique({
      where: { id: response.body.data.id },
    });
    expect(created!.churchId).toBe(CHURCH_B.id);

    await prisma.incomeCategory.delete({ where: { id: response.body.data.id } });
  });

  it("in the query string does not widen a list", async () => {
    const response = await request(app)
      .get("/api/offerings")
      .query({ churchId: CHURCH_A.id, take: 100 })
      .set(bearer(churchBFixture.treasurerToken));

    expect(JSON.stringify(response.body)).not.toContain(CHURCH_A.id);
    expect(response.body.page.total).toBe(
      await prisma.offering.count({ where: { churchId: CHURCH_B.id } }),
    );
  });

  it("a token naming a church the account does not belong to reads nothing of it", async () => {
    /*
      The session's church is signed, so this is a forged-but-validly-signed
      token: church B's user id paired with church A's church id. It must not
      become a way into church A's rows. Whatever the server decides to do
      with it — scope to the named church and find a user mismatch, or refuse
      outright — the one unacceptable answer is church A's data.

      This is where a real finding would surface: the token is the only source
      of the church, and nothing cross-checks it against the user's own
      `churchId` column. Slice 1.2 added that column; this case states what
      must be true of it.
    */
    const crossedToken = signAccessToken({
      sub: `${CHURCH_B.id}-user-treasurer`,
      sessionId: await createChurchSession(`${CHURCH_B.id}-user-treasurer`),
      churchId: CHURCH_A.id,
      roles: [Role.TREASURER],
      departmentIds: [],
    });

    const response = await request(app)
      .get(`/api/offerings/${churchAFixture.draftOfferingId}`)
      .set(bearer(crossedToken));

    expect(response.status).not.toBe(200);
    expect(response.text).not.toContain(churchAFixture.draftOfferingId);
  });
});

withDatabase("the validator is not a distinguisher against real rows", () => {
  it("a malformed revision key answers the same 400 for a foreign id and a missing one", async () => {
    /*
      `validate` runs before the row lookup, so this 400 must not vary with
      the id. zod 4's `.uuid()` enforces the RFC 9562 version and variant
      nibbles, so the key below — a uuid in every respect except its variant
      nibble — is refused by the validator and never reaches the offering.
    */
    const send = (id: string) =>
      request(app)
        .post(`/api/offerings/${id}/revisions`)
        .set(bearer(churchBFixture.treasurerToken))
        .send({
          reason: "A late transfer",
          incomeCategoryId: churchBFixture.titheCategoryId,
          receivedAs: "TRANSFER",

          deltaAmount: "5000",
          idempotencyKey: "9f1b2c3d-4e5f-4a6b-0c7d-9e0f1a2b3c4d",
        });

    const foreign = await send(churchAFixture.finalizedOfferingId);
    const missing = await send(NO_SUCH_ID);
    const own = await send(churchBFixture.finalizedOfferingId);

    expect(foreign.status).toBe(400);
    expect(signatureOf(foreign)).toBe(signatureOf(missing));
    // And the same for the caller's own row, so the 400 says nothing at all
    // about which ids resolve.
    expect(signatureOf(foreign)).toBe(signatureOf(own));
  });

  it("writes nothing against church A when the validator refuses", async () => {
    const before = await prisma.offeringRevision.count();

    await request(app)
      .post(`/api/offerings/${churchAFixture.finalizedOfferingId}/revisions`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ reason: "", deltaAmount: "not-an-amount", idempotencyKey: "nope" });

    expect(await prisma.offeringRevision.count()).toBe(before);
  });

  it("a role refusal is the same for a foreign id and a missing one", async () => {
    // 403 from `authorize()` names no row, which is only true while it is
    // id-independent.
    const send = (id: string) =>
      request(app).post(`/api/offerings/${id}/finalize`).set(bearer(churchBFixture.secretaryToken));

    const foreign = await send(churchAFixture.draftOfferingId);
    const missing = await send(NO_SUCH_ID);
    const own = await send(churchBFixture.draftOfferingId);

    expect(foreign.status).toBe(403);
    expect(signatureOf(foreign)).toBe(signatureOf(missing));
    expect(signatureOf(foreign)).toBe(signatureOf(own));
  });

  it("a 409 on the caller's own row never appears for a foreign one", async () => {
    /*
      Church B's finalized offering answers 409 "this offering has been
      finalized" when a category is added. Church A's finalized offering must
      answer 404 instead: the 409 confirms both that the row exists and what
      state it is in.
    */
    const own = await request(app)
      .post(`/api/offerings/${churchBFixture.finalizedOfferingId}/categories`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ incomeCategoryId: churchBFixture.buildingFundCategoryId, isCash: true });
    const foreign = await request(app)
      .post(`/api/offerings/${churchAFixture.finalizedOfferingId}/categories`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ incomeCategoryId: churchBFixture.buildingFundCategoryId, isCash: true });

    expect(own.status).toBe(409);
    expect(foreign.status).toBe(404);
    expect(foreign.text).toBe(UNMATCHED_ROUTE_BODY);
    expect(foreign.text).not.toContain("FINALIZED");
    expect(foreign.text).not.toContain("finalized");
  });
});

withDatabase("every mounted :id endpoint, swept", () => {
  /*
    The sweep Build Spec 16.12 asks for, as one table rather than a case each,
    so an endpoint added later is one row away from being covered. Each entry
    is run three times: at church A's id, at an id nobody owns, and — as the
    control that stops the whole table passing on a server that refuses
    everyone — at church B's own id.
  */
  type Sweep = { label: string; send: (id: string) => request.Test; ownId: () => string };

  const sweep = (): Sweep[] => [
    {
      label: "GET /api/offerings/:id",
      send: (id) => request(app).get(`/api/offerings/${id}`).set(bearer(churchBFixture.treasurerToken)),
      ownId: () => churchBFixture.draftOfferingId,
    },
    {
      label: "POST /api/offerings/:id/categories",
      send: (id) =>
        request(app)
          .post(`/api/offerings/${id}/categories`)
          .set(bearer(churchBFixture.treasurerToken))
          .send({ incomeCategoryId: churchBFixture.buildingFundCategoryId, isCash: true }),
      ownId: () => churchBFixture.draftOfferingId,
    },
    {
      label: "POST /api/offerings/:id/finalize",
      send: (id) => request(app).post(`/api/offerings/${id}/finalize`).set(bearer(churchBFixture.treasurerToken)),
      ownId: () => churchBFixture.draftOfferingId,
    },
    {
      label: "POST /api/offerings/:id/approve",
      send: (id) => request(app).post(`/api/offerings/${id}/approve`).set(bearer(churchBFixture.pastorToken)),
      ownId: () => churchBFixture.finalizedOfferingId,
    },
    {
      label: "POST /api/offerings/:id/comments",
      send: (id) =>
        request(app)
          .post(`/api/offerings/${id}/comments`)
          .set(bearer(churchBFixture.pastorToken))
          .send({ body: "Swept comment" }),
      ownId: () => churchBFixture.draftOfferingId,
    },
    {
      label: "POST /api/offerings/:id/revisions",
      send: (id) =>
        request(app)
          .post(`/api/offerings/${id}/revisions`)
          .set(bearer(churchBFixture.treasurerToken))
          .send({
            reason: "Swept revision",
            incomeCategoryId: churchBFixture.titheCategoryId,
            receivedAs: "TRANSFER",

            deltaAmount: "100",
            idempotencyKey: "11111111-2222-4333-8444-555555555555",
          }),
      ownId: () => churchBFixture.finalizedOfferingId,
    },
    {
      label: "PATCH /api/income-categories/:id",
      send: (id) =>
        request(app)
          .patch(`/api/income-categories/${id}`)
          .set(bearer(churchBFixture.treasurerToken))
          .send({ sortOrder: 7 }),
      ownId: () => churchBFixture.titheCategoryId,
    },
    {
      label: "DELETE /api/income-categories/:id",
      send: (id) => request(app).delete(`/api/income-categories/${id}`).set(bearer(churchBFixture.treasurerToken)),
      ownId: () => churchBFixture.titheCategoryId,
    },
  ];

  it("refuses church A's id in the same bytes as an id nobody owns", async () => {
    for (const { label, send } of sweep()) {
      const foreignId =
        label.includes("income-categories") ? churchAFixture.titheCategoryId
        : label.includes("approve") || label.includes("revisions") ? churchAFixture.finalizedOfferingId
        : churchAFixture.draftOfferingId;

      const foreign = await send(foreignId);
      const missing = await send(NO_SUCH_ID);

      expect(foreign.status, label).toBe(404);
      expect(signatureOf(foreign), label).toBe(signatureOf(missing));
      expect(foreign.text, label).toBe(UNMATCHED_ROUTE_BODY);
    }
  }, MANY_REQUESTS_TIMEOUT);

  it("answers the caller's own id with something other than that 404", async () => {
    // The control. Run last, because some of these change state.
    for (const { label, send, ownId } of sweep()) {
      const own = await send(ownId());

      expect(own.status, label).not.toBe(404);
      expect(own.text, label).not.toBe(UNMATCHED_ROUTE_BODY);
    }
  }, MANY_REQUESTS_TIMEOUT);

  it("left church A with nothing written by any of it", async () => {
    expect(await prisma.approvalComment.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
    expect(await prisma.offeringRevision.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
    expect(await prisma.auditEvent.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
    expect(
      await prisma.offeringCategory.count({
        where: { churchId: CHURCH_A.id, incomeCategoryId: churchBFixture.titheCategoryId },
      }),
    ).toBe(0);
    expect(
      await prisma.offering.count({
        where: { churchId: CHURCH_A.id, status: { not: OfferingStatus.DRAFT } },
      }),
    ).toBe(1);
  });
});

/*
  The finance cases the QA brief requires whenever a change touches money.
  They are in this file rather than their own because every one of them needs
  the same two-church fixtures, and several of them are only meaningful if the
  figures stay inside one church.
*/
withDatabase("the money, exactly", () => {
  beforeEach(async () => {
    await prisma.auditEvent.deleteMany({ where: { churchId: CHURCH_B.id } });
    await prisma.offeringRevision.deleteMany({ where: { churchId: CHURCH_B.id } });
  });

  it("sums kobo across denominations and categories as exact integers", async () => {
    const response = await request(app)
      .get(`/api/offerings/${churchBFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    // 18 × ₦1,000 = ₦18,000 = 1,800,000 kobo.
    expect(response.body.data.totals.cashTotalKobo).toBe(1_800_000);
    expect(response.body.data.totals.transferTotalKobo).toBe(0);
    expect(response.body.data.totals.categoriesTotalKobo).toBe(1_800_000);
    expect(Number.isInteger(response.body.data.totals.categoriesTotalKobo)).toBe(true);
  });

  it("deducts the bucket rate to the exact kobo", async () => {
    const response = await request(app)
      .get(`/api/offerings/${churchBFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    // Tithe at 10.00% of 1,800,000 is 180,000 exactly.
    expect(response.body.data.totals.bucketTotalKobo).toBe(180_000);
    expect(response.body.data.totals.usableIncomeKobo).toBe(1_620_000);
    expect(response.body.data.categories[0].bucketDeductionKobo).toBe(180_000);
    expect(response.body.data.categories[0].bucketRatePercent).toBe("10.00");
  });

  it("withholds the per-category rate from the Secretary and keeps the aggregate", async () => {
    // Michael's decision of 2026-10-12, recorded in CONVENTIONS section 6.
    const response = await request(app)
      .get(`/api/offerings/${churchBFixture.draftOfferingId}`)
      .set(bearer(churchBFixture.secretaryToken));

    expect(response.status).toBe(200);
    expect(response.body.data.categories[0]).not.toHaveProperty("bucketRatePercent");
    expect(response.body.data.categories[0]).not.toHaveProperty("bucketDeductionKobo");
    expect(response.body.data.categories[0]).not.toHaveProperty("netAmountKobo");
    expect(response.body.data.totals.bucketTotalKobo).toBe(180_000);
    expect(response.body.data.totals.usableIncomeKobo).toBe(1_620_000);
  });

  it("records the same revision once when it is submitted twice", async () => {
    const send = () =>
      request(app)
        .post(`/api/offerings/${churchBFixture.finalizedOfferingId}/revisions`)
        .set(bearer(churchBFixture.treasurerToken))
        .send({
          reason: "A late transfer found in the bank statement",
          incomeCategoryId: churchBFixture.titheCategoryId,
          receivedAs: "TRANSFER",

          deltaAmount: "5000",
          idempotencyKey: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        });

    const [first, second] = await Promise.all([send(), send()]);

    // One 201 and one 200, in either order: the key resolved the retry to the
    // revision already written rather than adding a second.
    expect([first.status, second.status].sort()).toEqual([200, 201]);

    const revisions = await prisma.offeringRevision.findMany({
      where: { offeringId: churchBFixture.finalizedOfferingId },
    });
    expect(revisions).toHaveLength(1);
    expect(revisions[0].deltaAmountKobo).toBe(500_000);
  });

  it("refuses a key reused for a different figure rather than acknowledging it", async () => {
    const key = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
    const send = (deltaAmount: string) =>
      request(app)
        .post(`/api/offerings/${churchBFixture.finalizedOfferingId}/revisions`)
        .set(bearer(churchBFixture.treasurerToken))
        .send({
          reason: "A late transfer",
          incomeCategoryId: churchBFixture.titheCategoryId,
          receivedAs: "TRANSFER",
          deltaAmount,
          idempotencyKey: key,
        });

    const first = await send("5000");
    expect(first.status).toBe(201);

    const reused = await send("9000");
    expect(reused.status).toBeGreaterThanOrEqual(400);

    const revisions = await prisma.offeringRevision.findMany({
      where: { offeringId: churchBFixture.finalizedOfferingId },
    });
    expect(revisions).toHaveLength(1);
    expect(revisions[0].deltaAmountKobo).toBe(500_000);
  });

  it("loses neither of two concurrent revisions, and chains their totals", async () => {
    const send = (key: string, deltaAmount: string) =>
      request(app)
        .post(`/api/offerings/${churchBFixture.finalizedOfferingId}/revisions`)
        .set(bearer(churchBFixture.treasurerToken))
        .send({
          reason: "Concurrent correction",
          incomeCategoryId: churchBFixture.titheCategoryId,
          receivedAs: "TRANSFER",
          deltaAmount,
          idempotencyKey: key,
        });

    await Promise.all([
      send("cccccccc-1111-4222-8333-444444444444", "5000"),
      send("dddddddd-1111-4222-8333-444444444444", "3000"),
    ]);

    const revisions = await prisma.offeringRevision.findMany({
      where: { offeringId: churchBFixture.finalizedOfferingId },
      orderBy: { recordedAt: "asc" },
    });

    // Both recorded, neither silently lost.
    expect(revisions).toHaveLength(2);
    expect(revisions.map((revision) => revision.deltaAmountKobo).sort()).toEqual([300_000, 500_000]);

    /*
      And they chain: the second revision's "original" is the first's
      "revised". Two revisions that both read a pre-revision total would store
      two before-and-after pairs that disagree with the offering's own figure,
      and the idempotency key cannot catch it because the keys differ.
    */
    expect(revisions[1].originalTotalKobo).toBe(revisions[0].revisedTotalKobo);
    expect(revisions[0].originalTotalKobo).toBe(2_500_000);
    expect(revisions[1].revisedTotalKobo).toBe(2_500_000 + 500_000 + 300_000);
  });

  it("keeps the original figure, the adjustment and the actor when an approved offering is revised", async () => {
    await prisma.offering.update({
      where: { id: churchBFixture.finalizedOfferingId },
      data: {
        status: OfferingStatus.APPROVED,
        approvedById: `${CHURCH_B.id}-user-pastor`,
        approvedAt: new Date("2026-11-10"),
      },
    });

    const before = await request(app)
      .get(`/api/offerings/${churchBFixture.finalizedOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));
    const originalFigure = before.body.data.totals.categoriesTotalKobo;

    await request(app)
      .post(`/api/offerings/${churchBFixture.finalizedOfferingId}/revisions`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({
        reason: "A late transfer arrived after approval",
        incomeCategoryId: churchBFixture.titheCategoryId,
        receivedAs: "TRANSFER",

        deltaAmount: "5000",
        idempotencyKey: "eeeeeeee-1111-4222-8333-444444444444",
      });

    const after = await request(app)
      .get(`/api/offerings/${churchBFixture.finalizedOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    // DEC-04 interim: the offering returns to REVISED and the Pastor approves
    // again. The earlier approval is not cleared.
    expect(after.body.data.status).toBe("REVISED");
    expect(after.body.data.approvedBy).not.toBeNull();

    // Nothing overwrote what was counted.
    expect(after.body.data.originalTotalKobo).toBe(originalFigure);
    expect(after.body.data.revisedTotalKobo).toBe(originalFigure + 500_000);

    const [revision] = after.body.data.revisions;
    expect(revision.originalTotalKobo).toBe(originalFigure);
    expect(revision.deltaAmountKobo).toBe(500_000);
    expect(revision.revisedTotalKobo).toBe(originalFigure + 500_000);
    expect(revision.recordedBy.fullName).toBe("Grace Adeyemi");
    expect(revision.reason).toBe("A late transfer arrived after approval");

    await prisma.offering.update({
      where: { id: churchBFixture.finalizedOfferingId },
      data: { status: OfferingStatus.FINALIZED, approvedById: null, approvedAt: null },
    });
  });

  it("does not move a finalized offering's deduction when the rate changes today", async () => {
    /*
      CLAUDE.md, non-negotiable: "Compute historical results from historically
      correct inputs, not today's settings." The finalized offering's category
      carries bucketRateSnapshot = 10.00; a new rate of 25.00 is added today and
      the figures must not move.
    */
    const before = await request(app)
      .get(`/api/offerings/${churchBFixture.finalizedOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    await request(app)
      .post(`/api/income-categories/${churchBFixture.titheCategoryId}/rates`)
      .set(bearer(churchBFixture.treasurerToken))
      .send({ ratePercent: "25.00" });

    const after = await request(app)
      .get(`/api/offerings/${churchBFixture.finalizedOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(after.body.data.totals.bucketTotalKobo).toBe(before.body.data.totals.bucketTotalKobo);
    expect(after.body.data.totals.usableIncomeKobo).toBe(
      before.body.data.totals.usableIncomeKobo,
    );
    // 10% of ₦25,000, not 25%.
    expect(after.body.data.totals.bucketTotalKobo).toBe(250_000);

    await prisma.bucketRate.deleteMany({
      where: { incomeCategoryId: churchBFixture.titheCategoryId, effectiveFrom: { gt: new Date(0) } },
    });
  });

  it("writes no row at all when a finalize is refused partway", async () => {
    /*
      Partial-write rollback. Finalize writes four things in one transaction:
      the status claim, a rate snapshot per category, and an audit event. The
      failure is forced by emptying the offering first: `finalizeOffering`
      refuses an offering with no amounts, and the refusal has to leave the
      status, the snapshots and the audit log untouched.
    */
    const service = await prisma.service.create({
      data: {
        churchId: CHURCH_B.id,
        name: "Rollback Service",
        kind: ServiceKind.SPECIAL,
        heldOn: new Date("2026-11-22"),
      },
    });
    const offering = await prisma.offering.create({
      data: { churchId: CHURCH_B.id, serviceId: service.id, status: OfferingStatus.DRAFT },
    });
    await prisma.offeringCategory.create({
      data: {
        churchId: CHURCH_B.id,
        offeringId: offering.id,
        incomeCategoryId: churchBFixture.titheCategoryId,
        isCash: true,
        sortOrder: 0,
      },
    });

    const auditBefore = await prisma.auditEvent.count({ where: { churchId: CHURCH_B.id } });

    const response = await request(app)
      .post(`/api/offerings/${offering.id}/finalize`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(response.status).toBe(400);

    const unchanged = await prisma.offering.findUnique({
      where: { id: offering.id },
      include: { categories: true },
    });
    expect(unchanged!.status).toBe(OfferingStatus.DRAFT);
    expect(unchanged!.finalizedById).toBeNull();
    expect(unchanged!.finalizedAt).toBeNull();
    expect(unchanged!.categories[0].bucketRateSnapshot).toBeNull();
    expect(await prisma.auditEvent.count({ where: { churchId: CHURCH_B.id } })).toBe(auditBefore);

    await prisma.offeringCategory.deleteMany({ where: { offeringId: offering.id } });
    await prisma.offering.delete({ where: { id: offering.id } });
    await prisma.service.delete({ where: { id: service.id } });
  });

  it("finalizes once when finalize is tapped twice", async () => {
    const service = await prisma.service.create({
      data: {
        churchId: CHURCH_B.id,
        name: "Double Tap Service",
        kind: ServiceKind.SPECIAL,
        heldOn: new Date("2026-11-29"),
      },
    });
    const offering = await prisma.offering.create({
      data: { churchId: CHURCH_B.id, serviceId: service.id, status: OfferingStatus.DRAFT },
    });
    await prisma.offeringCategory.create({
      data: {
        churchId: CHURCH_B.id,
        offeringId: offering.id,
        incomeCategoryId: churchBFixture.titheCategoryId,
        isCash: false,
        transferAmountKobo: 1_000_000,
        sortOrder: 0,
      },
    });

    const send = () =>
      request(app)
        .post(`/api/offerings/${offering.id}/finalize`)
        .set(bearer(churchBFixture.treasurerToken));

    const [first, second] = await Promise.all([send(), send()]);

    // One succeeds, the other is told the record moved. Never two.
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(
      await prisma.auditEvent.count({
        where: { churchId: CHURCH_B.id, entityId: offering.id, action: "offering.finalized" },
      }),
    ).toBe(1);

    await prisma.auditEvent.deleteMany({ where: { entityId: offering.id } });
    await prisma.offeringCategory.deleteMany({ where: { offeringId: offering.id } });
    await prisma.offering.delete({ where: { id: offering.id } });
    await prisma.service.delete({ where: { id: service.id } });
  });

  it("keeps church A's figures out of every one of those answers", async () => {
    // Both churches hold an identical ₦25,000 finalized Tithe. The totals
    // above would read the same whichever church they came from, so the
    // isolation has to be asserted on the rows, not inferred from the figure.
    const response = await request(app)
      .get(`/api/offerings/${churchBFixture.finalizedOfferingId}`)
      .set(bearer(churchBFixture.treasurerToken));

    expect(JSON.stringify(response.body)).not.toContain(CHURCH_A.id);
    expect(await prisma.offeringRevision.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
    expect(await prisma.auditEvent.count({ where: { churchId: CHURCH_A.id } })).toBe(0);
  });
});
