import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { Role } from "../generated/prisma/enums";
import { churchOf } from "../middleware/scopeToChurch";
import { conflict, isUniqueViolation, notFound } from "../lib/errors";
import { param } from "../lib/http";
import { formatRatePercent } from "../lib/money";

/// Backs both the "Add category" sheet and the Treasurer's bucket-rate table.
/// They are one list on purpose: a rate table keyed separately by category name
/// would drift out of step with the names it is meant to match.

const ratePercent = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage like 10 or 12.5")
  .refine((v) => Number(v) >= 0 && Number(v) <= 100, "Use a percentage between 0 and 100");

/*
  One exported schema per request type, at the top of the controller that uses
  it (BLUEPRINT section 3).
*/
export const createIncomeCategorySchema = z.object({
  name: z.string().trim().min(1, "Give the category a name"),
  isCashByDefault: z.boolean().default(true),
  /// The first rate, optional. Stored as a `BucketRate` row effective from
  /// today, never as a column on the category: see `addRate`.
  bucketRatePercent: ratePercent.nullish(),
});

export const updateIncomeCategorySchema = z.object({
  name: z.string().trim().min(1).optional(),
  isCashByDefault: z.boolean().optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const addBucketRateSchema = z.object({
  ratePercent: ratePercent,
  /// Defaults to today. A date in the past is allowed on purpose — a church
  /// that agreed a rate in January and is recording it in March needs to say
  /// so — but it cannot move an offering already finalized, because that one
  /// carries its own snapshot.
  effectiveFrom: z.coerce.date().optional(),
});

/// Who may read the list. Not the Secretary: it carries bucketRatePercent, and
/// Build Spec section 2 grants bucket rates to the Treasurer (edit) and the
/// Senior Pastor (view) only; her finance access is read-only "where
/// permitted", and the rate table is not one of those places. If a screen of
/// hers turns out to need the category names, that is a narrower endpoint
/// returning names, not this one.
export const MAY_READ = [Role.TREASURER, Role.PASTOR] as const;
export const MAY_WRITE = [Role.TREASURER] as const;

export async function list(req: Request, res: Response) {
  const churchId = churchOf(req);

  /*
    One query, not two. The rate comes back on the same read as the category
    it belongs to — the newest row that has started — rather than from a
    second pass over `BucketRate`. The isolation suite asserts the count: an
    endpoint that issues a second church-owned query is a second place for a
    church filter to be forgotten.

    The rate shown is the one in force TODAY, which is what a Treasurer
    looking at her rate table expects. It is not necessarily what rates an
    offering: that is the rate in force on the service's date, resolved in
    `loadBucketRates`, and once finalized it is the snapshot on the row.
  */
  const categories = await prisma.incomeCategory.findMany({
    where: { churchId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      rates: {
        where: { effectiveFrom: { lte: new Date() } },
        orderBy: { effectiveFrom: "desc" },
        take: 1,
      },
    },
  });

  res.json({
    data: categories.map((category) =>
      presentIncomeCategory(category, formatRatePercent(category.rates[0]?.ratePercent ?? null)),
    ),
  });
}

export async function create(req: Request, res: Response) {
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

  /*
    Two tables, so one transaction: a category that exists with no rate row
    when one was asked for would quietly set nothing aside, which is the
    failure slice T-0 removed. CLAUDE.md requires the transaction for
    multi-table money writes in any case.
  */
  const category = await prisma
    .$transaction(async (tx) => {
      const created = await tx.incomeCategory.create({
        data: {
          churchId,
          name,
          isCashByDefault,
          sortOrder: count,
          updatedById: req.user!.sub,
        },
      });

      if (bucketRatePercent) {
        await tx.bucketRate.create({
          data: {
            churchId,
            incomeCategoryId: created.id,
            ratePercent: bucketRatePercent,
            effectiveFrom: startOfToday(),
            createdById: req.user!.sub,
          },
        });
      }

      return created;
    })
    .catch((error: unknown) => {
      // The check above and this insert are two statements, so a
      // double-tapped save leaves the unique index on (churchId, name) to
      // refuse the second. That is the duplicate this route already has copy
      // for; letting P2002 reach errorHandler would answer it with a 500.
      if (!isUniqueViolation(error, "name")) throw error;
      throw alreadyOnTheList(name);
    });

  res.status(201).json({ data: presentIncomeCategory(category, bucketRatePercent ?? null) });
}

export async function update(req: Request, res: Response) {
  // findFirst, not findUnique: a row in another church has to read as missing.
  const existing = await prisma.incomeCategory.findFirst({
    where: { id: param(req, "id"), churchId: churchOf(req) },
  });
  if (!existing) throw notFound();

  const body = req.body as {
    name?: string;
    isCashByDefault?: boolean;
    active?: boolean;
    sortOrder?: number;
  };

  // A rename collides the same way a create does, and nothing checked it.
  // The unique index on (churchId, name) is case-sensitive, so without this
  // a church holding "Tithe" at 10% can rename "Welfare" to "tithe" and keep
  // both: the two rows then lowercase to one bucket-rate key, and which one
  // rates an offering is the database's choice. See REVIEW-FINDINGS F-18.
  //
  // NOT excludes the row being edited, so a category may still change the
  // capitals of its own name — "tithe" to "Tithe" is a correction, not a
  // clash with itself.
  if (body.name !== undefined) {
    const clash = await prisma.incomeCategory.findFirst({
      where: {
        churchId: existing.churchId,
        name: { equals: body.name, mode: "insensitive" },
        NOT: { id: existing.id },
      },
    });
    if (clash) throw alreadyOnTheList(body.name);
  }

  const category = await prisma.incomeCategory
    .update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.isCashByDefault !== undefined
          ? { isCashByDefault: body.isCashByDefault }
          : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        updatedById: req.user!.sub,
      },
    })
    .catch((error: unknown) => {
      // The check above and this update are two statements, so two renames
      // at once both pass it and the unique index refuses the second. POST
      // already answers that with the 409; this route was answering it with
      // a 500. The index is case-sensitive, so it only catches the pair that
      // match exactly — the case-differing pair is what the check above is
      // for.
      if (!isUniqueViolation(error, "name")) throw error;
      throw alreadyOnTheList(body.name ?? existing.name);
    });

  res.json({ data: await withRateInForce(category) });
}

/// A rate change appends; it never edits. Build Spec section 3: "Rates are never
/// edited in place. A change creates a new row with a new `effective_from` date."
///
/// This is the endpoint that makes REVIEW-FINDINGS F-02b unreproducible. `update`
/// above used to overwrite a column, so setting a new quarter's rate on Tuesday
/// silently rewrote what Sunday's uncounted draft would be set aside at. Now
/// Sunday keeps Sunday's rate because Sunday's rate is still a row.
export async function addRate(req: Request, res: Response) {
  const churchId = churchOf(req);

  // findFirst, not findUnique: a row in another church has to read as missing.
  const existing = await prisma.incomeCategory.findFirst({
    where: { id: param(req, "id"), churchId },
  });
  if (!existing) throw notFound();

  const { ratePercent: percent, effectiveFrom } = req.body as {
    ratePercent: string;
    effectiveFrom?: Date;
  };
  const startsOn = startOfDay(effectiveFrom ?? new Date());

  await prisma.bucketRate
    .create({
      data: {
        churchId,
        incomeCategoryId: existing.id,
        ratePercent: percent,
        effectiveFrom: startsOn,
        createdById: req.user!.sub,
      },
    })
    .catch((error: unknown) => {
      /*
        One rate per category per day. Two rows sharing a date would make the
        lookup a coin toss, which is the class of defect this table exists to
        remove. Refused rather than silently replaced: replacing is editing,
        and editing is the thing that is not allowed.
      */
      if (!isUniqueViolation(error, "effectiveFrom")) throw error;
      throw conflict(
        "This category already has a rate starting on that date. Choose another date.",
      );
    });

  res.status(201).json({ data: await withRateInForce(existing) });
}

/// Categories are retired rather than deleted: past offerings reference them,
/// and the rate that was applied then has to stay explicable.
export async function retire(req: Request, res: Response) {
  // findFirst, not findUnique: a row in another church has to read as missing.
  const existing = await prisma.incomeCategory.findFirst({
    where: { id: param(req, "id"), churchId: churchOf(req) },
  });
  if (!existing) throw notFound();

  const category = await prisma.incomeCategory.update({
    where: { id: existing.id },
    data: { active: false, updatedById: req.user!.sub },
  });

  res.json({ data: await withRateInForce(category) });
}

/// Midnight at the start of a day. A rate starts applying on a date, not at the
/// moment somebody saved it, so two rates saved on the same day collide — which
/// is what the unique index is for.
function startOfDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function startOfToday(): Date {
  return startOfDay(new Date());
}

/// The rate in force for each of a church's categories on one date.
async function ratesInForce(churchId: string, asOf: Date): Promise<Map<string, string>> {
  const rates = await prisma.bucketRate.findMany({
    where: { churchId, effectiveFrom: { lte: asOf } },
    select: { incomeCategoryId: true, ratePercent: true },
    // Newest first, so the first row seen for a category is the one in force.
    orderBy: [{ incomeCategoryId: "asc" }, { effectiveFrom: "desc" }],
  });

  const inForce = new Map<string, string>();
  for (const rate of rates) {
    if (!inForce.has(rate.incomeCategoryId)) {
      inForce.set(rate.incomeCategoryId, formatRatePercent(rate.ratePercent) ?? "");
    }
  }
  return inForce;
}

/// One category, with whatever rate applies to it today.
async function withRateInForce(category: Parameters<typeof presentIncomeCategory>[0]) {
  const inForce = await ratesInForce(category.churchId, new Date());
  return presentIncomeCategory(category, inForce.get(category.id) ?? null);
}

/// One shape for every response here, so a rate leaves this module as "10.00"
/// whether it was just written or read back — a `Decimal` renders "10" on its
/// own, and the offering endpoints state the same field the same way.
/// The rate is passed in rather than read off the row, because it is no longer
/// on the row: it is whichever `BucketRate` is in force on the date the caller
/// cares about.
function presentIncomeCategory(
  category: {
    id: string;
    churchId: string;
    name: string;
    isCashByDefault: boolean;
    sortOrder: number;
    active: boolean;
  },
  bucketRatePercent: string | null,
) {
  return {
    id: category.id,
    name: category.name,
    isCashByDefault: category.isCashByDefault,
    bucketRatePercent,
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
