import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/lib/auth";
import { signOwnerAccessToken } from "../src/lib/ownerAuth";
import {
  ChurchStatus,
  OnboardingStepState,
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

const LIVE_CHURCH_ID = `${PREFIX}-live`;
const CLOSED_CHURCH_ID = `${PREFIX}-closed`;

let operatorToken: string;
let databaseError: unknown = null;

/// A well-formed church, as O2 submits one. Cases that test a single rule
/// spread this and override the one field.
const VALID_FORM = {
  name: "Chapel of Grace Assembly",
  shortName: "Chapel of Grace",
  cityState: "Enugu, Enugu State",
  sundayServices: "7:30 AM and 10:00 AM",
  whatsappNumber: "+234 802 000 1122",
  whatsappDisplayName: "Chapel of Grace Assembly",
  metaAdminName: "Ngozi Anyanwu",
  metaAdminEmail: `${PREFIX}-meta-admin@example.com`,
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
  Every row this suite could have written, in dependency order. Churches
  created by POST get cuid ids rather than prefixed ones, so they are found by
  the one field the suite controls — the Meta admin email — rather than by id.
*/
async function emptyFixtures() {
  const churchIds = (
    await prisma.church.findMany({
      where: {
        OR: [
          { id: { startsWith: PREFIX } },
          { metaAdminEmail: VALID_FORM.metaAdminEmail },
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
    await prisma.church.deleteMany({ where: { id: { in: churchIds } } });
  }

  await prisma.platformOperator.deleteMany({ where: { email: OPERATOR_EMAIL } });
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
      whatsappNumber: "+234 805 111 2222",
      whatsappDisplayName: "Living Word Cathedral",
      metaAdminName: "Tunde Bakare",
      metaAdminEmail: `${PREFIX}-live-admin@example.com`,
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
  operatorToken = signOwnerAccessToken(operator.id);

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
    "metaAdminContact",
    "name",
    "secretary",
    "shortName",
    "slug",
    "startedAt",
    "status",
    "steps",
    "sundayServices",
    "userCount",
    "whatsapp",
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
  const storedChurch = (id: string) =>
    prisma.church.findUnique({ where: { id }, include: { onboardingSteps: true } });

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
    expect(stored!.whatsappNumber).toBe(VALID_FORM.whatsappNumber);
    expect(stored!.metaAdminEmail).toBe(VALID_FORM.metaAdminEmail);
    expect(stored!.secretaryName).toBe(VALID_FORM.secretaryName);
    expect(stored!.aiHelpEnabled).toBe(true);
  });

  it("starts it in ONBOARDING, not ACTIVE", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Mount Zion Tabernacle" });

    const stored = await storedChurch(response.body.data.id);

    /*
      The column, not the word. `scopeToChurch` admits a session only to a
      church whose status is exactly ACTIVE, so this one value is what stops
      anybody signing in to a church whose WhatsApp is not connected yet — "a
      church goes live only on its own WhatsApp".
    */
    expect(stored!.status).toBe(ChurchStatus.ONBOARDING);
    expect(response.body.data.status).toBe("onboarding");
    expect(stored!.liveSince).toBeNull();
    expect(stored!.onboardingStartedAt).not.toBeNull();
  });

  it("writes the five onboarding steps with the first one under way", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Rock of Ages Fellowship" });

    const stored = await storedChurch(response.body.data.id);
    expect(stored!.onboardingSteps).toHaveLength(5);

    /*
      Both of these are true of a church created a second ago, which is why
      they may be written at all: the first step is the one being worked on and
      nothing else is reachable. Nothing here guesses at progress — no step is
      DONE, and no step is BLOCKED.
    */
    const states = stored!.onboardingSteps.map((step) => step.state);
    expect(states.filter((state) => state === OnboardingStepState.NOW)).toHaveLength(1);
    expect(states.filter((state) => state === OnboardingStepState.TODO)).toHaveLength(4);
    expect(states).not.toContain(OnboardingStepState.DONE);
    expect(states).not.toContain(OnboardingStepState.BLOCKED);

    expect(response.body.data.steps.map((step: { id: string }) => step.id)).toEqual([
      "number-connected",
      "messages-approved",
      "payment-card",
      "test-message",
      "secretary-login",
    ]);
    expect(response.body.data.steps[0].state).toBe("now");
    expect(response.body.data.steps[1].state).toBe("todo");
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
    expect(Object.keys(response.body.error.details.fields).sort()).toEqual([
      "cityState",
      "metaAdminEmail",
      "metaAdminName",
      "name",
      "secretaryName",
      "secretaryWhatsappNumber",
      "whatsappDisplayName",
      "whatsappNumber",
    ]);
  });

  it("refuses an email that is not one", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, metaAdminEmail: "not-an-address" });

    expect(response.status).toBe(400);
    expect(response.body.error.details.fields.metaAdminEmail).toBeDefined();
  });

  it("refuses a WhatsApp number that is not a number", async () => {
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, whatsappNumber: "ask the pastor" });

    expect(response.status).toBe(400);
    expect(response.body.error.details.fields.whatsappNumber).toBeDefined();
  });

  it("keeps a number in the format it was typed in", async () => {
    /*
      "Phone fields accept any format" — the owner journey spec. The owner
      reads this back against what Meta shows them, so a field that quietly
      normalised it would break the one comparison it exists for.
    */
    const typed = "+234 (0) 802-000-9999";
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Faith Clinic Mission", whatsappNumber: typed });

    expect(response.body.data.whatsapp.number).toBe(typed);
    expect((await storedChurch(response.body.data.id))!.whatsappNumber).toBe(typed);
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

  it("accepts the empty optional phone the form actually submits", async () => {
    /*
      A regression, and it reached a browser. An untouched optional input
      submits "", not nothing, and the phone field rejected "" on its minimum
      length — so a form with the Meta admin's own phone left blank, which is
      how O2 marks it, came back 400 against a field nobody was asked to fill.

      The case above this one covers the optional TEXT fields and passed
      throughout. The phone took a different path and nothing tested it, which
      is the whole reason to send the exact shape the form sends.
    */
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Light of Nations Chapel", metaAdminPhone: "" });

    expect(response.status).toBe(201);
    expect(response.body.data.metaAdminContact.phone).toBeNull();
    expect((await storedChurch(response.body.data.id))!.metaAdminPhone).toBeNull();
  });

  it("still refuses an optional phone that was filled in badly", async () => {
    // "Nobody answered" and "answered badly" stay different answers. Treating
    // "" as absent must not turn the field into one that accepts anything.
    const response = await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, name: "Shepherd's Gate", metaAdminPhone: "call the office" });

    expect(response.status).toBe(400);
    expect(response.body.error.details.fields.metaAdminPhone).toBeDefined();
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

    await request(app)
      .post("/api/owner/churches")
      .set(bearer(operatorToken))
      .send({ ...VALID_FORM, metaAdminEmail: "not-an-address" });

    expect(await prisma.church.count()).toBe(before);
  });
});
