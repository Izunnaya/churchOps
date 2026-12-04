/*
  Do the request types in src/types.ts still describe what the server's
  validators accept?

  --- why this reads source text, and what that costs ----------------------

  The zod schemas live inline inside `validate({ body: z.object({ ... }) })`
  calls in the routers. They are not exported, and `validate` closes over them,
  so there is no runtime handle on them and no inferred type to compare
  against. A compile-time `Exactly<>` assertion like the ones in
  apiContract.types.ts is therefore not available for requests the way it is
  for the response.

  What is left is pinning the validator spellings against the source. That is
  weaker than inference: it proves the spelling has not drifted, not that zod
  behaves as the spelling reads. It is here because the alternative is nothing
  at all, and because the two asymmetries below are exactly the kind that is
  silently wrong on the client for months.

  If the routers ever export their schemas, delete this file and assert the
  inferred types instead.
*/

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MAX_AMOUNT_KOBO, NAIRA_AMOUNT, SIGNED_NAIRA_AMOUNT } from "@/lib/money";

const offeringsRouterSource = readFileSync(
  new URL("../../server/src/modules/offerings/offerings.router.ts", import.meta.url),
  "utf8",
);

const incomeCategoriesRouterSource = readFileSync(
  new URL("../../server/src/modules/offerings/incomeCategories.router.ts", import.meta.url),
  "utf8",
);

/*
  Comments are stripped before anything is searched.

  Without that, this helper found `take: number; skip: number` inside the
  comment at the top of the list handler — prose explaining the cast that the
  Express 5 query bug used to need — nineteen lines before the real schema, and
  returned that instead. Finding F-30: the comment documenting a bug was what
  broke the test asserting the bug was fixed. Searching code only also means a
  future comment that happens to quote a field name cannot shadow its validator.
*/
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
}

/// The whole validator expression for one field, however many lines it spans,
/// up to the comma that ends it at the same nesting depth.
function validatorFor(rawSource: string, field: string): string {
  const source = withoutComments(rawSource);

  // A field is either spelled out inline (`take: z.coerce...`) or points at a
  // shared validator defined above (`deltaAmount: signedAmount`).
  const match = new RegExp(String.raw`\b${field}:\s*(z\b|[A-Za-z_]\w*\b)`).exec(source);
  const start = match?.index ?? -1;
  expect(start, `no validator found for ${field}`).toBeGreaterThan(-1);

  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (character === "(" || character === "[" || character === "{") depth += 1;
    if (character === ")" || character === "]" || character === "}") depth -= 1;
    if (character === "," && depth === 0) return source.slice(start, index).replace(/\s+/g, " ");
    if (depth < 0) return source.slice(start, index).replace(/\s+/g, " ");
  }

  throw new Error(`validator for ${field} is unterminated`);
}

describe("RecordRevisionRequest.categoryName is optional and NOT nullable", () => {
  /*
    src/types.ts declares `categoryName?: string` and its comment says an
    explicit null is refused with a 400. If the server ever becomes `.nullish()`
    the client type is wrong in the safe direction; if the client ever becomes
    `string | null` it is wrong in the direction that puts a 400 in front of a
    treasurer mid-correction.
  */
  it("is spelled .optional(), never .nullish() or .nullable()", () => {
    const validator = validatorFor(offeringsRouterSource, "categoryName");

    expect(validator).toContain(".optional()");
    expect(validator).not.toContain(".nullish()");
    expect(validator).not.toContain(".nullable()");
    expect(validator).toContain(".min(1)");
  });
});

describe("IncomeCategory bucketRatePercent is nullish, which is the asymmetry", () => {
  /*
    The other side of the same coin: here null IS accepted, and src/types.ts
    declares `bucketRatePercent?: string | null` on both the create and the
    update request. The two fields being spelled differently on purpose is the
    whole reason the client types are not unified.
  */
  it("accepts null on create and on update", () => {
    const occurrences = incomeCategoriesRouterSource.match(
      /bucketRatePercent: ratePercent\.nullish\(\)/g,
    );

    expect(occurrences).toHaveLength(2);
    expect(incomeCategoriesRouterSource).not.toContain("bucketRatePercent: ratePercent.optional()");
  });
});

describe("the money and percentage formats the client types promise", () => {
  /*
    These compare the client's own constants against the server's source rather
    than spelling a literal out a third time. A hardcoded copy here is what let
    the two sides drift apart once already (finding F-29): the server gained an
    eight-digit bound and a kobo ceiling, the client kept `/^\d+(\.\d{1,2})?$/`,
    and the form went on enabling Save for a figure the server would refuse. A
    test that holds its own copy of the rule cannot catch that — it just agrees
    with whichever side it was copied from.

    The server passes its shape to `amountField(shape, message)` now, not to
    `.regex(...)`, because the two checks had to become one `superRefine` so the
    ceiling check is never handed a string the shape check has already rejected.
  */
  it("the unsigned amount shape the client enforces is the server's", () => {
    expect(offeringsRouterSource).toContain(`amountField(/${NAIRA_AMOUNT.source}/`);
  });

  it("a revision delta is signed, because a correction can take money off", () => {
    expect(offeringsRouterSource).toContain(`amountField(/${SIGNED_NAIRA_AMOUNT.source}/`);

    const validator = validatorFor(offeringsRouterSource, "deltaAmount");
    expect(validator).toContain("signedAmount");
  });

  it("the ceiling the client refuses above is the column's, and the server's", () => {
    // 2_147_483_647 kobo is INT4's maximum, which is the real limit on one
    // amount. Neither side chose it, so neither side may quietly change it.
    expect(MAX_AMOUNT_KOBO).toBe(2_147_483_647);
    expect(offeringsRouterSource).toContain("MAX_AMOUNT_KOBO = 2_147_483_647");
  });

  it("a rate is a percentage as written, not kobo", () => {
    expect(incomeCategoriesRouterSource).toContain(String.raw`.regex(/^\d{1,3}(\.\d{1,2})?$/`);
  });
});

describe("the idempotency key the revision endpoint requires", () => {
  it("is required and bounded to a uuid, as RecordRevisionRequest says", () => {
    const validator = validatorFor(offeringsRouterSource, "idempotencyKey");

    expect(validator).toContain(".uuid(");
    expect(validator).not.toContain(".optional()");
  });
});

describe("the list query the client types mirror", () => {
  /*
    The bounds, not one exact spelling. This asserted the whole expression as a
    string and broke when the fields gained human messages — zod's own wording
    ("Too small: expected number to be >=1") is developer text and CLAUDE.md
    allows no raw error to reach a user, so the messages had to be added and
    this had to stop pinning their absence. The four facts below are what the
    name of this case actually claims.
  */
  it("bounds take to 1-100 and defaults it to 25, and defaults skip to 0", () => {
    const take = validatorFor(offeringsRouterSource, "take");
    expect(take).toContain("z.coerce");
    expect(take).toContain(".min(1");
    expect(take).toContain(".max(100");
    expect(take).toContain(".default(25)");

    const skip = validatorFor(offeringsRouterSource, "skip");
    expect(skip).toContain("z.coerce");
    expect(skip).toContain(".min(0");
    expect(skip).toContain(".default(0)");
    expect(skip).not.toContain(".max(");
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
  it("is refused unless it is in the server's DENOMINATIONS list", () => {
    const validator = validatorFor(offeringsRouterSource, "denomination");

    expect(validator).toContain("DENOMINATIONS");
    expect(validator).toContain(".includes(d)");
    expect(validator).toContain("Not a note we count");
  });

  it("bounds a note count to 0-100,000 as the client type documents", () => {
    expect(validatorFor(offeringsRouterSource, "quantity")).toBe(
      "quantity: z.number().int().min(0).max(100_000)",
    );
  });
});
