import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { hashPassword, signAccessToken } from "../src/lib/auth";
import { signOwnerAccessToken } from "../src/lib/ownerAuth";
import {
  createChurchSession,
  createOperatorSession,
  SESSION_ID_THAT_NAMES_NOTHING,
  sessionStates,
  signOperatorTokenWithSession,
} from "./sessionFixtures";
import {
  ChurchStatus,
  PlatformOperatorStatus,
  Role,
  UserStatus,
} from "../src/generated/prisma/enums";

/*
  The platform owner's churches: GET, POST and GET /:id under
  /api/owner/churches.

  Three things this file is for, in order of how much they matter.

  1. The surface is the operator's and nobody else's. A church user's access
     token is a real, correctly signed token — it just belongs to the other
     surface — and it must be refused here exactly as a forged one is.
  2. DEC-15 holds on the wire. An operator reads platform metadata and never
     member or financial data, so these responses are asserted field by field
     rather than "contains what we expect": a leak is an EXTRA key, and only an
     exact key set catches one.
  3. A created church really is persisted, in the state it claims. The whole
     reason this endpoint exists is that "Add a church" used to write to
     localStorage, so a test that only reads the response body would re-create
     the original problem one layer down. Every create case below re-reads the
     row from the database.

  Runs against the real database for the same reason ownerAuth.test.ts does:
  the transaction, the unique slug and the five step rows are database
  behaviour, and a fake that agreed with the code would prove only that the
  code agrees with itself.
*/

const SETUP_TIMEOUT = 60_000;

/*
  A per-case budget for the file, following ownerAuth.test.ts. Nothing here
  hashes a password, but every case is several round trips to a hosted
  database and the create cases are a transaction of six writes. The default
  5000ms is a figure these pass under alone and fail under on a full run.
*/
vi.setConfig({ testTimeout: 30_000 });

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/// Status plus the exact body, as the isolation suite does: two refusals are
/// indistinguishable only if this string matches.
const signatureOf = (response: request.Response) => `${response.status} ${response.text}`;

/// Everything this suite writes is prefixed, so the cleanup below can empty
/// exactly its own rows and nothing a neighbouring suite left behind.
const PREFIX = "test-owner-churches";

const OPERATOR_EMAIL = `${PREFIX}-operator@platform.example`;
/// Not a credential: a fixture password for the one case below that signs in
/// through the real endpoint, because the session id it asserts has to be the
/// one a sign-in minted rather than one a test wrote.
const OPERATOR_PASSWORD = "a-fixture-password-12345";

const LIVE_CHURCH_ID = `${PREFIX}-live`;
const CLOSED_CHURCH_ID = `${PREFIX}-closed`;

let operatorToken: string;
let operatorId: string;
let databaseError: unknown = null;

/// A well-formed church, as O2 submits one. Cases that test a single rule
/// spread this and override the one field.
const VALID_FORM = {
  name: "Chapel of Grace Assembly",
  shortName: "Chapel of Grace",
  cityState: "Enugu, Enugu State",
  sundayServices: "7:30 AM and 10:00 AM",
  secretaryName: "Ifeoma Balogun",
  secretaryWhatsappNumber: "+234 803 000 3344",
  aiHelpEnabled: true,
};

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

/*
  Every row this suite could have written, in dependency order.

  Churches created by POST get cuid ids rather than prefixed ones, so they are
  found by a field this suite controls instead. `secretaryName` is that field:
  every case below spreads VALID_FORM, and the ones that override something
  override `name`, `shortName`, `sundayServices` or the Secretary's number —
  never her name.

  **A case that overrides `secretaryName` leaves its church behind.** If you add
  one, give it a cleanup of its own or widen this.
*/
async function emptyFixtures() {
  const churchIds = (
    await prisma.church.findMany({
      where: {
        OR: [
          { id: { startsWith: PREFIX } },
          { secretaryName: VALID_FORM.secretaryName },
        ],
      },
      select: { id: true },
    })
  ).map((church) => church.id);

  if (churchIds.length > 0) {
    await prisma.userRole.deleteMany({ where: { churchId: { in: churchIds } } });
    await prisma.session.deleteMany({ where: { user: { churchId: { in: churchIds } } } });
    await prisma.user.deleteMany({ where: { churchId: { in: churchIds } } });
    await prisma.member.deleteMany({ where: { churchId: { in: churchIds } } });
    /*
      Before the churches, and before the operators below, because
      `PlatformAuditEvent` restricts BOTH of its foreign keys on purpose
      (REVIEW-FINDINGS F-33): a church delete and an operator delete each fail
      with 23001 while a row here still names them. Every PATCH case that
      actually changes something writes one, so without this line the suite
      passes and then dies in teardown — which is F-09's shape, and the
      constraint doing exactly its job.
    */
    await prisma.platformAuditEvent.deleteMany({ where: { churchId: { in: churchIds } } });
    await prisma.church.deleteMany({ where: { id: { in: churchIds } } });
  }

  /// By prefix, not by the one email, so a case that needs an operator of its
  /// own (the disabled-operator case below) does not leave a row behind.
  await prisma.platformOperator.deleteMany({ where: { email: { startsWith: PREFIX } } });
}

/*
  A live church with two accounts: one ACTIVE, one still PENDING_APPROVAL.

  The two statuses are the point. `userCount` and `activeUserCount` have to
  differ, or a presenter that returned the same number twice would pass — and
  the accounts give the DEC-15 cases a real name and a real email to look for
  in a response that must not carry either.
*/
async function buildLiveChurch() {
  await prisma.church.create({
    data: {
      id: LIVE_CHURCH_ID,
      slug: `${PREFIX}-live`,
      name: "Living Word Cathedral",
      status: ChurchStatus.ACTIVE,
      cityState: "Ibadan, Oyo State",
      secretaryName: "Amaka Nwosu",
      secretaryWhatsappNumber: "+234 806 111 3333",
      liveSince: new Date("2026-11-02T09:00:00.000Z"),
      enabledModules: ["offerings"],
    },
  });

  const accountFor = async (key: string, status: UserStatus) => {
    const member = await prisma.member.create({
      data: {
        id: `${LIVE_CHURCH_ID}-member-${key}`,
        churchId: LIVE_CHURCH_ID,
        firstName: "Chidinma",
        lastName: key === "active" ? "Okafor" : "Uzoma",
      },
    });
    await prisma.user.create({
      data: {
        id: `${LIVE_CHURCH_ID}-user-${key}`,
        churchId: LIVE_CHURCH_ID,
        memberId: member.id,
        email: `${PREFIX}-${key}@congregation.example`,
        username: `${PREFIX}.${key}`,
        phone: "+234 800 000 0000",
        // Not a credential: nothing signs in through this file.
        passwordHash: "not-a-usable-hash",
        status,
      },
    });
  };

  await accountFor("active", UserStatus.ACTIVE);
  await accountFor("waiting", UserStatus.PENDING_APPROVAL);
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

  const operator = await prisma.platformOperator.create({
    data: { email: OPERATOR_EMAIL, passwordHash: "not-a-usable-hash" },
  });
  operatorToken = await signOperatorTokenWithSession(operator.id);
  operatorId = operator.id;

  await buildLiveChurch();

  /// A closed church, so "the list leaves CLOSED out" is a claim about a row
  /// that exists rather than about one nobody wrote.
  await prisma.church.create({
    data: {
      id: CLOSED_CHURCH_ID,
      slug: `${PREFIX}-closed`,
      name: "Bethel Memorial Church",
      status: ChurchStatus.CLOSED,
      enabledModules: [],
    },
  });
}, SETUP_TIMEOUT);

afterAll(async () => {
  if (databaseError === null) await emptyFixtures();
  await prisma.$disconnect();
});

describe("the database this suite needs", () => {
  it("is reachable, because nothing below can be proved without it", () => {
    expect(
      databaseError === null,
      "server/.env.test's DATABASE_URL is unreachable, so every owner " +
        "churches case below was skipped. Point it at a database the suite " +
        "may empty and run `npx prisma migrate deploy` against it. Nothing " +
        "in src/ is implicated.",
    ).toBe(true);
  });
});

const withDatabase = describe.runIf(() => databaseError === null);

// ---------------------------------------------------------------------------

withDatabase("who may reach this surface at all", () => {
  const routes: [string, () => request.Test][] = [
    ["GET /api/owner/churches", () => request(app).get("/api/owner/churches")],
    [
      "GET /api/owner/churches/:id",
      () => request(app).get(`/api/owner/churches/${LIVE_CHURCH_ID}`),
    ],
    [
      "POST /api/owner/churches",
      () => request(app).post("/api/owner/churches").send(VALID_FORM),
    ],
    [
      "PATCH /api/owner/churches/:id",
      () =>
        request(app)
          .patch(`/api/owner/churches/${LIVE_CHURCH_ID}`)
          .send({ name: "Renamed By Somebody With No Token" }),
    ],
  ];

  it.each(routes)("%s refuses a caller with no token", async (_label, send) => {
    const response = await send();

    expect(response.status).toBe(401);
  });

  it.each(routes)("%s refuses a church user's own access token", async (_label, send) => {
    /*
      The case this file exists for. This token is genuine — correctly signed,
      unexpired, naming a real church and a real role — and it belongs to the
      other surface. It is signed with the CHURCH secret, so `authenticateOwner`
      cannot verify it, which is the separation DEC-14/19 asked for working as
      a property of the keys rather than of a branch somebody has to remember.
    */
    const churchUserToken = signAccessToken({
      sub: `${LIVE_CHURCH_ID}-user-active`,
      /// A real `Session` row, so this token is everything a working church
      /// token is and the only thing wrong with it here is the surface it
      /// belongs to (CONVENTIONS section 6).
      sessionId: await createChurchSession(`${LIVE_CHURCH_ID}-user-active`),
      churchId: LIVE_CHURCH_ID,
      roles: [Role.SECRETARY, Role.TREASURER, Role.PASTOR],
      departmentIds: [],
    });

    const response = await send().set(bearer(churchUserToken));

    expect(response.status).toBe(401);
  });

  it("refuses a church user's token and a missing one identically", async () => {
    const churchUserToken = signAccessToken({
      sub: `${LIVE_CHURCH_ID}-user-active`,
      /// A real `Session` row, so this token is everything a working church
      /// token is and the only thing wrong with it here is the surface it
      /// belongs to (CONVENTIONS section 6).
      sessionId: await createChurchSession(`${LIVE_CHURCH_ID}-user-active`),
      churchId: LIVE_CHURCH_ID,
      roles: [Role.SECRETARY],
      departmentIds: [],
    });

    const withChurchToken = await request(app)
      .get("/api/owner/churches")
      .set(bearer(churchUserToken));
    const withNoToken = await request(app).get("/api/owner/churches");
    const withNonsense = await request(app)
      .get("/api/owner/churches")
      .set(bearer("not.a.real.token"));

    // Three different wrong credentials, one answer. Nothing in the refusal
    // says which kind of wrong it was, so none of them can be used to learn
    // that the other surface exists.
    expect(signatureOf(withChurchToken)).toBe(signatureOf(withNoToken));
    expect(signatureOf(withNonsense)).toBe(signatureOf(withNoToken));
  });

  it("writes nothing when it refuses a create", async () => {
    // A refusal that had already written the row would be the worst of both.
    const before = await prisma.church.count();

    await request(app).post("/api/owner/churches").send(VALID_FORM);

    expect(await prisma.church.count()).toBe(before);
  });
});

// ---------------------------------------------------------------------------

withDatabase("GET /api/owner/churches", () => {
  it("lists the churches an operator may see", async () => {
    const response = await request(app)
      .get("/api/owner/churches")
      .set(bearer(operatorToken));

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.data)).toBe(true);

    const ids = response.body.data.map((church: { id: string }) => church.id);
    expect(ids).toContain(LIVE_CHURCH_ID);
  });

  it("leaves CLOSED churches out, because no owner screen renders one", async () => {
    const response = await request(app)
      .get("/api/owner/churches")
      .set(bearer(operatorToken));

    const ids = response.body.data.map((church: { id: string }) => church.id);
    expect(ids).not.toContain(CLOSED_CHURCH_ID);
  });

  it("names the database's status in the product's words", async () => {
    const response = await request(app)
      .get("/api/owner/churches")
      .set(bearer(operatorToken));

    const live = response.body.data.find(
      (church: { id: string }) => church.id === LIVE_CHURCH_ID,
    );

    // ACTIVE is the column; "live" is what O1 prints. The screens never have
    // to know the two are the same thing.
    expect(live.status).toBe("live");
  });

  it("sorts by name, so the order is stable rather than whatever came back", async () => {
    const response = await request(app)
      .get("/api/owner/churches")
      .set(bearer(operatorToken));

    const names = response.body.data.map((church: { name: string }) => church.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

// ---------------------------------------------------------------------------

withDatabase("what an operator is shown about a church (DEC-15)", () => {
  /*
    DEC-15, decided 15 December and confirmed 16 December: platform metadata
    only, never member or financial data, no break-glass.

    The assertion is on the EXACT key set, not on the presence of the keys
    expected. A leak is a field nobody meant to send — the `include` that
    widened, the `select` somebody dropped — and only an exact comparison sees
    one arrive.
  */
  const EXPECTED_KEYS = [
    "activeUserCount",
    "aiHelp",
    "cityState",
    "id",
    "liveSince",
    "name",
    "secretary",
    "shortName",
    "slug",
    "startedAt",
    "status",
    "sundayServices",
    "userCount",
  ];

  it("sends exactly these fields and no others", async () => {
    const response = await request(app)
      .get(`/api/owner/churches/${LIVE_CHURCH_ID}`)
      .set(bearer(operatorToken));

    expect(Object.keys(response.body.data).sort()).toEqual(EXPECTED_KEYS);
  });

  it("sends the same fields from the list as from the single read", async () => {
    const list = await request(app).get("/api/owner/churches").set(bearer(operatorToken));
    const listed = list.body.data.find(
      (church: { id: string }) => church.id === LIVE_CHURCH_ID,
    );

    const single = await request(app)
      .get(`/api/owner/churches/${LIVE_CHURCH_ID}`)
      .set(bearer(operatorToken));

    // One query shape backs both, and this is what holds them to it: a list
    // that quietly carried more than the detail screen would be a leak that
    // nobody was looking at.
    expect(listed).toEqual(single.body.data);
  });

  it("counts the church's accounts without naming any of them", async () => {
    const response = await request(app)
      .get(`/api/owner/churches/${LIVE_CHURCH_ID}`)
      .set(bearer(operatorToken));

    expect(response.body.data.userCount).toBe(2);
    expect(response.body.data.activeUserCount).toBe(1);

    // The member names, the account emails and the usernames of the two
    // accounts that produced those figures. A count is metadata; these are the
    // people behind it, and DEC-15 is the line between.
    const body = JSON.stringify(response.body);
    expect(body).not.toContain("Chidinma");
    expect(body).not.toContain("Okafor");
    expect(body).not.toContain("Uzoma");
    expect(body).not.toContain("congregation.example");
    expect(body).not.toContain(`${PREFIX}.active`);
  });

  it("carries no offering, report or attendance figure", async () => {
    const response = await request(app)
      .get(`/api/owner/churches/${LIVE_CHURCH_ID}`)
      .set(bearer(operatorToken));

    for (const forbidden of [
      "offering",
      "Kobo",
      "kobo",
      "total",
      "attendance",
      "report",
      "bucket",
    ]) {
      expect(JSON.stringify(response.body), forbidden).not.toContain(forbidden);
    }
  });
});

// ---------------------------------------------------------------------------

withDatabase("GET /api/owner/churches/:id", () => {
  it("answers an id that names nothing with the sentence every absent thing gets", async () => {
    const response = await request(app)
      .get("/api/owner/churches/no-such-church-q7x2k9")
      .set(bearer(operatorToken));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("answers a missing church and an unmounted path identically", async () => {
    /*
      The same property the church-facing surface has. Here there is no second
      church to confuse a row with, but the refusal still names no record and
      no kind of record, so a guessed id learns nothing from the difference
      between "not a church" and "not a route".
    */
    const missing = await request(app)
      .get("/api/owner/churches/no-such-church-q7x2k9")
      .set(bearer(operatorToken));
    const unmounted = await request(app)
      .get("/api/owner/q7x2k9")
      .set(bearer(operatorToken));

    expect(signatureOf(missing)).toBe(signatureOf(unmounted));
  });

  it("still returns a CLOSED church, so a kept link does not break", async () => {
    const response = await request(app)
      .get(`/api/owner/churches/${CLOSED_CHURCH_ID}`)
      .set(bearer(operatorToken));

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("closed");
  });
});

// ---------------------------------------------------------------------------

withDatabase("POST /api/owner/churches", () => {
  /// Re-read from the database rather than from the response. The reason this
  /// endpoint exists is that the form used to write to localStorage, so a case
  /// that trusted the response body would be the original bug one layer down.
  const storedChurch = (id: string) => prisma.church.findUnique({ where: { id } });

  it("creates the church and answers 201 with it", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send(VALID_FORM);

    expect(response.status).toBe(201);

    const stored = await storedChurch(response.body.data.id);
    expect(stored).not.toBeNull();
    expect(stored!.name).toBe(VALID_FORM.name);
    expect(stored!.cityState).toBe(VALID_FORM.cityState);
    expect(stored!.shortName).toBe(VALID_FORM.shortName);
    expect(stored!.sundayServices).toBe(VALID_FORM.sundayServices);
    expect(stored!.secretaryName).toBe(VALID_FORM.secretaryName);
    expect(stored!.secretaryWhatsappNumber).toBe(VALID_FORM.secretaryWhatsappNumber);
    expect(stored!.aiHelpEnabled).toBe(true);
  });

  it("starts it in ONBOARDING, not ACTIVE", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Mount Zion Tabernacle" });

    const stored = await storedChurch(response.body.data.id);

    /*
      The column, not the word. `scopeToChurch` admits a session only to a church
      whose status is exactly ACTIVE, so this one value decides whether anybody
      may sign in. Nothing yet sends the Secretary her login, so a church created
      here genuinely has nobody who can — and ACTIVE would claim it was live.

      Whether a church should instead be live from creation is open (DEC-28): the
      canvas shows every church as live, with "needs attention" meaning the
      Secretary has not signed in. This case pins today's answer so that changing
      it has to be deliberate rather than incidental.
    */
    expect(stored!.status).toBe(ChurchStatus.ONBOARDING);
    expect(response.body.data.status).toBe("onboarding");
    expect(stored!.liveSince).toBeNull();
    expect(stored!.onboardingStartedAt).not.toBeNull();
  });

  it("creates no account for the Secretary it was given", async () => {
    /*
      DEC-14: the Secretary gets a setup link at step five and creates her own
      account. Writing one here would be deciding account identity silently,
      which CLAUDE.md names outright — and it would be an account with a
      password nobody chose.
    */
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Cornerstone Chapel" });

    const churchId = response.body.data.id;
    expect(await prisma.user.count({ where: { churchId } })).toBe(0);
    expect(await prisma.member.count({ where: { churchId } })).toBe(0);
    expect(await prisma.userRole.count({ where: { churchId } })).toBe(0);

    // The name and number are recorded as a contact, which is what the owner
    // screens show until she signs in.
    expect(response.body.data.secretary).toEqual({
      fullName: VALID_FORM.secretaryName,
      whatsappNumber: VALID_FORM.secretaryWhatsappNumber,
    });
  });

  it("derives a slug from the name", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "St. Andrew's Parish, Lekki" });

    expect(response.body.data.slug).toBe("st-andrew-s-parish-lekki");
  });

  it("gives two churches with the same name different slugs", async () => {
    /*
      "Two unrelated churches may legitimately share a name" — the schema's own
      comment on why `name` is not unique. `slug` is the one that has to be
      distinct, and it is derived, so sharing a name is exactly the case that
      makes it collide.
    */
    const first = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Grace Assembly" });
    const second = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Grace Assembly" });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.data.slug).toBe("grace-assembly");
    expect(second.body.data.slug).toBe("grace-assembly-2");
    expect(first.body.data.id).not.toBe(second.body.data.id);
  });

  it("refuses a form missing what O2 marks required, naming each field", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ name: "   ", cityState: "" });

    expect(response.status).toBe(400);
    // Field-level messages, so the form has something to render against each
    // input rather than one sentence at the top.
    // The four O2 marks required, and nothing else. Three fields left this list
    // with DEC-28: the church's own number, the name Meta showed on it, and the
    // Meta admin who approved it.
    expect(Object.keys(response.body.error.details.fields).sort()).toEqual([
      "cityState",
      "name",
      "secretaryName",
      "secretaryWhatsappNumber",
    ]);
  });

  it("refuses a WhatsApp number that is not a number", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, secretaryWhatsappNumber: "ask the pastor" });

    expect(response.status).toBe(400);
    expect(response.body.error.details.fields.secretaryWhatsappNumber).toBeDefined();
  });

  it("keeps a number in the format it was typed in", async () => {
    /*
      "Phone fields accept any format" — the owner journey spec. The owner copies
      it off the church's onboarding form and the Secretary reads it back to
      check it is hers, so a field that quietly normalised it would break the one
      comparison it exists for. It is also where her login gets sent.
    */
    const typed = "+234 (0) 802-000-9999";
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Faith Clinic Mission", secretaryWhatsappNumber: typed });

    expect(response.body.data.secretary.whatsappNumber).toBe(typed);
    expect((await storedChurch(response.body.data.id))!.secretaryWhatsappNumber).toBe(typed);
  });

  it("records an omitted optional field as nothing, not as an empty answer", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({
        ...VALID_FORM,
        name: "Open Heavens Centre",
        shortName: "",
        sundayServices: "",
      });

    const stored = await storedChurch(response.body.data.id);

    // "" would record a blank as though somebody had answered. null records
    // that nobody did, which is the true thing.
    expect(stored!.shortName).toBeNull();
    expect(stored!.sundayServices).toBeNull();
    expect(response.body.data.shortName).toBeNull();
  });

  it("enables no modules, because what this church has is not decided here", async () => {
    // DEC-17 — whether modules are church-editable configuration or a
    // platform-set entitlement — is open, and a create that quietly turned
    // some on would be answering it.
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Redeemed Hope Centre" });

    expect((await storedChurch(response.body.data.id))!.enabledModules).toEqual([]);
  });

  it("leaves no half-written church behind when the form is refused", async () => {
    const before = await prisma.church.count();

    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, secretaryWhatsappNumber: "ask the pastor" });

    /*
      The 400 is asserted, not assumed. This case used to provoke its refusal
      with a bad `metaAdminEmail`, and DEC-28 removed that field — zod strips a
      key it does not know, so the request would have become VALID and this
      would have gone on passing while creating a church on every run. A count
      that has not moved proves nothing unless the request was actually refused.
    */
    expect(response.status).toBe(400);
    expect(await prisma.church.count()).toBe(before);
  });
});

// ---------------------------------------------------------------------------

withDatabase("PATCH /api/owner/churches/:id", () => {
  /*
    The defect this endpoint exists to fix: "Edit details" updated the screen
    and `localStorage` and issued no request at all, so an edit survived a
    reload and looked permanently saved while the database never heard about
    it. Every case below therefore re-reads the row, exactly as the POST cases
    above do.

    Each case edits its OWN church, created here with a prefixed id so
    `emptyFixtures` takes it away again. Sharing one row across cases would
    make a failure depend on which case ran first.
  */

  let editableCount = 0;

  /// A live church with every column this route must NOT touch set to
  /// something distinguishable, so "unchanged" is a real comparison rather
  /// than null equalling null.
  async function anEditableChurch() {
    editableCount += 1;
    const id = `${PREFIX}-patch-${editableCount}`;

    return prisma.church.create({
      data: {
        id,
        slug: id,
        name: "Pillar of Faith Assembly",
        shortName: "Pillar of Faith",
        cityState: "Aba, Abia State",
        sundayServices: "8:00 AM and 10:30 AM",
        status: ChurchStatus.ACTIVE,
        secretaryName: "Blessing Eze",
        secretaryWhatsappNumber: "+234 805 222 4141",
        aiHelpEnabled: true,
        liveSince: new Date("2026-10-05T08:00:00.000Z"),
        onboardingStartedAt: new Date("2026-09-20T08:00:00.000Z"),
        enabledModules: ["offerings", "attendance"],
        timezone: "Africa/Lagos",
      },
    });
  }

  const storedChurch = (id: string) => prisma.church.findUniqueOrThrow({ where: { id } });

  const patch = (id: string, body: unknown) =>
    request(app)
      .patch(`/api/owner/churches/${id}`)
      .set(bearer(operatorToken))
      .send(body as object);

  // -------------------------------------------------------------------------
  // Who may reach it
  // -------------------------------------------------------------------------

  it("refuses a church user's own token and a missing one identically", async () => {
    /*
      The token below is genuine: correctly signed with the CHURCH secret,
      unexpired, naming a real account in a real church. It belongs to the
      other surface, and the refusal must not tell it that this surface is
      there at all — so it has to match the refusal a request with no
      credential gets, byte for byte.
    */
    const churchUserToken = signAccessToken({
      sub: `${LIVE_CHURCH_ID}-user-active`,
      /// A real `Session` row, so this token is everything a working church
      /// token is and the only thing wrong with it here is the surface it
      /// belongs to (CONVENTIONS section 6).
      sessionId: await createChurchSession(`${LIVE_CHURCH_ID}-user-active`),
      churchId: LIVE_CHURCH_ID,
      roles: [Role.SECRETARY, Role.TREASURER, Role.PASTOR],
      departmentIds: [],
    });

    const church = await anEditableChurch();
    const body = { name: "Renamed By A Church User" };

    const withChurchToken = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .set(bearer(churchUserToken))
      .send(body);
    const withNoToken = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .send(body);

    expect(withChurchToken.status).toBe(401);
    expect(signatureOf(withChurchToken)).toBe(signatureOf(withNoToken));

    // And neither of them wrote. A refusal that had already renamed the church
    // would be the defect this endpoint was built to end.
    expect((await storedChurch(church.id)).name).toBe(church.name);
  });

  it("refuses an operator disabled since their token was issued, and the church is not renamed", async () => {
    /*
      The case that pins the revocation window shut, and it lives HERE on
      purpose.

      A signed access token is a fifteen-minute snapshot of who the signer was
      at sign-in. `authenticateOwner` re-reads the operator row on every
      request precisely so an operator disabled at 10:00 cannot keep renaming
      churches until that snapshot ages out. The equivalent case in
      `ownerAuth.test.ts` runs against `GET /api/owner/auth/me`, which has a
      status check of its OWN — so it would answer 401 with the middleware's
      query deleted, and a refactor calling that query redundant would reopen
      the window with a green suite. This route has no status check of its own,
      so it refuses if and only if the guard is still there.
    */
    const disabledOperator = await prisma.platformOperator.create({
      data: {
        email: `${PREFIX}-disabled-operator@platform.example`,
        passwordHash: "not-a-usable-hash",
      },
    });
    /// Signed while the row is ACTIVE: a genuinely valid token, not a forged one.
    const tokenIssuedWhileActive = await signOperatorTokenWithSession(disabledOperator.id);

    const church = await anEditableChurch();
    const body = { name: "Renamed By A Disabled Operator" };

    /// It works first, so the refusal below can only be about the revocation.
    const beforeDisabling = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .set(bearer(tokenIssuedWhileActive))
      .send({ name: "Renamed While Still Active" });
    expect(beforeDisabling.status).toBe(200);

    await prisma.platformOperator.update({
      where: { id: disabledOperator.id },
      data: { status: PlatformOperatorStatus.DISABLED },
    });

    const nameAtDisabling = (await storedChurch(church.id)).name;

    const refused = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .set(bearer(tokenIssuedWhileActive))
      .send(body);
    const withNoToken = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .send(body);

    expect(refused.status).toBe(401);
    // Byte for byte against the no-credential refusal: nothing may tell the
    // holder of a switched-off operator's token that the account is real.
    expect(signatureOf(refused)).toBe(signatureOf(withNoToken));
    expect(refused.body).toEqual(withNoToken.body);
    expect(JSON.stringify(refused.body)).not.toContain(disabledOperator.id);
    expect(JSON.stringify(refused.body)).not.toContain(disabledOperator.email);

    // And the database, not the response: the rename did not happen.
    expect((await storedChurch(church.id)).name).toBe(nameAtDisabling);
    expect((await storedChurch(church.id)).name).not.toBe(body.name);
  });

  // -------------------------------------------------------------------------
  // An id that names nothing
  // -------------------------------------------------------------------------

  it("answers an unknown id with the identical body the read answers with", async () => {
    const missingId = "no-such-church-q7x2k9";

    const edited = await patch(missingId, { name: "Church That Is Not There" });
    const read = await request(app)
      .get(`/api/owner/churches/${missingId}`)
      .set(bearer(operatorToken));

    expect(edited.status).toBe(404);
    // Status, body and message together. A PATCH that answered an unknown id
    // differently from a GET would be a way to ask "does this church exist"
    // and get an answer, which is the one thing state U1 forbids.
    expect(signatureOf(edited)).toBe(signatureOf(read));
    expect(edited.body.error.code).toBe("NOT_FOUND");
  });

  // -------------------------------------------------------------------------
  // The three columns, and the fence around them
  // -------------------------------------------------------------------------

  it("saves the three details to the database, not just to the response", async () => {
    const church = await anEditableChurch();

    const response = await patch(church.id, {
      name: "Pillar of Faith Cathedral",
      shortName: "Pillar Cathedral",
      cityState: "Umuahia, Abia State",
    });

    expect(response.status).toBe(200);

    const stored = await storedChurch(church.id);
    expect(stored.name).toBe("Pillar of Faith Cathedral");
    expect(stored.shortName).toBe("Pillar Cathedral");
    expect(stored.cityState).toBe("Umuahia, Abia State");

    // And the response says the same thing the row does.
    expect(response.body.data.name).toBe(stored.name);
    expect(response.body.data.shortName).toBe(stored.shortName);
    expect(response.body.data.cityState).toBe(stored.cityState);
  });

  it("changes nothing but the columns the dialog holds", async () => {
    const church = await anEditableChurch();

    /*
      Every one of these is a column an operator must not be able to move
      through this route: status and liveSince are lifecycle, slug is
      identity, enabledModules is DEC-17, the Secretary's number is where a
      login gets sent, and timezone is church configuration. Zod STRIPS a key
      it does not know rather than refusing it, so the outcome is what is
      asserted here and not a 400 — a stripped key and a written one both
      answer 200, and only the row can tell them apart.
    */
    const response = await patch(church.id, {
      name: "Pillar of Faith Assembly, Aba",
      status: "CLOSED",
      slug: "pillar-of-faith-hijacked",
      enabledModules: [],
      secretaryWhatsappNumber: "+234 999 999 9999",
      aiHelpEnabled: false,
      liveSince: "2020-01-01T00:00:00.000Z",
      timezone: "Europe/London",
    });

    expect(response.status).toBe(200);

    const stored = await storedChurch(church.id);

    // The one field that was allowed to move.
    expect(stored.name).toBe("Pillar of Faith Assembly, Aba");

    // And the seven that were not.
    expect(stored.status).toBe(church.status);
    expect(stored.slug).toBe(church.slug);
    expect(stored.enabledModules).toEqual(church.enabledModules);
    expect(stored.secretaryWhatsappNumber).toBe(church.secretaryWhatsappNumber);
    expect(stored.secretaryName).toBe(church.secretaryName);
    expect(stored.aiHelpEnabled).toBe(church.aiHelpEnabled);
    expect(stored.liveSince?.toISOString()).toBe(church.liveSince?.toISOString());
    expect(stored.timezone).toBe(church.timezone);
    expect(stored.sundayServices).toBe(church.sundayServices);
    expect(stored.onboardingStartedAt?.toISOString()).toBe(
      church.onboardingStartedAt?.toISOString(),
    );
  });

  it("leaves a column the caller never mentioned alone", async () => {
    const church = await anEditableChurch();

    await patch(church.id, { name: "Pillar of Faith Centre" });

    const stored = await storedChurch(church.id);

    // "Don't touch it" and "clear it" are different instructions, and this is
    // the first half: an absent key is not an empty answer.
    expect(stored.shortName).toBe(church.shortName);
    expect(stored.cityState).toBe(church.cityState);
  });

  it("does not move the slug when the church is renamed", async () => {
    const church = await anEditableChurch();

    const response = await patch(church.id, { name: "Completely Different Name" });

    // Deliberate: the slug is how a church is identified, and a correction to
    // a spelling must not move the church out from under anything holding the
    // old handle.
    expect(response.body.data.slug).toBe(church.slug);
    expect((await storedChurch(church.id)).slug).toBe(church.slug);
  });

  // -------------------------------------------------------------------------
  // Clearing
  // -------------------------------------------------------------------------

  it("clears the short name for both null and an empty string", async () => {
    const byNull = await anEditableChurch();
    const byEmptyString = await anEditableChurch();

    expect((await patch(byNull.id, { shortName: null })).status).toBe(200);
    expect((await patch(byEmptyString.id, { shortName: "" })).status).toBe(200);

    // A cleared input is an answer of "none", not a stored blank — so both
    // spellings have to reach the column as null and neither as "".
    for (const id of [byNull.id, byEmptyString.id]) {
      const stored = await storedChurch(id);
      expect(stored.shortName, id).toBeNull();
    }
  });

  it("refuses to clear the city, for both null and an empty string, and leaves it alone", async () => {
    /*
      `shortName` is the only clearable field (Michael, 2026-12-28). `createChurchSchema`
      makes `cityState` required, so a PATCH that emptied it would put a church
      into a state the create form cannot produce — a church on the owner's
      list with no city. A city can be CHANGED but not emptied, so both
      spellings of "none" have to be refused, not quietly accepted and not
      silently ignored.
    */
    const byNull = await anEditableChurch();
    const byEmptyString = await anEditableChurch();

    const nullResponse = await patch(byNull.id, { cityState: null });
    const emptyStringResponse = await patch(byEmptyString.id, { cityState: "" });
    const whitespaceChurch = await anEditableChurch();
    const whitespaceResponse = await patch(whitespaceChurch.id, { cityState: "   " });

    expect(nullResponse.status).toBe(400);
    expect(emptyStringResponse.status).toBe(400);
    // Whitespace is the third spelling of the same thing, and `requiredText`
    // trims — so it has to land with the other two, not sneak a blank through.
    expect(whitespaceResponse.status).toBe(400);

    // A field-level message, so the dialog has an input to render it against.
    for (const response of [nullResponse, emptyStringResponse, whitespaceResponse]) {
      expect(response.body.error.details.fields.cityState).toBeDefined();
    }

    // Refused means nothing written: the stored city is the one it started with.
    for (const church of [byNull, byEmptyString, whitespaceChurch]) {
      const stored = await storedChurch(church.id);
      expect(stored.cityState, church.id).toBe(church.cityState);
      expect(stored.updatedAt.toISOString(), church.id).toBe(church.updatedAt.toISOString());
    }
  });

  it("still lets the city be changed, which is the half that is not clearing", async () => {
    const church = await anEditableChurch();

    const response = await patch(church.id, { cityState: "Umuahia, Abia State" });

    expect(response.status).toBe(200);
    expect((await storedChurch(church.id)).cityState).toBe("Umuahia, Abia State");
  });

  it("refuses to clear the city even alongside a change it would otherwise accept, and writes neither", async () => {
    /*
      The mixed body is the one a dialog actually sends: the operator renamed
      the church and emptied the city in the same save. One invalid field has
      to refuse the whole PATCH — a partial write here would rename the church
      and leave the operator believing the city went too.
    */
    const church = await anEditableChurch();

    const response = await patch(church.id, { name: "Pillar of Faith Cathedral", cityState: "" });

    expect(response.status).toBe(400);

    const stored = await storedChurch(church.id);
    expect(stored.name).toBe(church.name);
    expect(stored.cityState).toBe(church.cityState);
  });

  // -------------------------------------------------------------------------
  // What it refuses
  // -------------------------------------------------------------------------

  it("refuses a body that names none of the three, and writes nothing", async () => {
    const church = await anEditableChurch();

    // A PATCH that asks for nothing is a mistake on the caller's side, and a
    // 200 for it would report a save that saved nothing.
    const empty = await patch(church.id, {});
    const unknownKeysOnly = await patch(church.id, { status: "CLOSED", timezone: "UTC" });

    expect(empty.status).toBe(400);
    expect(unknownKeysOnly.status).toBe(400);

    // A field-level message, so the dialog has an input to render it against.
    expect(Object.keys(empty.body.error.details.fields)).toEqual(["name"]);

    const stored = await storedChurch(church.id);
    expect(stored.name).toBe(church.name);
    expect(stored.status).toBe(church.status);
    expect(stored.timezone).toBe(church.timezone);
    expect(stored.updatedAt.toISOString()).toBe(church.updatedAt.toISOString());
  });

  it("refuses a blank name, and writes nothing", async () => {
    const church = await anEditableChurch();

    const response = await patch(church.id, { name: "   " });

    expect(response.status).toBe(400);
    expect(response.body.error.details.fields.name).toBeDefined();
    expect((await storedChurch(church.id)).name).toBe(church.name);
  });

  it("refuses a name longer than the column allows, and writes nothing", async () => {
    const church = await anEditableChurch();

    const response = await patch(church.id, { name: "A".repeat(121) });

    expect(response.status).toBe(400);
    expect((await storedChurch(church.id)).name).toBe(church.name);
  });

  // -------------------------------------------------------------------------
  // What it sends back
  // -------------------------------------------------------------------------

  it("sends exactly the field set the read sends, and no extra key", async () => {
    const church = await anEditableChurch();

    const edited = await patch(church.id, { name: "Pillar of Faith Tabernacle" });
    const read = await request(app)
      .get(`/api/owner/churches/${church.id}`)
      .set(bearer(operatorToken));

    /*
      An exact key comparison, because a leak is an EXTRA key. The write has
      its own `include` written out separately from the one `readChurches`
      uses, which is exactly the arrangement in which one of the two quietly
      widens — and DEC-15 is what it would widen past.
    */
    expect(Object.keys(edited.body.data).sort()).toEqual(Object.keys(read.body.data).sort());
    expect(Object.keys(edited.body.data.secretary).sort()).toEqual(
      Object.keys(read.body.data.secretary).sort(),
    );

    // And the same values, not merely the same shape: the two must not be able
    // to disagree about the church they both just described.
    expect(edited.body.data).toEqual(read.body.data);
  });

  it("names no account, and carries no financial figure (DEC-15)", async () => {
    const response = await patch(LIVE_CHURCH_ID, { name: "Living Word Cathedral" });

    expect(response.status).toBe(200);
    expect(response.body.data.userCount).toBe(2);
    expect(response.body.data.activeUserCount).toBe(1);

    const body = JSON.stringify(response.body);
    for (const leak of ["Chidinma", "Okafor", "Uzoma", "congregation.example", "kobo", "offering"]) {
      expect(body, leak).not.toContain(leak);
    }
  });

  it("moves updatedAt, so a save is visible as having happened", async () => {
    const church = await anEditableChurch();

    await new Promise((resolve) => setTimeout(resolve, 10));
    await patch(church.id, { name: "Pillar of Faith Chapel" });

    const stored = await storedChurch(church.id);
    expect(stored.updatedAt.getTime()).toBeGreaterThan(church.updatedAt.getTime());
    // createdAt is not a thing a save may rewrite.
    expect(stored.createdAt.toISOString()).toBe(church.createdAt.toISOString());
  });

  // -------------------------------------------------------------------------
  // What the platform recorded about the edit (F-33)
  // -------------------------------------------------------------------------

  /*
    F-33: a church's name changed and nothing held the old one or named who
    changed it. The write half of that is now a `PlatformAuditEvent` row, and
    every case below reads it back from the DATABASE. The response carries no
    trace of the record — there is no read endpoint and no UI, deliberately —
    so a case that inferred the row from the 200 would be asserting nothing at
    all.
  */

  /// Rows about one church, newest last. Scoped by church rather than by
  /// operator, because "a PATCH of THIS church wrote exactly one row" is the
  /// claim, and a neighbouring case's row must not be able to satisfy it.
  const auditRowsFor = (churchId: string) =>
    prisma.platformAuditEvent.findMany({
      where: { churchId },
      orderBy: { createdAt: "asc" },
    });

  it("records the rename once, naming the operator, the church and both values", async () => {
    const church = await anEditableChurch();

    const response = await patch(church.id, { name: "Pillar of Faith Assembly, Umuahia" });
    expect(response.status).toBe(200);

    const rows = await auditRowsFor(church.id);

    // One row, not two and not none. A save is one event however many columns
    // it moved.
    expect(rows).toHaveLength(1);
    expect(rows[0].operatorId).toBe(operatorId);
    expect(rows[0].entityType).toBe("Church");
    expect(rows[0].entityId).toBe(church.id);
    expect(rows[0].churchId).toBe(church.id);

    // The old name, which is the whole of F-33: before this there was nowhere
    // it survived.
    expect(rows[0].beforeValues).toEqual({ name: church.name });
    expect(rows[0].afterValues).toEqual({ name: "Pillar of Faith Assembly, Umuahia" });

    // And the record is of the change that actually landed, not of what was
    // asked for.
    expect((await storedChurch(church.id)).name).toBe("Pillar of Faith Assembly, Umuahia");
  });

  it("records only the fields that moved, so a rename does not claim the city changed", async () => {
    const church = await anEditableChurch();

    /// The city is sent, and sent UNCHANGED — the body a dialog holding every
    /// field submits. Only the name actually moved.
    const response = await patch(church.id, {
      name: "Pillar of Faith Assembly, Aba",
      cityState: church.cityState!,
    });
    expect(response.status).toBe(200);

    const rows = await auditRowsFor(church.id);
    expect(rows).toHaveLength(1);

    // Exact key sets. A record that listed every editable column would make
    // the one that changed unfindable, which is the readability F-33 asked for.
    expect(Object.keys(rows[0].beforeValues as object)).toEqual(["name"]);
    expect(Object.keys(rows[0].afterValues as object)).toEqual(["name"]);
    expect(rows[0].beforeValues).not.toHaveProperty("cityState");
    expect(rows[0].afterValues).not.toHaveProperty("cityState");
  });

  it("records nothing when every field sent is the value already stored, and still answers 200", async () => {
    /*
      Deliberate, and pinned so nobody "fixes" it into writing an empty row:
      the dialog submits every field it holds on every save, so a church saved
      with no edit would otherwise file a record of nothing — and the next real
      rename would be buried under them. The save itself is not an error, so it
      answers 200; there is simply nothing to attribute.
    */
    const church = await anEditableChurch();

    const response = await patch(church.id, {
      name: church.name,
      shortName: church.shortName,
      cityState: church.cityState!,
    });

    expect(response.status).toBe(200);
    expect(await auditRowsFor(church.id)).toHaveLength(0);

    // And the row itself was not touched either, so "nothing changed" is the
    // truth about the church as well as about the trail.
    expect((await storedChurch(church.id)).updatedAt.toISOString()).toBe(
      church.updatedAt.toISOString(),
    );
  });

  it("lets nothing beyond the three editable fields into what it recorded", async () => {
    /*
      The same fence as "changes nothing but the columns the dialog holds", one
      table along. Zod STRIPS an unknown key rather than refusing it, so these
      four reach neither the row nor the record — and the record is the copy
      that is easy to widen by accident, because it is built from the input
      rather than from a hand-written `data`.
    */
    const church = await anEditableChurch();

    const response = await patch(church.id, {
      name: "Pillar of Faith Fellowship",
      status: "CLOSED",
      slug: "pillar-of-faith-hijacked",
      secretaryWhatsappNumber: "+234 999 999 9999",
      enabledModules: [],
    });

    expect(response.status).toBe(200);

    const rows = await auditRowsFor(church.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].beforeValues).toEqual({ name: church.name });
    expect(rows[0].afterValues).toEqual({ name: "Pillar of Faith Fellowship" });

    // Nowhere in the row, not merely absent from the two Json columns: the
    // summary is free text and is the other place a stripped key could surface.
    const whole = JSON.stringify(rows[0]);
    for (const leak of ["CLOSED", "hijacked", "999 999", "enabledModules", "secretary"]) {
      expect(whole, leak).not.toContain(leak);
    }
  });

  it("names the operator from the token, never from the body", async () => {
    /*
      "Never from the body, query, or a client header" — CONVENTIONS section 2.
      An audit trail an operator can sign with somebody else's name is worse
      than none, because it reads as evidence.
    */
    const otherOperator = await prisma.platformOperator.create({
      data: {
        email: `${PREFIX}-other-operator@platform.example`,
        passwordHash: "not-a-usable-hash",
      },
    });

    const church = await anEditableChurch();

    const response = await patch(church.id, {
      name: "Pillar of Faith Mission",
      operatorId: otherOperator.id,
      actorId: otherOperator.id,
      operator: { sub: otherOperator.id },
    });

    expect(response.status).toBe(200);

    const rows = await auditRowsFor(church.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].operatorId).toBe(operatorId);
    expect(rows[0].operatorId).not.toBe(otherOperator.id);
  });

  it("names the sign-in the edit came from, and it is the one the sign-in minted", async () => {
    /*
      F-33's own reproduction is a stolen token, and "Grace renamed the church"
      is not tellable from Grace's own work unless the row names the sign-in —
      the one that was afterwards revoked. So the session is part of the record,
      and it has to be THAT session: a column that merely holds something
      non-empty would pass with any value in it, and this is the one field whose
      whole purpose is to match a particular row in `PlatformOperatorSession`.

      Signed in for real through the endpoint rather than hand-signed, so the id
      asserted is the one the sign-in actually created. The session row is found
      by the refresh token it returned, because the response deliberately names
      no session id.
    */
    const signingInOperator = await prisma.platformOperator.create({
      data: {
        email: `${PREFIX}-signing-in-operator@platform.example`,
        passwordHash: await hashPassword(OPERATOR_PASSWORD),
      },
    });

    const signIn = await request(app)
      .post("/api/owner/auth/login")
      .send({ email: signingInOperator.email, password: OPERATOR_PASSWORD });
    expect(signIn.status).toBe(200);

    const mintedSession = await prisma.platformOperatorSession.findUniqueOrThrow({
      where: { refreshToken: signIn.body.data.refreshToken },
    });

    const church = await anEditableChurch();

    const response = await request(app)
      .patch(`/api/owner/churches/${church.id}`)
      .set(bearer(signIn.body.data.accessToken))
      .send({
        name: "Pillar of Faith Sanctuary",
        /// A session the caller would rather the record named.
        sessionId: SESSION_ID_THAT_NAMES_NOTHING,
      });

    expect(response.status).toBe(200);

    const rows = await auditRowsFor(church.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].sessionId).toBe(mintedSession.id);
    expect(rows[0].operatorId).toBe(signingInOperator.id);
    // Not merely "something is in the column": the body's own suggestion is
    // what a client-supplied value would look like, and it is not there.
    expect(rows[0].sessionId).not.toBe(SESSION_ID_THAT_NAMES_NOTHING);
  });

  it("loses neither of two edits that land at the same moment", async () => {
    /*
      Two operators saving the same church at once — or one lifted token firing
      twice. The outcome that must not happen is the quiet one: the second
      write landing on a row it never read, so its `before` names a value that
      was never immediately before it, or no record is written at all and the
      rename is untraceable. Either way one of the two edits disappears from
      the trail while its value is in the column.

      So: one of them wins, the other is TOLD, and the trail accounts for
      exactly what the column holds.
    */
    const church = await anEditableChurch();

    const asked = ["Pillar of Faith, First Save", "Pillar of Faith, Second Save"];

    const [first, second] = await Promise.all([
      patch(church.id, { name: asked[0] }),
      patch(church.id, { name: asked[1] }),
    ]);

    const stored = await storedChurch(church.id);
    const rows = await auditRowsFor(church.id);

    /*
      Two interleavings are legitimate and which one happens is the database's
      business, so the assertion is on the property both must have rather than
      on one of them. Either the second request read before the first committed
      and was REFUSED — one save, one record — or it read after and renamed
      from the value it actually saw, which is two saves and two records that
      chain. What neither may be is a write with no record, or a record whose
      `before` was never what the column held.
    */
    const accepted = [first, second].filter((response) => response.status === 200);
    const refused = [first, second].filter((response) => response.status !== 200);

    expect(accepted.length + refused.length).toBe(2);
    expect(accepted.length).toBeGreaterThanOrEqual(1);
    expect(rows).toHaveLength(accepted.length);

    /// Each record's `before` is the previous committed value, starting from
    /// the one the church was created with. A stale read would break this
    /// chain, and a missing record would leave `stored.name` off the end of it.
    let previousName: string | null = church.name;
    for (const row of rows) {
      expect(row.beforeValues).toEqual({ name: previousName });
      previousName = (row.afterValues as { name: string }).name;
      expect(asked).toContain(previousName);
    }
    expect(stored.name).toBe(previousName);

    // And a refusal, if there was one, says so in words an operator can act on
    // and names no machinery.
    for (const response of refused) {
      expect(response.status).toBe(409);
      expect(response.body.error.message).toMatch(/changed while you were working/i);
      for (const word of ["transaction", "JWT", "API", "tenant", "RBAC", "Prisma"]) {
        expect(JSON.stringify(response.body), word).not.toContain(word);
      }
    }
  });

  it("records nothing for a PATCH it refused", async () => {
    /*
      Two refusals, each of a different kind, because they refuse at different
      places: an empty city never reaches the controller, and an unknown id
      reaches it and stops before the transaction. Either writing a row would
      put a change in the trail that never happened to the church.
    */
    const church = await anEditableChurch();
    const totalBefore = await prisma.platformAuditEvent.count();

    const emptyCity = await patch(church.id, { name: "Renamed", cityState: "" });
    expect(emptyCity.status).toBe(400);

    const unknownId = await patch("no-such-church-q7x2k9", { name: "Renamed" });
    expect(unknownId.status).toBe(404);

    expect(await auditRowsFor(church.id)).toHaveLength(0);
    expect(
      await prisma.platformAuditEvent.count({ where: { churchId: "no-such-church-q7x2k9" } }),
    ).toBe(0);
    // And the table as a whole has not moved, so neither refusal wrote a row
    // against some other church either.
    expect(await prisma.platformAuditEvent.count()).toBe(totalBefore);

    // The church is as it was, which is the other half of "nothing written".
    const stored = await storedChurch(church.id);
    expect(stored.name).toBe(church.name);
    expect(stored.cityState).toBe(church.cityState);
  });

  it("refuses the save, deterministically, when its write claims no row", async () => {
    /*
      The guarded write itself, with no timing in it at all.

      `updateMany`'s `where` carries the three values the diff was computed
      from, so a row that moved underneath the request matches nothing and
      `count` is 0. The risk a reviewer named is that somebody later
      "simplifies" it back to `update({ where: { id } })` — the untraceable
      rename returns and every case in this file still passes, because the race
      above needs the scheduler's cooperation to show up.

      So the zero is forced in the TEST DATABASE, not raced for: a BEFORE UPDATE
      trigger on this one row that returns NULL. Postgres then skips the update
      and reports zero rows affected, which is exactly the state a lost claim
      produces, on every run. No application code is touched, the trigger names
      one id, and it is dropped in the `finally`.
    */
    const church = await anEditableChurch();

    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION test_claim_no_church_row() RETURNS trigger AS $BODY$
       BEGIN RETURN NULL; END;
       $BODY$ LANGUAGE plpgsql;`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER test_claim_no_church_row
       BEFORE UPDATE ON "Church"
       FOR EACH ROW WHEN (OLD.id = '${church.id}')
       EXECUTE FUNCTION test_claim_no_church_row();`,
    );

    try {
      const response = await patch(church.id, { name: "A Save That Claimed Nothing" });

      expect(response.status).toBe(409);
      expect(response.body.error.message).toMatch(/changed while you were working/i);
      // A sentence about a church, not about the machinery underneath it.
      for (const word of ["transaction", "row", "updateMany", "Prisma", "409"]) {
        expect(JSON.stringify(response.body), word).not.toContain(word);
      }

      // Nothing written on either side: not the column, and not a record of a
      // rename that never landed.
      const stored = await storedChurch(church.id);
      expect(stored.name).toBe(church.name);
      expect(await auditRowsFor(church.id)).toHaveLength(0);
    } finally {
      await prisma.$executeRawUnsafe(
        `DROP TRIGGER IF EXISTS test_claim_no_church_row ON "Church";`,
      );
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS test_claim_no_church_row();`);
    }

    /// And with the obstruction gone the same save goes through, so the case
    /// proved a refusal rather than a broken endpoint.
    expect((await patch(church.id, { name: "A Save That Claimed Nothing" })).status).toBe(200);
    expect(await auditRowsFor(church.id)).toHaveLength(1);
  });

  it("refuses a save whose row moved underneath it, and records nothing for it", async () => {
    /*
      The same collision as the case above, but forced rather than raced, so
      the guarded write is exercised on every run instead of whenever the
      scheduler obliges.

      The lock is taken in the TEST database and nothing in the application is
      touched: a transaction here holds the church row, the PATCH reads it
      (reads are not blocked, so it sees the pre-change values and diffs
      against them), then blocks on the write; this transaction renames the
      church and commits; the PATCH's write now matches no row, because the
      values it diffed from are gone.

      Without the guard this is where the second save would land on top of a
      change it never saw, with a `before` naming a value that was never
      immediately before it — a trail that reverts to something nobody saved.
    */
    const church = await anEditableChurch();
    const nameFromUnderneath = "Renamed Underneath The Save";

    let inFlight!: Promise<request.Response>;

    await prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT id FROM "Church" WHERE id = $1 FOR UPDATE`, church.id);

      /*
        Sent, but deliberately not awaited: it has to be waiting on the lock
        while this transaction changes the row. `.then()` is what SENDS it — a
        supertest `Test` is lazy, and merely holding one in a variable fires no
        request at all, which makes this whole case pass against nothing.
      */
      inFlight = patch(church.id, { name: "The Save That Must Be Refused" }).then(
        (response) => response,
      );
      /*
        Long enough for the request to get past authentication and its own read
        and reach the write — every one of those is a round trip to a hosted
        database, and at 300ms this transaction committed before the request had
        read anything, so it saw the new row and succeeded. Still well inside
        the request's own five-second transaction budget, so the wait is a wait
        and not a timeout.
      */
      await new Promise((resolve) => setTimeout(resolve, 2_000));

      await tx.$executeRawUnsafe(
        `UPDATE "Church" SET name = $1 WHERE id = $2`,
        nameFromUnderneath,
        church.id,
      );
    });

    const response = await inFlight;

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/changed while you were working/i);

    // The refused save wrote neither the column nor a record — so the only
    // name in the column is the one that was committed underneath it, and the
    // trail does not claim a rename that never happened.
    const stored = await storedChurch(church.id);
    expect(stored.name).toBe(nameFromUnderneath);
    expect(await auditRowsFor(church.id)).toHaveLength(0);
  });

  it("writes neither the rename nor the record when the record cannot be written", async () => {
    /*
      The transaction, proved rather than read.

      The two writes are one `prisma.$transaction`, and the failure worth
      ruling out is the rename landing with no record of who made it — F-33
      again, arrived at from the other side. Nothing in the application can be
      made to fail here on request, so the failure is forced in the TEST
      DATABASE: a trigger that refuses every insert into `PlatformAuditEvent`.
      No application code is touched, and the trigger is dropped again in the
      `finally` whatever happens, so a failure here cannot take the rest of the
      suite with it.
    */
    const church = await anEditableChurch();

    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION test_refuse_platform_audit() RETURNS trigger AS $BODY$
       BEGIN RAISE EXCEPTION 'test: the audit write was refused'; END;
       $BODY$ LANGUAGE plpgsql;`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER test_refuse_platform_audit
       BEFORE INSERT ON "PlatformAuditEvent"
       FOR EACH ROW EXECUTE FUNCTION test_refuse_platform_audit();`,
    );

    try {
      const response = await patch(church.id, { name: "Rename That Must Not Survive" });

      // A safe message, not the database's own words.
      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain("the audit write was refused");
      expect(JSON.stringify(response.body)).not.toContain("PlatformAuditEvent");

      // The church did not move. Without the transaction this is where the
      // rename would be sitting, attributable to nobody.
      const stored = await storedChurch(church.id);
      expect(stored.name).toBe(church.name);
      expect(stored.updatedAt.toISOString()).toBe(church.updatedAt.toISOString());
    } finally {
      await prisma.$executeRawUnsafe(
        `DROP TRIGGER IF EXISTS test_refuse_platform_audit ON "PlatformAuditEvent";`,
      );
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS test_refuse_platform_audit();`);
    }

    // And once the obstruction is gone the same edit goes through, so the case
    // above proved a rollback rather than a broken endpoint.
    expect((await patch(church.id, { name: "Rename That Must Not Survive" })).status).toBe(200);
    expect(await auditRowsFor(church.id)).toHaveLength(1);
  });
});
