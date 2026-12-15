import { Router, type Request } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { OfferingStatus, Role } from "../../generated/prisma/enums";
import { authenticate } from "../../middleware/authenticate";
import { authorize, hasRole } from "../../middleware/authorize";
import { churchOf, scopeToChurch } from "../../middleware/scopeToChurch";
import { validate } from "../../middleware/validate";
import { badRequest, conflict, isUniqueViolation, notFound } from "../../lib/errors";
import { param } from "../../lib/http";
import { kobo, nairaToKobo } from "../../lib/money";
import { DENOMINATIONS } from "../../domain/offering";
import {
  approveOffering,
  assertEditable,
  assertStillDraft,
  finalizeOffering,
  findOffering,
  offeringInclude,
  presentOffering,
  recordRevision,
  type OfferingView,
  type RevisionInput,
} from "./offerings.service";

export const offeringsRouter = Router();

offeringsRouter.use(authenticate);
offeringsRouter.use(scopeToChurch);

/// Finance is visible to the Secretary and the Pastor, and writable only by the
/// Treasurer. The Pastor's only write is approval, which has its own route.
const canView = authorize(Role.TREASURER, Role.SECRETARY, Role.PASTOR);
const canEdit = authorize(Role.TREASURER);

/// What of the bucket this caller may see. Build Spec section 2 gives the rate
/// table to the Treasurer (edit) and the Senior Pastor (view) only, so the
/// per-category rate, its deduction and the amount net of it are left out of
/// the Secretary's copy of the same offering. The aggregate set-aside and
/// usable income are not: Michael decided they stay visible to her, so they sit
/// outside this flag.
function viewFor(req: Request): OfferingView {
  return {
    showBucketRates: hasRole(req, Role.TREASURER) || hasRole(req, Role.PASTOR),
  };
}

/*
  Every money column is a Postgres `Int`, so one amount cannot exceed
  2,147,483,647 kobo — ₦21,474,836.47. The regex used to cap nothing, so
  {"transferAmount":"21474837"} validated, the insert overflowed INT4, the
  transaction rolled back and the Treasurer got an unexplained 500 with no
  field to correct. It is a field-level message now, which is what the entry
  screen can render beside the input.

  The digit bound and the ceiling are both needed: eight digits stop an
  arbitrarily long string ever reaching the parser, and the ceiling is the real
  limit, which no regex expresses. This is the same reopened ceiling as finding
  F-13 — the fix there is `BigInt` or deriving the two stored totals, and until
  that is decided this is a refusal rather than a failure.

  The two checks are one `superRefine` and not `.regex().refine()`, because a
  string schema in zod 4 runs every check rather than stopping at the first
  failure, so the ceiling check was handed the input the regex had just
  rejected — and `nairaToKobo` throws on anything that is not an amount.
  `safeParse` does not catch a throw inside a check, so "3,500" off a counting
  sheet reached `errorHandler` as a raw error and the Treasurer was told the
  server had broken and invited to retry. Finding F-28.

  The ordering is the guard: `nairaToKobo` is reached only after the shape
  regex has matched, and its own accepted shape is a superset of both regexes
  here, so it cannot throw from this schema. `nairaToKobo` keeps throwing on
  purpose — it is the money path, where a value that is not an amount must
  never be quietly read as zero.

  Nothing here decides the money representation reopened by F-13 /
  CONVENTIONS section 6. Whether the two stored total columns become `BigInt`
  or stop being stored, this stays a field-level refusal; only
  `MAX_AMOUNT_KOBO` would move.
*/
const MAX_AMOUNT_KOBO = 2_147_483_647;
const TOO_LARGE = "The most one amount can hold is ₦21,474,836.47. Record the rest separately.";

/// One field, one message: the shape first, and the ceiling only once the
/// shape is known to be readable.
function amountField(shape: RegExp, shapeMessage: string) {
  return z.string(shapeMessage).superRefine((value, context) => {
    if (!shape.test(value)) {
      context.addIssue({ code: "custom", message: shapeMessage });
      return;
    }

    if (Math.abs(nairaToKobo(value)) > MAX_AMOUNT_KOBO) {
      context.addIssue({ code: "custom", message: TOO_LARGE });
    }
  });
}

const amount = amountField(/^\d{1,8}(\.\d{1,2})?$/, "Enter an amount like 3500 or 3500.00");

const signedAmount = amountField(/^-?\d{1,8}(\.\d{1,2})?$/, "Enter an amount like 3500 or -3500");

// --- history -------------------------------------------------------------

/*
  Named, because the handler reads it back rather than describing it a second
  time in a cast. The cast that used to sit here said
  `req.query as unknown as { take: number; skip: number }` — and
  `as unknown as` is a claim tsc cannot check, so when the query branch of
  `validate` turned out not to reach the handler at all, the compiler had
  nothing to say and `take` arrived as the string "25".

  Reading it back through the schema costs one no-op parse of three fields —
  `validate` has already replaced `req.query` with this schema's output, and
  parsing that output again returns it unchanged — and in exchange the types
  are derived from the validator instead of asserted beside it. If the schema
  changes, the handler changes with it or stops compiling.
*/
const TAKE_RANGE = "Ask for between 1 and 100 offerings at a time.";
const SKIP_RANGE = "Skip a whole number of offerings, or none.";

/// The messages are written out because zod's own are developer wording
/// ("Too small: expected number to be >=1") and CLAUDE.md allows no raw error
/// to reach a user, even on three fields a screen never renders.
const listQuery = z.object({
  status: z.enum(OfferingStatus, "Choose a status from the list.").optional(),
  take: z.coerce
    .number(TAKE_RANGE)
    .int(TAKE_RANGE)
    .min(1, TAKE_RANGE)
    .max(100, TAKE_RANGE)
    .default(25),
  skip: z.coerce.number(SKIP_RANGE).int(SKIP_RANGE).min(0, SKIP_RANGE).default(0),
});

offeringsRouter.get(
  "/",
  canView,
  validate({ query: listQuery }),
  async (req, res) => {
    const { status, take, skip } = listQuery.parse(req.query);

    const churchId = churchOf(req);
    const where = status ? { churchId, status } : { churchId };

    const [rows, total] = await Promise.all([
      prisma.offering.findMany({
        where,
        include: offeringInclude,
        orderBy: { service: { heldOn: "desc" } },
        take,
        skip,
      }),
      prisma.offering.count({ where }),
    ]);

    res.json({
      data: await Promise.all(rows.map((row) => presentOffering(row, viewFor(req)))),
      page: { total, take, skip },
    });
  },
);

offeringsRouter.get("/:id", canView, async (req, res) => {
  const offering = await findOffering(churchOf(req), param(req, "id"));
  res.json({ data: await presentOffering(offering, viewFor(req)) });
});

// --- draft ---------------------------------------------------------------

offeringsRouter.post(
  "/",
  canEdit,
  validate({ body: z.object({ serviceId: z.string().min(1) }) }),
  async (req, res) => {
    const churchId = churchOf(req);
    const { serviceId } = req.body as { serviceId: string };

    // Scoped: a service in another church reads as missing, not forbidden.
    const service = await prisma.service.findFirst({ where: { id: serviceId, churchId } });
    if (!service) throw notFound();

    const existing = await prisma.offering.findFirst({ where: { serviceId, churchId } });
    if (existing) throw alreadyStarted(existing.id);

    /*
      The check above and the insert below are two statements, so two taps on a
      slow connection both pass the check and the unique index on
      (churchId, serviceId) refuses the second. Without this catch Prisma's
      P2002 reaches errorHandler, which cannot classify it, and the Treasurer
      gets "Something went wrong on our end" — in the one case the 409 above
      was written for, and without the offeringId her client needs to open the
      draft the first tap created.
    */
    const offering = await prisma.offering
      .create({
        data: { churchId, serviceId, recordedById: req.user!.sub },
        include: offeringInclude,
      })
      .catch(async (error: unknown) => {
        if (!isUniqueViolation(error, "serviceId")) throw error;

        // Scoped, and it cannot be another church's row: the service was
        // verified above and the index is on (churchId, serviceId).
        const winner = await prisma.offering.findFirst({ where: { serviceId, churchId } });
        if (!winner) throw error;
        throw alreadyStarted(winner.id);
      });

    res.status(201).json({ data: await presentOffering(offering, viewFor(req)) });
  },
);

// --- categories ----------------------------------------------------------

/// Adding a category is the first step of the category-first flow. A cash
/// category starts with an empty count sheet; a transfer category carries only
/// its amount, because there is no physical cash to break down.
offeringsRouter.post(
  "/:id/categories",
  canEdit,
  validate({
    body: z
      .object({
        name: z.string().trim().min(1, "Give the category a name"),
        isCash: z.boolean().default(true),
        transferAmount: amount.optional(),
      })
      .refine((v) => v.isCash || v.transferAmount !== undefined, {
        message: "A transfer category needs an amount",
        path: ["transferAmount"],
      })
      .refine((v) => !v.isCash || v.transferAmount === undefined, {
        message: "A cash category's total comes from its note counts",
        path: ["transferAmount"],
      }),
  }),
  async (req, res) => {
    const churchId = churchOf(req);
    const offering = await findOffering(churchId, param(req, "id"));
    assertEditable(offering);

    const { name, isCash, transferAmount } = req.body as {
      name: string;
      isCash: boolean;
      transferAmount?: string;
    };

    const duplicate = offering.categories.some(
      (c) => c.name.toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) throw alreadyOnThisOffering(name);

    try {
      await prisma.$transaction(async (tx) => {
        // The status above was read before this transaction opened. Re-checking
        // it under the row lock is what stops this category landing on an
        // offering finalized in between, where it would sit with no rate
        // snapshot and set aside ₦0 for the rest of its life.
        await assertStillDraft(tx, churchId, offering.id);

        await tx.offeringCategory.create({
          data: {
            churchId,
            offeringId: offering.id,
            name,
            isCash,
            transferAmountKobo: isCash ? null : kobo(transferAmount),
            sortOrder: offering.categories.length,
          },
        });
      });
    } catch (error) {
      // Same race as the offering above: the in-memory check read categories
      // fetched before the insert, so a double-tapped "Add category" leaves
      // the unique index on (offeringId, name) to refuse the second. It is the
      // duplicate this route already has copy for, not a server fault.
      if (!isUniqueViolation(error, "name")) throw error;
      throw alreadyOnThisOffering(name);
    }

    res.status(201).json({ data: await presentOffering(await findOffering(offering.churchId, offering.id), viewFor(req)) });
  },
);

/// The denomination stepper. Quantities are replaced wholesale for the
/// category, which keeps the client's live total and the server's in step
/// without a per-note round trip.
offeringsRouter.patch(
  "/:id/categories/:categoryId",
  canEdit,
  validate({
    body: z.object({
      name: z.string().trim().min(1).optional(),
      transferAmount: amount.optional(),
      denominations: z
        .array(
          z.object({
            denomination: z
              .number()
              .int()
              .refine((d) => (DENOMINATIONS as readonly number[]).includes(d), {
                message: "Not a note we count",
              }),
            quantity: z.number().int().min(0).max(100_000),
          }),
        )
        .optional(),
    }),
  }),
  async (req, res) => {
    const churchId = churchOf(req);
    const offering = await findOffering(churchId, param(req, "id"));
    assertEditable(offering);

    const category = offering.categories.find((c) => c.id === param(req, "categoryId"));
    if (!category) throw notFound();

    const { name, transferAmount, denominations } = req.body as {
      name?: string;
      transferAmount?: string;
      denominations?: { denomination: number; quantity: number }[];
    };

    if (denominations && !category.isCash) {
      throw badRequest("This is a transfer category — it has no note counts.");
    }
    if (transferAmount !== undefined && category.isCash) {
      throw badRequest("A cash category's total comes from its note counts.");
    }

    await prisma.$transaction(async (tx) => {
      // Under the row lock, because the status above was read outside this
      // transaction: without it a finalize can commit in between and these
      // counts replace the ones that were just snapshotted and audited, so the
      // offering's total no longer matches the figure anyone finalized and no
      // revision names who changed it.
      await assertStillDraft(tx, churchId, offering.id);

      await tx.offeringCategory.update({
        where: { id: category.id },
        data: {
          ...(name ? { name } : {}),
          ...(transferAmount !== undefined
            ? { transferAmountKobo: kobo(transferAmount) }
            : {}),
        },
      });

      if (denominations) {
        await tx.denominationCount.deleteMany({ where: { categoryId: category.id } });
        const rows = denominations.filter((d) => d.quantity > 0);
        if (rows.length > 0) {
          await tx.denominationCount.createMany({
            data: rows.map((d) => ({
              churchId: offering.churchId,
              categoryId: category.id,
              denomination: d.denomination,
              quantity: d.quantity,
            })),
          });
        }
      }
    });

    res.json({ data: await presentOffering(await findOffering(offering.churchId, offering.id), viewFor(req)) });
  },
);

offeringsRouter.delete("/:id/categories/:categoryId", canEdit, async (req, res) => {
  const churchId = churchOf(req);
  const offering = await findOffering(churchId, param(req, "id"));
  assertEditable(offering);

  const category = offering.categories.find((c) => c.id === param(req, "categoryId"));
  if (!category) throw notFound();

  await prisma.$transaction(async (tx) => {
    // Under the row lock, for the mirror of the PATCH case: a delete that
    // commits after a finalize removes money from a figure already snapshotted
    // and audited, with no revision recording the drop.
    await assertStillDraft(tx, churchId, offering.id);

    await tx.offeringCategory.delete({ where: { id: category.id } });
  });

  res.json({ data: await presentOffering(await findOffering(offering.churchId, offering.id), viewFor(req)) });
});

// --- state changes -------------------------------------------------------

offeringsRouter.post("/:id/finalize", canEdit, async (req, res) => {
  const offering = await finalizeOffering(churchOf(req), param(req, "id"), req.user!.sub);
  res.json({ data: await presentOffering(offering, viewFor(req)) });
});

offeringsRouter.post("/:id/approve", authorize(Role.PASTOR), async (req, res) => {
  const offering = await approveOffering(churchOf(req), param(req, "id"), req.user!.sub);
  res.json({ data: await presentOffering(offering, viewFor(req)) });
});

/// Lets the Pastor raise a question without it counting as approval or
/// rejection. Visible to the Treasurer who recorded the offering.
offeringsRouter.post(
  "/:id/comments",
  authorize(Role.PASTOR, Role.SECRETARY, Role.TREASURER),
  validate({ body: z.object({ body: z.string().trim().min(1, "Write a note first") }) }),
  async (req, res) => {
    const offering = await findOffering(churchOf(req), param(req, "id"));

    await prisma.approvalComment.create({
      data: {
        churchId: offering.churchId,
        authorId: req.user!.sub,
        body: (req.body as { body: string }).body,
        offeringId: offering.id,
      },
    });

    res.status(201).json({ data: await presentOffering(await findOffering(offering.churchId, offering.id), viewFor(req)) });
  },
);

offeringsRouter.post(
  "/:id/revisions",
  canEdit,
  validate({
    body: z.object({
      reason: z.string().trim().min(1, "Say what changed and why"),
      categoryName: z.string().trim().min(1).optional(),
      deltaAmount: signedAmount,
      // Held by the client across a retry, so a double tap or a dropped
      // connection cannot record the same late transfer twice. A UUID because
      // that bounds the length too: an unbounded key passes validation and
      // then exceeds the index limit in Postgres, which the Treasurer would
      // meet as a failure with no field to correct. The message is what she
      // would read, so it says what to do, not what the format is.
      idempotencyKey: z
        .string()
        .trim()
        .uuid("This correction could not be saved. Reload the page and try again."),
    }),
  }),
  async (req, res) => {
    // 200, not 201, when the key resolved to a revision already recorded: the
    // write happened earlier, and this request did not add one.
    const { created, offering } = await recordRevision(
      churchOf(req),
      param(req, "id"),
      req.user!.sub,
      req.body as RevisionInput,
    );
    res.status(created ? 201 : 200).json({ data: await presentOffering(offering, viewFor(req)) });
  },
);

/*
  The two duplicates this router answers, each written once.

  Both are reachable two ways — the check that read a row a moment ago, and the
  unique index that refuses the insert when two requests race past that check —
  and the caller must not be able to tell which of the two refused, because
  they are the same situation. `offeringId` is what lets the client open the
  draft the winning tap created instead of stranding the Treasurer on an error.
*/
function alreadyStarted(offeringId: string) {
  return conflict("An offering has already been started for this service.", { offeringId });
}

function alreadyOnThisOffering(name: string) {
  return conflict(`${name} is already on this offering.`);
}
