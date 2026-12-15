import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";
import { churchOf, scopeToChurch } from "../../middleware/scopeToChurch";
import { validate } from "../../middleware/validate";
import { conflict, isUniqueViolation, notFound } from "../../lib/errors";
import { param } from "../../lib/http";
import { formatRatePercent } from "../../lib/money";

/// Backs both the "Add category" sheet and the Treasurer's bucket-rate table.
/// They are one list on purpose: a rate table keyed separately by category name
/// would drift out of step with the names it is meant to match.
export const incomeCategoriesRouter = Router();

incomeCategoriesRouter.use(authenticate);
incomeCategoriesRouter.use(scopeToChurch);

const ratePercent = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage like 10 or 12.5")
  .refine((v) => Number(v) >= 0 && Number(v) <= 100, "Use a percentage between 0 and 100");

/// Not the Secretary. This list carries bucketRatePercent, and Build Spec
/// section 2 grants bucket rates to the Treasurer (edit) and the Senior Pastor
/// (view) only; her finance access is read-only "where permitted", and the rate
/// table is not one of those places. If a screen of hers turns out to need the
/// category names, that is a narrower endpoint returning names, not this one.
incomeCategoriesRouter.get(
  "/",
  authorize(Role.TREASURER, Role.PASTOR),
  async (req, res) => {
    const categories = await prisma.incomeCategory.findMany({
      where: { churchId: churchOf(req) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    res.json({ data: categories.map(presentIncomeCategory) });
  },
);

incomeCategoriesRouter.post(
  "/",
  authorize(Role.TREASURER),
  validate({
    body: z.object({
      name: z.string().trim().min(1, "Give the category a name"),
      isCashByDefault: z.boolean().default(true),
      bucketRatePercent: ratePercent.nullish(),
    }),
  }),
  async (req, res) => {
    const { name, isCashByDefault, bucketRatePercent } = req.body as {
      name: string;
      isCashByDefault: boolean;
      bucketRatePercent?: string | null;
    };

    const churchId = churchOf(req);

    // A category with this name in another church is not a collision.
    const existing = await prisma.incomeCategory.findFirst({
      where: { churchId, name: { equals: name, mode: "insensitive" } },
    });
    if (existing) throw alreadyOnTheList(name);

    const count = await prisma.incomeCategory.count({ where: { churchId } });

    const category = await prisma.incomeCategory
      .create({
        data: {
          churchId,
          name,
          isCashByDefault,
          bucketRatePercent: bucketRatePercent ?? null,
          sortOrder: count,
          updatedById: req.user!.sub,
        },
      })
      .catch((error: unknown) => {
        // The check above and this insert are two statements, so a
        // double-tapped save leaves the unique index on (churchId, name) to
        // refuse the second. That is the duplicate this route already has copy
        // for; letting P2002 reach errorHandler would answer it with a 500.
        if (!isUniqueViolation(error, "name")) throw error;
        throw alreadyOnTheList(name);
      });

    res.status(201).json({ data: presentIncomeCategory(category) });
  },
);

incomeCategoriesRouter.patch(
  "/:id",
  authorize(Role.TREASURER),
  validate({
    body: z.object({
      name: z.string().trim().min(1).optional(),
      isCashByDefault: z.boolean().optional(),
      bucketRatePercent: ratePercent.nullish(),
      active: z.boolean().optional(),
      sortOrder: z.number().int().min(0).optional(),
    }),
  }),
  async (req, res) => {
    // findFirst, not findUnique: a row in another church has to read as missing.
    const existing = await prisma.incomeCategory.findFirst({
      where: { id: param(req, "id"), churchId: churchOf(req) },
    });
    if (!existing) throw notFound();

    const body = req.body as {
      name?: string;
      isCashByDefault?: boolean;
      bucketRatePercent?: string | null;
      active?: boolean;
      sortOrder?: number;
    };

    const category = await prisma.incomeCategory.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.isCashByDefault !== undefined
          ? { isCashByDefault: body.isCashByDefault }
          : {}),
        ...(body.bucketRatePercent !== undefined
          ? { bucketRatePercent: body.bucketRatePercent }
          : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        updatedById: req.user!.sub,
      },
    });

    res.json({ data: presentIncomeCategory(category) });
  },
);

/// Categories are retired rather than deleted: past offerings reference them by
/// name, and the rate that was applied then has to stay explicable.
incomeCategoriesRouter.delete("/:id", authorize(Role.TREASURER), async (req, res) => {
  // findFirst, not findUnique: a row in another church has to read as missing.
  const existing = await prisma.incomeCategory.findFirst({
    where: { id: param(req, "id"), churchId: churchOf(req) },
  });
  if (!existing) throw notFound();

  const category = await prisma.incomeCategory.update({
    where: { id: existing.id },
    data: { active: false, updatedById: req.user!.sub },
  });

  res.json({ data: presentIncomeCategory(category) });
});

/// One shape for every response here, so a rate leaves this module as "10.00"
/// whether it was just written or read back — a `Decimal` renders "10" on its
/// own, and the offering endpoints state the same field the same way.
function presentIncomeCategory(category: {
  id: string;
  name: string;
  isCashByDefault: boolean;
  bucketRatePercent: Prisma.Decimal | null;
  sortOrder: number;
  active: boolean;
}) {
  return {
    id: category.id,
    name: category.name,
    isCashByDefault: category.isCashByDefault,
    bucketRatePercent: formatRatePercent(category.bucketRatePercent),
    sortOrder: category.sortOrder,
    active: category.active,
  };
}

/// One sentence for a duplicate name, reachable both from the check above and
/// from the unique index when two saves race past it. A caller must not be
/// able to tell which refused, because it is the same situation.
function alreadyOnTheList(name: string) {
  return conflict(`${name} is already on the list.`);
}
