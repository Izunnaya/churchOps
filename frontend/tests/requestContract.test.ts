/*
  Do the request types in src/types.ts still describe what the server's
  validators accept?

  --- this file used to read source text, and no longer has to ---------------

  Until 18 December the zod schemas lived inline inside
  `validate({ body: z.object({ ... }) })` calls in the routers. They were not
  exported, `validate` closed over them, and so there was no runtime handle and
  no inferred type to compare against. All this file could do was pin the
  validator *spellings* against the source — which proved the spelling had not
  drifted, not that zod behaved as the spelling read. Its own closing note said:
  "If the routers ever export their schemas, delete this file and assert the
  inferred types instead."

  DEC-23 exported them. Every schema is now a named export on a controller, so
  these cases parse real inputs through the real schema and assert what comes
  back. That is the stronger half of what the old file wanted: a refusal here is
  the server actually refusing, not a regex failing to find a substring.

  It also fixes a way the old form broke. Once the schemas and the handlers
  shared one file, searching the source for `receivedAs:` found
  `receivedAs: revision.receivedAs` in a Prisma write hundreds of lines before
  the validator, and `quantity:` found a mapping rather than the bound. Text
  search cannot tell a schema from the code around it. Parsing can.

  Two things below are still source assertions, because they are claims about
  absence and about wiring, which no input can demonstrate: that nothing in the
  income-category controller ever updates a rate row, and that the append-only
  rates endpoint is mounted.
*/

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MAX_AMOUNT_KOBO, NAIRA_AMOUNT, SIGNED_NAIRA_AMOUNT } from "@/lib/money";
import {
  listQuery,
  reviseSchema,
  updateCategorySchema,
} from "../../server/src/controllers/OfferingController";
import {
  addBucketRateSchema,
  createIncomeCategorySchema,
  updateIncomeCategorySchema,
} from "../../server/src/controllers/IncomeCategoryController";
import { updateChurchSchema } from "../../server/src/controllers/OwnerChurchController";
import { logoutSchema } from "../../server/src/controllers/AuthController";
import { platformLogoutSchema } from "../../server/src/controllers/PlatformAuthController";
import { DENOMINATIONS } from "../../server/src/domain/offering";

const incomeCategoryControllerSource = readFileSync(
  new URL("../../server/src/controllers/IncomeCategoryController.ts", import.meta.url),
  "utf8",
);

const incomeCategoryRouteSource = readFileSync(
  new URL("../../server/src/routes/IncomeCategoryRoute.ts", import.meta.url),
  "utf8",
);

/// A revision that passes, so each case below can change one field and
/// attribute the refusal to that field. Invented figures.
const validRevision = {
  reason: "Late envelope found in the vestry",
  incomeCategoryId: "cat_tithe",
  receivedAs: "CASH" as const,
  deltaAmount: "5000.00",
  idempotencyKey: "3f1c9e52-7a4b-4c18-9d6e-2b0a5f8c1d37",
};

/// A category update that passes, for the same reason.
const validCategoryUpdate = {
  transferAmount: "12000.00",
  denominations: [{ denomination: 1000, quantity: 12 }],
};

function revisionWith(changes: Record<string, unknown>) {
  return reviseSchema.safeParse({ ...validRevision, ...changes });
}

function revisionWithout(field: keyof typeof validRevision) {
  const body: Record<string, unknown> = { ...validRevision };
  delete body[field];
  return reviseSchema.safeParse(body);
}

describe("RecordRevisionRequest names its category, and is not optional about it", () => {
  /*
    This used to assert that `categoryName` was `.optional()` and never
    nullable. Slice T-0 replaced the free-text name with a reference and made it
    REQUIRED, because a delta belonging to no category cannot be rated, and an
    unrated delta is REVIEW-FINDINGS F-02c and F-02d — ₦5,000 that moved an
    offering's total and attracted no set-aside at all.

    So the contract is now the opposite one: neither optional nor nullable.
  */
  it("takes an incomeCategoryId that is required, not optional or nullable", () => {
    expect(revisionWith({}).success).toBe(true);

    expect(revisionWithout("incomeCategoryId").success).toBe(false);
    expect(revisionWith({ incomeCategoryId: null }).success).toBe(false);
    expect(revisionWith({ incomeCategoryId: undefined }).success).toBe(false);
    expect(revisionWith({ incomeCategoryId: "" }).success).toBe(false);
    expect(revisionWith({ incomeCategoryId: "   " }).success).toBe(false);
  });

  it("no longer accepts a category name on a correction at all", () => {
    const parsed = reviseSchema.parse({ ...validRevision, categoryName: "Tithe" });

    expect(parsed).not.toHaveProperty("categoryName");
  });

  it("takes receivedAs as exactly CASH or TRANSFER, with no default", () => {
    expect(revisionWith({ receivedAs: "CASH" }).success).toBe(true);
    expect(revisionWith({ receivedAs: "TRANSFER" }).success).toBe(true);

    expect(revisionWith({ receivedAs: "cash" }).success).toBe(false);
    expect(revisionWith({ receivedAs: "CHEQUE" }).success).toBe(false);

    /// No default: leaving it out is a refusal, not a silent CASH.
    expect(revisionWithout("receivedAs").success).toBe(false);
  });
});

describe("a bucket rate is appended, never edited", () => {
  /*
    This used to assert `bucketRatePercent: ratePercent.nullish()` appeared
    twice — once on create, once on update — because the rate was a column the
    PATCH overwrote. That overwrite is REVIEW-FINDINGS F-02b: a rate set on
    Tuesday rewrote what Sunday's uncounted draft would be set aside at, and no
    row in the database could show it had ever been different.

    Build Spec section 3 settles it: "Rates are never edited in place. A change
    creates a new row with a new `effective_from` date." So create may still
    take a first rate, and update may not take one at all.
  */
  it("still accepts a first rate on create", () => {
    expect(
      createIncomeCategorySchema.safeParse({ name: "Tithe", bucketRatePercent: "10.00" }).success,
    ).toBe(true);

    /// Optional, so a category may start with no rate at all.
    expect(createIncomeCategorySchema.safeParse({ name: "Worship Offering" }).success).toBe(true);
  });

  it("will not take a rate on update, however it is spelled", () => {
    const parsed = updateIncomeCategorySchema.parse({
      name: "Tithe",
      bucketRatePercent: "99.00",
      ratePercent: "99.00",
    });

    expect(parsed).not.toHaveProperty("bucketRatePercent");
    expect(parsed).not.toHaveProperty("ratePercent");
  });

  it("has a rates endpoint that appends", () => {
    expect(incomeCategoryRouteSource).toContain('"/:id/rates"');
    expect(incomeCategoryControllerSource).toContain("prisma.bucketRate");
    expect(incomeCategoryControllerSource).toContain("effectiveFrom");

    /// The date is optional and coerced, because a church recording in March a
    /// rate it agreed in January has to be able to say so.
    expect(addBucketRateSchema.safeParse({ ratePercent: "10.00" }).success).toBe(true);
    expect(
      addBucketRateSchema.safeParse({ ratePercent: "10.00", effectiveFrom: "2026-01-01" }).success,
    ).toBe(true);
  });

  it("never updates a rate row, anywhere in this controller", () => {
    expect(incomeCategoryControllerSource).not.toContain("bucketRate.update");
    expect(incomeCategoryControllerSource).not.toContain("bucketRate.upsert");
  });
});

describe("the money and percentage formats the client types promise", () => {
  /*
    These put the client's own constants and the server's schema against the
    same inputs rather than spelling a literal out a third time. A hardcoded
    copy here is what let the two sides drift apart once already (finding F-29):
    the server gained an eight-digit bound and a kobo ceiling, the client kept
    its own looser shape, and the form went on enabling Save for a figure the
    server would refuse. A test that holds its own copy of the rule cannot catch
    that — it just agrees with whichever side it was copied from.
  */
  const unsignedAccepts = ["0", "1", "3500", "3500.00", "3500.5", "12345678.99"];
  const unsignedRejects = ["", "-1", "3500.", "3500.000", "3,500", "abc", "123456789"];

  it("the unsigned amount shape the client enforces is the server's", () => {
    for (const value of [...unsignedAccepts, ...unsignedRejects]) {
      expect(
        updateCategorySchema.safeParse({ transferAmount: value }).success,
        `transferAmount ${JSON.stringify(value)}`,
      ).toBe(NAIRA_AMOUNT.test(value));
    }
  });

  it("a revision delta is signed, because a correction can take money off", () => {
    const signedCases = [...unsignedAccepts, "-1", "-3500.00", "-12345678.99"];

    for (const value of [...signedCases, "", "3500.", "--1", "abc"]) {
      expect(
        revisionWith({ deltaAmount: value }).success,
        `deltaAmount ${JSON.stringify(value)}`,
      ).toBe(SIGNED_NAIRA_AMOUNT.test(value));
    }

    /// The point of the sign: a correction that takes money off is accepted.
    expect(revisionWith({ deltaAmount: "-5000.00" }).success).toBe(true);
  });

  it("the ceiling the client refuses above is the column's, and the server's", () => {
    // 2_147_483_647 kobo is INT4's maximum, which is the real limit on one
    // amount. Neither side chose it, so neither side may quietly change it.
    expect(MAX_AMOUNT_KOBO).toBe(2_147_483_647);

    /// ₦21,474,836.47 is the ceiling exactly; one kobo more is refused even
    /// though the shape above accepts eight digits.
    expect(revisionWith({ deltaAmount: "21474836.47" }).success).toBe(true);
    expect(revisionWith({ deltaAmount: "21474836.48" }).success).toBe(false);
    expect(revisionWith({ deltaAmount: "-21474836.48" }).success).toBe(false);
  });

  it("a rate is a percentage as written, not kobo, and never above 100", () => {
    for (const value of ["0", "10", "10.5", "12.75", "100", "100.00"]) {
      expect(addBucketRateSchema.safeParse({ ratePercent: value }).success, value).toBe(true);
    }

    /// 1000 would be the kobo spelling of ₦10, and it is refused twice over:
    /// by the shape (three digits before the point, two after) and by the
    /// ceiling. `101` and `999.99` pass the shape and are stopped by the
    /// ceiling alone — a church cannot set aside more than it counted.
    for (const value of ["1000", "101", "999.99", "10.123", "-10", ""]) {
      expect(addBucketRateSchema.safeParse({ ratePercent: value }).success, value).toBe(false);
    }
  });
});

describe("the idempotency key the revision endpoint requires", () => {
  it("is required and bounded to a uuid, as RecordRevisionRequest says", () => {
    expect(revisionWithout("idempotencyKey").success).toBe(false);
    expect(revisionWith({ idempotencyKey: undefined }).success).toBe(false);

    /// Bounded, not merely non-empty. An unbounded key passes a `.min(1)` and
    /// then exceeds Postgres's index limit, which the Treasurer would meet as a
    /// failure with no field to correct.
    expect(revisionWith({ idempotencyKey: "not-a-uuid" }).success).toBe(false);
    expect(revisionWith({ idempotencyKey: "x".repeat(400) }).success).toBe(false);
  });

  it("says what to do rather than what the format is", () => {
    const result = revisionWith({ idempotencyKey: "not-a-uuid" });

    expect(result.success).toBe(false);
    if (!result.success) {
      /// CLAUDE.md allows no raw error to reach a user, and zod's own wording
      /// ("Invalid uuid") is developer text.
      expect(result.error.issues[0].message).toBe(
        "This correction could not be saved. Reload the page and try again.",
      );
    }
  });
});

describe("the list query the client types mirror", () => {
  it("bounds take to 1-100 and defaults it to 25, and defaults skip to 0", () => {
    expect(listQuery.parse({})).toMatchObject({ take: 25, skip: 0 });

    /// Coerced, because a query string is text.
    expect(listQuery.parse({ take: "50", skip: "10" })).toMatchObject({ take: 50, skip: 10 });

    expect(listQuery.safeParse({ take: "0" }).success).toBe(false);
    expect(listQuery.safeParse({ take: "101" }).success).toBe(false);
    expect(listQuery.safeParse({ take: "100" }).success).toBe(true);
    expect(listQuery.safeParse({ skip: "-1" }).success).toBe(false);

    /// skip has no ceiling: paging past the end is an empty page, not an error.
    expect(listQuery.safeParse({ skip: "1000000" }).success).toBe(true);
  });
});

describe("the denomination a category update may carry", () => {
  /*
    SHOULD-7: UpdateOfferingCategoryRequest.denominations[].denomination is
    narrowed to the Denomination union on the client. The server refuses
    anything outside DENOMINATIONS, so the client union has to be that list and
    no other. The compile-time half of this lives in apiContract.types.ts as
    DenominationsMatch; this is the runtime half, that the refinement is still
    the thing enforcing it.
  */
  function withDenomination(denomination: number, quantity = 1) {
    return updateCategorySchema.safeParse({
      ...validCategoryUpdate,
      denominations: [{ denomination, quantity }],
    });
  }

  it("is refused unless it is in the server's DENOMINATIONS list", () => {
    for (const denomination of DENOMINATIONS) {
      expect(withDenomination(denomination).success, `N${denomination}`).toBe(true);
    }

    /// Real Nigerian notes and coins that this church does not count, so the
    /// refusal is about the list and not about the number being implausible.
    for (const denomination of [2000, 1, 2, 25, 0, -1000]) {
      expect(withDenomination(denomination).success, `N${denomination}`).toBe(false);
    }
  });

  it("tells the counter which note was rejected, in their words", () => {
    const result = withDenomination(2000);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe("Not a note we count");
    }
  });

  it("bounds a note count to 0-100,000 as the client type documents", () => {
    expect(withDenomination(1000, 0).success).toBe(true);
    expect(withDenomination(1000, 100_000).success).toBe(true);

    expect(withDenomination(1000, -1).success).toBe(false);
    expect(withDenomination(1000, 100_001).success).toBe(false);
    expect(withDenomination(1000, 1.5).success).toBe(false);
  });
});

describe("the church-details edit the owner console sends", () => {
  /*
    `UpdateChurchRequest` in `api/OwnerChurchesApi.tsx` is the client's half of
    `PATCH /api/owner/churches/:id`. The dialog behind it used to write to
    `localStorage` and send nothing, so what has to hold now is not only that a
    request goes out — `editChurchDetailsRequest.test.tsx` pins that — but that
    the body it goes out with is one the server accepts.

    Parsed through the server's own schema, so a refusal here is the server
    refusing.
  */
  const parse = (body: unknown) => updateChurchSchema.safeParse(body);

  it("accepts each of the three fields on its own, as a PATCH of one change", () => {
    expect(parse({ name: "Pillar of Faith Cathedral" }).success).toBe(true);
    expect(parse({ shortName: "Pillar Cathedral" }).success).toBe(true);
    expect(parse({ cityState: "Umuahia, Abia State" }).success).toBe(true);
  });

  it("takes null as the way the short name is cleared, and turns \"\" into it", () => {
    /// The client sends null for a short name the owner emptied. "" is accepted
    /// as the same answer rather than stored as a blank somebody typed.
    /// `shortName` is the ONLY clearable field (Michael, 2026-12-28).
    expect(parse({ shortName: null }).data).toEqual({ shortName: null });
    expect(parse({ shortName: "" }).data).toEqual({ shortName: null });
    expect(parse({ shortName: "   " }).data).toEqual({ shortName: null });
  });

  it("will not let the city be cleared, in any of the three spellings of empty", () => {
    /*
      Create makes `cityState` required, so a PATCH that emptied it would let
      an edit put a church into a state the Add-a-church form cannot produce.
      A city can be changed but not emptied, so the client must never send any
      of these — and if it does, the server refuses rather than normalising to
      null.
    */
    expect(parse({ cityState: null }).success).toBe(false);
    expect(parse({ cityState: "" }).success).toBe(false);
    expect(parse({ cityState: "   " }).success).toBe(false);

    /// Changing it is still fine; this is about clearing only.
    expect(parse({ cityState: "Umuahia, Abia State" }).data).toEqual({
      cityState: "Umuahia, Abia State",
    });
  });

  it("refuses a body naming none of the three, so an empty save cannot report success", () => {
    expect(parse({}).success).toBe(false);

    /// An unknown key is STRIPPED by zod, not rejected — so a body of nothing
    /// but unknown keys is the empty body above, and refused for that reason.
    expect(parse({ status: "live", timezone: "UTC" }).success).toBe(false);
  });

  it("will not take the name away, and will not take a name the column cannot hold", () => {
    /// `name` is clearable on neither side: a church with no name is not a
    /// church. The two optional fields are.
    expect(parse({ name: null }).success).toBe(false);
    expect(parse({ name: "" }).success).toBe(false);
    expect(parse({ name: "   " }).success).toBe(false);
    expect(parse({ name: "A".repeat(120) }).success).toBe(true);
    expect(parse({ name: "A".repeat(121) }).success).toBe(false);
  });

  it("silently drops every field the dialog has no business sending", () => {
    /*
      Not a 400 — zod strips what it does not know. What matters is that none
      of these reaches the handler's `data`, because each of them is a column
      with its own decision behind it: identity, lifecycle, DEC-17, and where a
      Secretary's login gets sent.
    */
    const parsed = updateChurchSchema.parse({
      name: "Pillar of Faith Cathedral",
      slug: "hijacked",
      status: "CLOSED",
      enabledModules: [],
      secretaryName: "Somebody Else",
      secretaryWhatsappNumber: "+234 999 999 9999",
      aiHelpEnabled: false,
      liveSince: "2020-01-01T00:00:00.000Z",
      timezone: "Europe/London",
    });

    expect(Object.keys(parsed)).toEqual(["name"]);
  });
});

/*
  Signing out, on both surfaces — the client half of that decision.

  An access token now names the session that minted it, and signing out marks
  that session revoked so the held token dies with it. None of that is visible
  to the client: the token is opaque to it, there is no session id to send, and
  the only credential either sign-out carries is the refresh token. These cases
  pin that agreement, because a client that stopped sending the refresh token —
  or started sending something else and getting a 400 it ignores, since neither
  call is awaited — would silently leave the session live and nothing on screen
  would say so.
*/
describe("what signing out sends, on each surface", () => {
  const sourceOf = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

  const signOutCalls: [string, string, typeof logoutSchema][] = [
    ["the church", "../src/api/AuthApi.tsx", logoutSchema],
    ["the owner console", "../src/api/OwnerAuthApi.tsx", platformLogoutSchema],
  ];

  it.each(signOutCalls)(
    "%s posts the refresh token to its own /logout, which is what the server takes",
    (_surface, apiPath, schema) => {
      expect(sourceOf(apiPath)).toContain(
        '/logout`, { method: "POST", body: { refreshToken } }',
      );

      const parsed = schema.parse({ refreshToken: "a-stored-refresh-token" });
      expect(parsed).toEqual({ refreshToken: "a-stored-refresh-token" });
    },
  );

  it.each(signOutCalls)(
    "%s is refused an empty refresh token rather than silently revoking nothing",
    (_surface, _apiPath, schema) => {
      expect(schema.safeParse({ refreshToken: "" }).success).toBe(false);
      expect(schema.safeParse({}).success).toBe(false);
    },
  );

  it("neither sign-out has a session id to send, because the client never sees one", () => {
    /*
      The session id lives in the signed access token and nowhere else. If it
      ever appeared in client code it would mean the token had been decoded in
      the browser, which is a different product from the one DEC-27 describes.
    */
    for (const [, apiPath] of signOutCalls) {
      expect(sourceOf(apiPath)).not.toContain("sessionId");
    }

    // And the server would drop it anyway, so a client sending one gets no
    // signal that it was ignored.
    expect(
      logoutSchema.parse({ refreshToken: "x", sessionId: "someone-elses-session" }),
    ).toEqual({ refreshToken: "x" });
    expect(
      platformLogoutSchema.parse({ refreshToken: "x", sessionId: "someone-elses-session" }),
    ).toEqual({ refreshToken: "x" });
  });
});
