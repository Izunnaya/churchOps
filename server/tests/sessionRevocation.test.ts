import request from "supertest";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/lib/env";
import { hashPassword, signAccessToken } from "../src/lib/auth";
import { signOwnerAccessToken } from "../src/lib/ownerAuth";
import { resetLoginAttempts } from "../src/middleware/limitLoginAttempts";
import { resetOwnerLoginAttempts } from "../src/middleware/limitOwnerLoginAttempts";
import {
  ChurchStatus,
  PlatformOperatorStatus,
  Role,
  ServiceKind,
  UserStatus,
} from "../src/generated/prisma/enums";
import {
  createChurchSession,
  createOperatorSession,
  SESSION_ID_THAT_NAMES_NOTHING,
  sessionStates,
} from "./sessionFixtures";

/*
  Signing out ends a held access token — CONVENTIONS section 6, on both surfaces.

  WHAT WAS WRONG. Neither access token named the session that minted it, so
  neither middleware could consult `revokedAt`. Signing out revoked a refresh
  token and nothing else: an operator who signed out from a stolen laptop left
  a working access token behind for the rest of its fifteen minutes, and so did
  a Treasurer on the shared vestry tablet. `POST /offerings/:id/finalize` and
  `PATCH /api/owner/churches/:id` were both inside that window.

  WHY THIS IS ITS OWN FILE. The property is one property, held symmetrically by
  two different middlewares over two different tables, and the cases are only
  meaningful side by side — "a revoked session is indistinguishable from a
  forged token" has to be asserted the same way on each surface or the
  comparison is not a comparison. Splitting them across `ownerChurches` and
  `offeringsChurchIsolation` would have hidden that. DEC-25 names files by what
  they hold the server to, which is what this one is named after.

  WHAT EACH HALF PROVES, AND WHY THESE ROUTES.

  - Operator: `PATCH /api/owner/churches/:id`. It has no status or session
    check of its own, so it refuses if and only if `authenticateOwner` still
    carries the guard — the same reason `ownerChurches.test.ts` puts the
    disabled-operator case there rather than on `/me`. It is also a WRITE, so
    each refusal can assert that the church was not renamed.
  - Church: `GET /api/offerings`, `POST /api/offerings` and `GET /api/auth/me`.
    The offering routes put the money path behind the guard. `/api/auth/me`
    carries `authenticate` alone and never reaches `scopeToChurch`, so it is
    the cheapest proof that the session check sits on the gate every
    authenticated route passes rather than on the scoped routers only. That
    route was the hole; it is the one a regression would reopen first.

  THE LIVE-SESSION CASES ARE LOAD-BEARING. A guard that refused everything
  would pass every refusal case in this file. Each surface therefore proves the
  ordinary path still works before, and after, it proves the refusals.
*/

const SETUP_TIMEOUT = 60_000;

/// Hosted-database latency, following the other database-backed suites. The
/// sign-in cases pay for a bcrypt compare at cost 12 on top of the round trips.
vi.setConfig({ testTimeout: 30_000 });

const PREFIX = "test-session-revocation";
const CHURCH_ID = `${PREFIX}-church`;
const TREASURER_ID = `${PREFIX}-user-treasurer`;
const USERNAME = `${PREFIX}.treasurer`;
const OPERATOR_EMAIL = `${PREFIX}-operator@platform.example`;
const PASSWORD = "A-correct-horse-battery-staple-9";

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/// Status plus the exact body. Two refusals are byte-identical only if this
/// string matches, which is what "indistinguishable" has to mean.
const signatureOf = (response: request.Response) => `${response.status} ${response.text}`;

let operatorId: string;
let serviceId: string;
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

async function emptyFixtures() {
  /*
    First, because `PlatformAuditEvent` restricts both of its foreign keys
    (REVIEW-FINDINGS F-33): every successful rename in this file — and three
    cases rename on purpose, to show that a live session still works — writes a
    row naming this file's operator and one of its churches, and that row makes
    both the church delete and the operator delete fail with 23001. Every church
    here carries a prefixed slug, so one `deleteMany` covers them all.
  */
  await prisma.platformAuditEvent.deleteMany({
    where: { church: { slug: { startsWith: PREFIX } } },
  });
  await prisma.offeringCategory.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.offering.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.incomeCategory.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.service.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.userRole.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.session.deleteMany({ where: { user: { churchId: CHURCH_ID } } });
  await prisma.user.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.member.deleteMany({ where: { churchId: CHURCH_ID } });
  await prisma.church.deleteMany({ where: { id: { in: [CHURCH_ID] } } });
  /// `PlatformOperatorSession` is `onDelete: Cascade` from the operator, so
  /// the sessions go with the row.
  await prisma.platformOperator.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.church.deleteMany({ where: { slug: { startsWith: PREFIX } } });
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

  await emptyFixtures();

  const passwordHash = await hashPassword(PASSWORD);

  await prisma.church.create({
    data: {
      id: CHURCH_ID,
      slug: `${PREFIX}-slug`,
      name: "Living Hope Chapel",
      status: ChurchStatus.ACTIVE,
      enabledModules: ["offerings"],
    },
  });
  const member = await prisma.member.create({
    data: { id: `${PREFIX}-member`, churchId: CHURCH_ID, firstName: "Grace", lastName: "Adeyemi" },
  });
  await prisma.user.create({
    data: {
      id: TREASURER_ID,
      churchId: CHURCH_ID,
      memberId: member.id,
      email: `${PREFIX}-treasurer@church.example`,
      username: USERNAME,
      phone: "+234 800 000 0000",
      /// A real hash, because half of these cases sign in for real — the
      /// end-to-end the session claim scenario cannot be driven with a hand-signed token.
      passwordHash,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: { churchId: CHURCH_ID, userId: TREASURER_ID, role: Role.TREASURER },
  });

  const service = await prisma.service.create({
    data: {
      id: `${PREFIX}-service`,
      churchId: CHURCH_ID,
      name: "Sunday First Service",
      kind: ServiceKind.SUNDAY_FIRST,
      heldOn: new Date("2026-11-01"),
    },
  });
  serviceId = service.id;

  const operator = await prisma.platformOperator.create({
    data: { email: OPERATOR_EMAIL, passwordHash, status: PlatformOperatorStatus.ACTIVE },
  });
  operatorId = operator.id;
}, SETUP_TIMEOUT);

afterAll(async () => {
  if (databaseError === null) await emptyFixtures();
  await prisma.$disconnect();
});

beforeEach(() => {
  /// Several cases sign in, and both throttles count attempts per address.
  resetLoginAttempts();
  resetOwnerLoginAttempts();
});

describe("the database this suite needs", () => {
  it("is reachable, because nothing below can be proved without it", () => {
    expect(
      databaseError === null,
      "server/.env.test's DATABASE_URL is unreachable, so every session " +
        "revocation case below was skipped. Point it at a database the suite " +
        "may empty and run `npx prisma migrate deploy` against it. Nothing in " +
        "src/ is implicated.",
    ).toBe(true);
  });
});

const withDatabase = describe.runIf(() => databaseError === null);

// ---------------------------------------------------------------------------
// The operator surface
// ---------------------------------------------------------------------------

withDatabase("a held operator token, against PATCH /api/owner/churches/:id", () => {
  /// A church of its own per case, so one case's successful rename cannot be
  /// mistaken for another's refusal having written.
  let churchCount = 0;
  async function anEditableChurch() {
    churchCount += 1;
    return prisma.church.create({
      data: {
        slug: `${PREFIX}-editable-${churchCount}`,
        name: `Mount Zion Assembly ${churchCount}`,
        status: ChurchStatus.ACTIVE,
        enabledModules: [],
      },
    });
  }

  const renameWith = async (token: string | null, churchId: string) => {
    const pending = request(app)
      .patch(`/api/owner/churches/${churchId}`)
      .send({ name: "Renamed By A Dead Session" });
    return token === null ? pending : pending.set(bearer(token));
  };

  const storedName = async (churchId: string) =>
    (await prisma.church.findUniqueOrThrow({ where: { id: churchId } })).name;

  it("works while the session is live, so the guard is not a blanket refusal", async () => {
    const church = await anEditableChurch();
    const sessionId = await createOperatorSession(operatorId, sessionStates.live());

    const response = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .set(bearer(signOwnerAccessToken(operatorId, sessionId)))
      .send({ name: "Renamed By A Live Session" });

    expect(response.status).toBe(200);
    expect(await storedName(church.id)).toBe("Renamed By A Live Session");
  });

  /*
    The three dead states, each against the same baseline: a request with no
    credential at all. The refusal has to match that byte for byte, because
    anything that varies tells the holder of a lifted token which kind of dead
    their token is — and "this session was real until someone ended it" is
    exactly what they must not learn.
  */
  const deadSessions: [string, () => Promise<string>][] = [
    [
      "signed out",
      () => createOperatorSession(operatorId, sessionStates.revoked()),
    ],
    [
      "aged out",
      () => createOperatorSession(operatorId, sessionStates.expired()),
    ],
    [
      "naming a session that does not exist",
      async () => SESSION_ID_THAT_NAMES_NOTHING,
    ],
  ];

  it.each(deadSessions)(
    "refuses a token whose session is %s, byte for byte as if no token was sent",
    async (_label, sessionIdFor) => {
      const church = await anEditableChurch();
      const token = signOwnerAccessToken(operatorId, await sessionIdFor());

      const refused = await renameWith(token, church.id);
      const withNoToken = await renameWith(null, church.id);

      expect(refused.status).toBe(401);
      expect(signatureOf(refused)).toBe(signatureOf(withNoToken));
      // And it did not rename on the way to refusing.
      expect(await storedName(church.id)).toBe(church.name);
    },
  );

  it("refuses a signed-out session and a forged token identically", async () => {
    const church = await anEditableChurch();

    const revokedToken = signOwnerAccessToken(
      operatorId,
      await createOperatorSession(operatorId, sessionStates.revoked()),
    );
    /// Correctly shaped, unexpired, naming a real ACTIVE operator and a real
    /// LIVE session — and signed with the wrong secret. Everything about it is
    /// right except the one thing that cannot be faked.
    const forgedToken = jwt.sign(
      {
        sub: operatorId,
        sessionId: await createOperatorSession(operatorId, sessionStates.live()),
        kind: "platform_operator",
      },
      "not-the-owner-signing-secret",
      { expiresIn: "15m" },
    );

    const revokedRefusal = await renameWith(revokedToken, church.id);
    const forgedRefusal = await renameWith(forgedToken, church.id);

    expect(revokedRefusal.status).toBe(401);
    expect(signatureOf(revokedRefusal)).toBe(signatureOf(forgedRefusal));
    expect(await storedName(church.id)).toBe(church.name);
  });

  it("refuses a token minted before the session claim, which carries no session at all", async () => {
    /*
      Not a hypothetical: every token issued before this change is one of
      these, and the decision was that they die on deploy rather than be let
      through on "no claim, no check". `verifyOwnerAccessToken` refuses it, so
      it never reaches the middleware.
    */
    const church = await anEditableChurch();
    const claimlessToken = jwt.sign(
      { sub: operatorId, kind: "platform_operator" },
      env.ownerJwtSecret,
      { expiresIn: "15m" },
    );

    const refused = await renameWith(claimlessToken, church.id);
    const withNoToken = await renameWith(null, church.id);

    expect(refused.status).toBe(401);
    expect(signatureOf(refused)).toBe(signatureOf(withNoToken));
    expect(await storedName(church.id)).toBe(church.name);
  });

  it("stops working the moment the operator signs out, driven through the real endpoints", async () => {
    /*
      the actual scenario, end to end and with nothing hand-signed: sign in,
      keep the access token, sign out, present the token again. The stolen
      laptop is this case.
    */
    const church = await anEditableChurch();

    const signIn = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: OPERATOR_EMAIL, password: PASSWORD });
    expect(signIn.status).toBe(200);
    const { accessToken, refreshToken } = signIn.body.data;

    /// It works first, so the refusal below can only be about the sign-out.
    const beforeSigningOut = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .set(bearer(accessToken))
      .send({ name: "Renamed Before Signing Out" });
    expect(beforeSigningOut.status).toBe(200);

    const signOut = await request(app).post("/api/owner/auth/logout").send({ refreshToken });
    expect(signOut.status).toBe(204);

    const afterSigningOut = await renameWith(accessToken, church.id);
    const withNoToken = await renameWith(null, church.id);

    expect(afterSigningOut.status).toBe(401);
    expect(signatureOf(afterSigningOut)).toBe(signatureOf(withNoToken));
    expect(await storedName(church.id)).toBe("Renamed Before Signing Out");

    /// And the whole surface is gone with it, not only the write.
    const meAfterSigningOut = await request(app)
      .get("/api/owner/auth/me")
      .set(bearer(accessToken));
    expect(meAfterSigningOut.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// The church surface
// ---------------------------------------------------------------------------

withDatabase("a held church token, against the offering routes and /api/auth/me", () => {
  const tokenNaming = (sessionId: string) =>
    signAccessToken({
      sub: TREASURER_ID,
      sessionId,
      churchId: CHURCH_ID,
      roles: [Role.TREASURER],
      departmentIds: [],
    });

  /// The baseline here is a garbled token rather than no token at all: a
  /// missing header answers "You are not signed in." and a dead session
  /// answers "Your session has expired.", which is deliberate — the first is
  /// about never having presented a credential. What must be identical is a
  /// dead session and a token that was never good.
  const garbledToken = "not.a.real.token";

  const listOfferings = (token: string | null) => {
    const pending = request(app).get("/api/offerings");
    return token === null ? pending : pending.set(bearer(token));
  };

  const offeringCount = () => prisma.offering.count({ where: { churchId: CHURCH_ID } });

  it("works while the session is live, so the guard is not a blanket refusal", async () => {
    const token = tokenNaming(await createChurchSession(TREASURER_ID, sessionStates.live()));

    const offerings = await listOfferings(token);
    const profile = await request(app).get("/api/auth/me").set(bearer(token));

    expect(offerings.status).toBe(200);
    expect(profile.status).toBe(200);
    expect(profile.body.data.username).toBe(USERNAME);
  });

  const deadSessions: [string, () => Promise<string>][] = [
    ["signed out", () => createChurchSession(TREASURER_ID, sessionStates.revoked())],
    ["aged out", () => createChurchSession(TREASURER_ID, sessionStates.expired())],
    ["naming a session that does not exist", async () => SESSION_ID_THAT_NAMES_NOTHING],
  ];

  it.each(deadSessions)(
    "refuses a token whose session is %s, byte for byte as a token that was never good",
    async (_label, sessionIdFor) => {
      const token = tokenNaming(await sessionIdFor());

      const refused = await listOfferings(token);
      const garbled = await listOfferings(garbledToken);

      expect(refused.status).toBe(401);
      expect(signatureOf(refused)).toBe(signatureOf(garbled));
    },
  );

  it.each(deadSessions)(
    "refuses /api/auth/me for a session that is %s, the route that bypasses scoping",
    async (_label, sessionIdFor) => {
      /*
        `/api/auth/me` and `/api/auth/change-password` carry `authenticate`
        alone and never reach `scopeToChurch`. That is why the session check
        lives on `authenticate`: put it on scoping and these two routes answer
        a token the person believed they had ended. This case fails the moment
        anyone moves it back.
      */
      const token = tokenNaming(await sessionIdFor());

      const refused = await request(app).get("/api/auth/me").set(bearer(token));
      const garbled = await request(app).get("/api/auth/me").set(bearer(garbledToken));

      expect(refused.status).toBe(401);
      expect(signatureOf(refused)).toBe(signatureOf(garbled));
    },
  );

  it("refuses a write on a dead session and writes nothing", async () => {
    const before = await offeringCount();
    const token = tokenNaming(await createChurchSession(TREASURER_ID, sessionStates.revoked()));

    const response = await request(app)
      .post("/api/offerings")
      .set(bearer(token))
      .send({ serviceId });

    expect(response.status).toBe(401);
    expect(await offeringCount()).toBe(before);
  });

  it("refuses a token minted before the session claim, which carries no session at all", async () => {
    const claimlessToken = jwt.sign(
      {
        sub: TREASURER_ID,
        churchId: CHURCH_ID,
        roles: [Role.TREASURER],
        departmentIds: [],
      },
      env.jwtSecret,
      { expiresIn: "15m" },
    );

    const refused = await listOfferings(claimlessToken);
    const garbled = await listOfferings(garbledToken);

    expect(refused.status).toBe(401);
    expect(signatureOf(refused)).toBe(signatureOf(garbled));
  });

  it("stops working the moment the Treasurer signs out, driven through the real endpoints", async () => {
    /*
      The vestry tablet. Sign in, keep the access token, sign out, present it
      again — on the money path and on the profile route that skips scoping.
    */
    const signIn = await request(app)
      .post("/api/auth/login")
      .send({ username: USERNAME, password: PASSWORD });
    expect(signIn.status).toBe(200);
    const { accessToken, refreshToken } = signIn.body.data;

    expect((await listOfferings(accessToken)).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set(bearer(accessToken))).status).toBe(200);

    const signOut = await request(app).post("/api/auth/logout").send({ refreshToken });
    expect(signOut.status).toBe(204);

    const offeringsAfter = await listOfferings(accessToken);
    const profileAfter = await request(app).get("/api/auth/me").set(bearer(accessToken));
    const garbled = await listOfferings(garbledToken);

    expect(offeringsAfter.status).toBe(401);
    expect(profileAfter.status).toBe(401);
    expect(signatureOf(offeringsAfter)).toBe(signatureOf(garbled));

    /// The write path too, because that is the one that mattered: finalizing
    /// an offering was inside the fifteen-minute window.
    const before = await offeringCount();
    const write = await request(app)
      .post("/api/offerings")
      .set(bearer(accessToken))
      .send({ serviceId });
    expect(write.status).toBe(401);
    expect(await offeringCount()).toBe(before);
  });

  it("refuses a signed-out session and a forged token identically", async () => {
    const revokedToken = tokenNaming(
      await createChurchSession(TREASURER_ID, sessionStates.revoked()),
    );
    /// Right shape, right claims, real live session — wrong secret.
    const forgedToken = jwt.sign(
      {
        sub: TREASURER_ID,
        sessionId: await createChurchSession(TREASURER_ID, sessionStates.live()),
        churchId: CHURCH_ID,
        roles: [Role.TREASURER],
        departmentIds: [],
      },
      "not-the-church-signing-secret",
      { expiresIn: "15m" },
    );

    const revokedRefusal = await listOfferings(revokedToken);
    const forgedRefusal = await listOfferings(forgedToken);

    expect(revokedRefusal.status).toBe(401);
    expect(signatureOf(revokedRefusal)).toBe(signatureOf(forgedRefusal));
  });

  it("refuses a session belonging to another account, even signed with the right secret", async () => {
    /*
      The token is signed, so its `sub` and its `sessionId` cannot disagree
      today — `authenticate` checks the session's `userId` against the token's
      `sub` anyway, and this case is what keeps that true if a second signer
      ever appears. The session below is a live one belonging to somebody else.
    */
    const otherMember = await prisma.member.create({
      data: {
        id: `${PREFIX}-member-other`,
        churchId: CHURCH_ID,
        firstName: "Daniel",
        lastName: "Okonkwo",
      },
    });
    const otherUser = await prisma.user.create({
      data: {
        id: `${PREFIX}-user-other`,
        churchId: CHURCH_ID,
        memberId: otherMember.id,
        email: `${PREFIX}-other@church.example`,
        username: `${PREFIX}.other`,
        phone: "+234 800 000 0001",
        passwordHash: "not-a-usable-hash",
        status: UserStatus.ACTIVE,
      },
    });
    await prisma.userRole.create({
      data: { churchId: CHURCH_ID, userId: otherUser.id, role: Role.TREASURER },
    });

    const somebodyElsesSession = await createChurchSession(otherUser.id, sessionStates.live());
    const token = tokenNaming(somebodyElsesSession);

    const refused = await listOfferings(token);
    const garbled = await listOfferings(garbledToken);

    expect(refused.status).toBe(401);
    expect(signatureOf(refused)).toBe(signatureOf(garbled));
  });
});

// ---------------------------------------------------------------------------
// The two surfaces answer their own way, and neither borrows the other's
// ---------------------------------------------------------------------------

withDatabase("what a dead session is told, on each surface", () => {
  it("the operator surface says it is not signed in, as every other operator refusal does", async () => {
    const token = signOwnerAccessToken(
      operatorId,
      await createOperatorSession(operatorId, sessionStates.revoked()),
    );

    const response = await request(app).get("/api/owner/churches").set(bearer(token));

    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe("You are not signed in.");
  });

  it("the church surface says the session has expired, and never that access changed", async () => {
    /*
      401 from `authenticate`, not 403 from `scopeToChurch`, so neither refusal
      can be read as the other.

      CONVENTIONS section 6 drew that line as "sessions answer 401, accounts
      answer 403". Since 2026-12-28 it is narrower than that: `authenticate`
      reads the account and its church on the session row, so a DISABLED
      account and a church off ACTIVE answer 401 too, byte-identical to a dead
      session — see "an account or a church that is no longer live" below. The
      403 that is left to `scopeToChurch` is an account that has gone from the
      database and one whose church is no longer the token's.
    */
    const token = signAccessToken({
      sub: TREASURER_ID,
      sessionId: await createChurchSession(TREASURER_ID, sessionStates.revoked()),
      churchId: CHURCH_ID,
      roles: [Role.TREASURER],
      departmentIds: [],
    });

    const response = await request(app).get("/api/offerings").set(bearer(token));

    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe("Your session has expired. Please sign in again.");
    expect(response.text).not.toContain("Your access has changed.");
  });
});

// ---------------------------------------------------------------------------
// The account and the church behind a live session
// ---------------------------------------------------------------------------

/*
  Approved 2026-12-28: `authenticate` checked the session but not the account.

  WHAT WAS WRONG. A Treasurer set to DISABLED in the database, or whose church
  was moved off ACTIVE, had nothing revoking her `Session` row. `scopeToChurch`
  caught both — but `GET /api/auth/me` and `POST /api/auth/change-password`
  carry `authenticate` alone and never reach it, so for the rest of her
  fifteen-minute access token she could still read her contact details and roles
  back and change her password. The same lookup that reads the session now reads
  the account's status and its church's status off that row, and folds a
  non-ACTIVE either into the SAME refusal.

  WHY /me IS THE CASE THAT MATTERS. It is one of the two unscoped routes, so it
  is the hole this closed and the one a regression reopens first. The scoped
  route is here as well, to pin WHICH refusal answers: `authenticate` runs
  before `scopeToChurch`, so it is the 401, not "Your access has changed."

  THE LIVE CASE IS LOAD-BEARING, as everywhere else in this file. A guard that
  refused every request would satisfy every refusal below.
*/
withDatabase("an account or a church that is no longer live, under a live session", () => {
  const tokenNaming = (sessionId: string) =>
    signAccessToken({
      sub: TREASURER_ID,
      sessionId,
      churchId: CHURCH_ID,
      roles: [Role.TREASURER],
      departmentIds: [],
    });

  const garbledToken = "not.a.real.token";

  const profile = (token: string) => request(app).get("/api/auth/me").set(bearer(token));
  const listOfferings = (token: string) => request(app).get("/api/offerings").set(bearer(token));

  /// Both of these are the state every other case in this file assumes, so each
  /// one is put back before the next case runs whether or not the case passed.
  const setAccountStatus = (status: UserStatus) =>
    prisma.user.update({ where: { id: TREASURER_ID }, data: { status } });
  const setChurchStatus = (status: ChurchStatus) =>
    prisma.church.update({ where: { id: CHURCH_ID }, data: { status } });

  beforeEach(async () => {
    await setAccountStatus(UserStatus.ACTIVE);
    await setChurchStatus(ChurchStatus.ACTIVE);
  });

  it("lets an ACTIVE account in an ACTIVE church through, so the guard is not a blanket refusal", async () => {
    const token = tokenNaming(await createChurchSession(TREASURER_ID, sessionStates.live()));

    const me = await profile(token);
    const offerings = await listOfferings(token);

    expect(me.status).toBe(200);
    expect(me.body.data.username).toBe(USERNAME);
    expect(offerings.status).toBe(200);
  });

  it("refuses /api/auth/me for an account disabled after its token was issued", async () => {
    /*
      The live, unrevoked session is the whole point: nothing about the SESSION
      is wrong here, so this case fails the moment the account half of the
      lookup goes. The baseline is taken while the account is still ACTIVE, so
      it is a genuine dead-session refusal rather than two disabled refusals
      compared with each other.
      */
    const liveSession = await createChurchSession(TREASURER_ID, sessionStates.live());
    const revokedSession = await createChurchSession(TREASURER_ID, sessionStates.revoked());
    const deadSessionRefusal = await profile(tokenNaming(revokedSession));
    expect(deadSessionRefusal.status).toBe(401);

    await setAccountStatus(UserStatus.DISABLED);

    const refused = await profile(tokenNaming(liveSession));

    expect(refused.status).toBe(401);
    expect(signatureOf(refused)).toBe(signatureOf(deadSessionRefusal));
    expect(refused.body.error.message).toBe("Your session has expired. Please sign in again.");
  });

  it("refuses a disabled account on a scoped route too, with authenticate's 401 and not scoping's 403", async () => {
    /*
      `authenticate` runs before `scopeToChurch` on every scoped router, so the
      scoped route answers the same 401 as the unscoped one. If this ever reads
      403 "Your access has changed.", the account half has been moved back to
      `scopeToChurch` and /api/auth/me is unguarded again.
    */
    const liveSession = await createChurchSession(TREASURER_ID, sessionStates.live());

    await setAccountStatus(UserStatus.DISABLED);

    const refused = await listOfferings(tokenNaming(liveSession));

    expect(refused.status).toBe(401);
    expect(refused.body.error.message).toBe("Your session has expired. Please sign in again.");
    expect(refused.text).not.toContain("Your access has changed.");
  });

  it("refuses a disabled account exactly as it refuses a forged token", async () => {
    /*
      Indistinguishable, byte for byte. The holder of a lifted token must learn
      only that it is dead — not that it was real until somebody switched the
      account off, which would confirm both the account and that it mattered.
    */
    const liveSession = await createChurchSession(TREASURER_ID, sessionStates.live());
    /// Right shape, right claims, a real live session — wrong secret.
    const forgedToken = jwt.sign(
      {
        sub: TREASURER_ID,
        sessionId: await createChurchSession(TREASURER_ID, sessionStates.live()),
        churchId: CHURCH_ID,
        roles: [Role.TREASURER],
        departmentIds: [],
      },
      "not-the-church-signing-secret",
      { expiresIn: "15m" },
    );
    const forgedRefusal = await profile(forgedToken);
    const garbledRefusal = await profile(garbledToken);

    await setAccountStatus(UserStatus.DISABLED);

    const refused = await profile(tokenNaming(liveSession));

    expect(refused.status).toBe(401);
    expect(signatureOf(refused)).toBe(signatureOf(forgedRefusal));
    expect(signatureOf(refused)).toBe(signatureOf(garbledRefusal));
  });

  /// SUSPENDED and CLOSED are both "not ACTIVE", and ACTIVE is the one status a
  /// session is admitted on, so neither may be let through.
  const inactiveChurchStatuses: ChurchStatus[] = [ChurchStatus.SUSPENDED, ChurchStatus.CLOSED];

  it.each(inactiveChurchStatuses)(
    "refuses an ACTIVE account under a live session when its church is %s, on both routes",
    async (churchStatus) => {
      const liveSession = await createChurchSession(TREASURER_ID, sessionStates.live());
      const deadSessionRefusal = await profile(
        tokenNaming(await createChurchSession(TREASURER_ID, sessionStates.revoked())),
      );
      expect(deadSessionRefusal.status).toBe(401);

      await setChurchStatus(churchStatus);

      const unscoped = await profile(tokenNaming(liveSession));
      const scoped = await listOfferings(tokenNaming(liveSession));

      expect(unscoped.status).toBe(401);
      expect(signatureOf(unscoped)).toBe(signatureOf(deadSessionRefusal));
      expect(scoped.status).toBe(401);
      expect(signatureOf(scoped)).toBe(signatureOf(deadSessionRefusal));
      expect(scoped.text).not.toContain("Your access has changed.");
      /// The account itself was never touched, so the refusal can only be the
      /// church's status.
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: TREASURER_ID } })).status,
      ).toBe(UserStatus.ACTIVE);
    },
  );

  it("refuses a disabled account the write path as well, and writes nothing", async () => {
    const before = await prisma.offering.count({ where: { churchId: CHURCH_ID } });
    const liveSession = await createChurchSession(TREASURER_ID, sessionStates.live());

    await setAccountStatus(UserStatus.DISABLED);

    const response = await request(app)
      .post("/api/offerings")
      .set(bearer(tokenNaming(liveSession)))
      .send({ serviceId });

    expect(response.status).toBe(401);
    expect(await prisma.offering.count({ where: { churchId: CHURCH_ID } })).toBe(before);
  });
});
