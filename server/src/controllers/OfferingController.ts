import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { Prisma } from "../generated/prisma/client";
import { OfferingStatus, Role } from "../generated/prisma/enums";
import { badRequest, conflict, isUniqueViolation, notFound } from "../lib/errors";
import {
  formatNaira,
  formatRatePercent,
  kobo,
  nairaToKobo,
  sum,
  type Kobo,
} from "../lib/money";
import { composeFullName } from "../lib/names";
import { param } from "../lib/http";
import { hasRole } from "../middleware/authorize";
import { churchOf } from "../middleware/scopeToChurch";
import {
  bucketRatesById,
  categoryCashTotal,
  computeOfferingTotals,
  DENOMINATIONS,
  type BucketRates,
  type CategoryInput,
  type RevisionInput,
} from "../domain/offering";

/*
  The offering money path, end to end: the reads and their presentation, the
  finalize and revision transactions, and the request handlers over them.

  One controller and no `services/` layer, decided by Michael on 18 December
  (DEC-23). BLUEPRINT section 3 has no such layer, and the 681 lines that used
  to sit in `offerings.service.ts` are here instead. It is a long file; if it
  has to be split, split it along its seams inside `controllers/`, not into a
  new layer.
*/


/// A person's name lives on their Member record, not on their account, so
/// every actor is read through the member relation. `presentPerson` below puts
/// it back together, and the wire shape — `{ id, fullName }` — is unchanged.
/// Largest value a Postgres `Int` money column holds.
const MAX_STORED_TOTAL_KOBO = 2_147_483_647;

const actorSelect = {
  select: { id: true, member: { select: { firstName: true, lastName: true } } },
} as const;

export const offeringInclude = {
  service: true,
  categories: {
    orderBy: { sortOrder: "asc" },
    include: {
      denominations: { orderBy: { denomination: "desc" } },
      incomeCategory: { select: { id: true, name: true } },
    },
  },
  revisions: {
    orderBy: { recordedAt: "asc" },
    include: { recordedBy: actorSelect, incomeCategory: { select: { id: true, name: true } } },
  },
  recordedBy: actorSelect,
  finalizedBy: actorSelect,
  approvedBy: actorSelect,
  comments: {
    orderBy: { createdAt: "asc" },
    include: { author: actorSelect },
  },
} as const;

/// `{ id, fullName }` or null, which is exactly what the screens already
/// receive. Null means the record names nobody — an unfinalized offering, or a
/// comment whose author's account has gone.
function presentPerson(
  person: { id: string; member: { firstName: string; lastName: string } } | null,
) {
  if (!person) return null;
  return {
    id: person.id,
    fullName: composeFullName(person.member.firstName, person.member.lastName),
  };
}

export type OfferingWithRelations = NonNullable<
  Awaited<ReturnType<typeof findOfferingOrNull>>
>;

type OfferingCategoryRow = OfferingWithRelations["categories"][number];

/// Either the shared client or the one inside an open transaction. Reads that
/// have to see the same snapshot as the write beside them take `tx`.
type Db = typeof prisma | Prisma.TransactionClient;

/// Bucket rates and deductions are the Treasurer's and the Senior Pastor's to
/// see — Build Spec section 2 does not put the rate table on the Secretary's
/// screens. The aggregate set-aside (`bucketTotalKobo`, `usableIncomeKobo`)
/// stays visible to the Secretary: decided by Michael, so this flag covers the
/// per-category rate, deduction and net amount only.
export type OfferingView = { showBucketRates: boolean };

/// findFirst, not findUnique: an offering in another church has to read as
/// missing rather than forbidden, because a different refusal would confirm it
/// exists.
function findOfferingOrNull(churchId: string, id: string) {
  return prisma.offering.findFirst({ where: { id, churchId }, include: offeringInclude });
}

export async function findOffering(
  churchId: string,
  id: string,
): Promise<OfferingWithRelations> {
  const offering = await findOfferingOrNull(churchId, id);
  if (!offering) throw notFound();
  return offering;
}

/// Editable only while DRAFT. After finalization the record is corrected by
/// recording a revision, never by overwriting what was counted.
export function assertEditable(offering: { status: OfferingStatus }) {
  if (offering.status !== OfferingStatus.DRAFT) {
    throw conflict(
      "This offering has been finalized. Record a revision instead of editing it.",
      { status: offering.status },
    );
  }
}

/// Every rate the church has, active or not. `active` decides which categories
/// the entry screen offers as chips; it is not a rate expiry. A category
/// retired on Monday still applied to Sunday's uncounted offering, so filtering
/// on it here would snapshot a null rate at finalize and set aside ₦0 for the
/// life of that offering (Build Spec section 3: a `BucketRate` is keyed on
/// `effective_from` and never edited in place).
/// The same rule as `assertEditable`, re-checked inside the write that depends
/// on it. `assertEditable` reads a status fetched before the transaction opened,
/// so a finalize that commits in between leaves it stale: the draft edit lands
/// on a FINALIZED offering, past the rate snapshot and past the audit figure,
/// and no revision names who changed the total. Claiming the row conditionally
/// here both re-reads the status under the row lock and serializes against
/// finalize's identical claim, so one of the two waits and the loser is refused.
export async function assertStillDraft(
  tx: Prisma.TransactionClient,
  churchId: string,
  id: string,
) {
  const stillDraft = await tx.offering.updateMany({
    where: { id, churchId, status: OfferingStatus.DRAFT },
    data: { updatedAt: new Date() },
  });

  if (stillDraft.count === 0) {
    throw conflict(
      "This offering was finalized while you were working. Review the latest version before continuing.",
    );
  }
}

/// The rate in force for every category on one date: the newest row whose
/// `effectiveFrom` is on or before it.
///
/// `asOf` is the service's date, never today. That is the whole point of the
/// table — finalizing a draft on Wednesday after Tuesday's rate change must still
/// set money aside at the rate Sunday actually had (REVIEW-FINDINGS F-02b), and
/// `CLAUDE.md` says it in general terms: compute historical results from
/// historically correct inputs, not today's settings.
///
/// Keyed by the category's id. The lowercased-name lookup this replaces is what
/// made F-02a and F-18 possible, and there is no string matching anywhere now.
export async function loadBucketRates(churchId: string, asOf: Date, db: Db = prisma) {
  const rates = await db.bucketRate.findMany({
    where: { churchId, effectiveFrom: { lte: asOf } },
    select: { incomeCategoryId: true, ratePercent: true, effectiveFrom: true },
    // Newest first, so the first row seen for a category is the one in force.
    orderBy: [{ incomeCategoryId: "asc" }, { effectiveFrom: "desc" }],
  });

  const inForce = new Map<string, (typeof rates)[number]>();
  for (const rate of rates) {
    if (!inForce.has(rate.incomeCategoryId)) inForce.set(rate.incomeCategoryId, rate);
  }

  return bucketRatesById([...inForce.values()]);
}

/// The rates a finalized offering carries in its own categories. Nothing here
/// reads the live table, which is what keeps a finalized figure still.
function frozenRates(
  categories: Pick<OfferingCategoryRow, "incomeCategoryId" | "bucketRateSnapshot">[],
): BucketRates {
  const frozen: BucketRates = new Map();
  for (const category of categories) {
    if (category.bucketRateSnapshot === null) continue;
    frozen.set(category.incomeCategoryId, category.bucketRateSnapshot.toString());
  }
  return frozen;
}

/// Which rates a given offering is entitled to. A draft is still being counted,
/// so it uses the live table. Anything past draft uses the rates frozen into its
/// own categories at finalize: rates are treasurer-editable and categories can be
/// renamed or retired, and none of that may move a figure that was already
/// finalized or approved.
async function ratesForOffering(offering: OfferingWithRelations): Promise<BucketRates> {
  if (offering.status === OfferingStatus.DRAFT) {
    return loadBucketRates(offering.churchId, offering.service.heldOn);
  }

  return frozenRates(offering.categories);
}

function toCategoryInputs(categories: OfferingCategoryRow[]): CategoryInput[] {
  return categories.map((category) => ({
    id: category.id,
    incomeCategoryId: category.incomeCategoryId,
    name: category.incomeCategory.name,
    isCash: category.isCash,
    transferAmountKobo: category.transferAmountKobo,
    bucketRateSnapshot: category.bucketRateSnapshot?.toString() ?? null,
    denominations: category.denominations.map((d) => ({
      denomination: d.denomination,
      quantity: d.quantity,
    })),
  }));
}

/// Corrections, in the shape the totals need them. Passing these in is the fix
/// for F-02d: set-aside and usable income are computed from the revised figure
/// rather than from the categories alone with the deltas bolted on afterwards.
function toRevisionInputs(revisions: OfferingWithRelations["revisions"]): RevisionInput[] {
  return revisions.map((revision) => ({
    incomeCategoryId: revision.incomeCategoryId,
    name: revision.incomeCategory.name,
    receivedAs: revision.receivedAs,
    deltaAmountKobo: revision.deltaAmountKobo,
  }));
}

/// The single read shape every offering screen uses. Totals are computed here,
/// never read from a column.
export async function presentOffering(
  offering: OfferingWithRelations,
  view: OfferingView,
) {
  const rates = await ratesForOffering(offering);
  const totals = computeOfferingTotals(
    toCategoryInputs(offering.categories),
    rates,
    toRevisionInputs(offering.revisions),
  );

  return {
    id: offering.id,
    status: offering.status,
    notes: offering.notes,
    service: {
      id: offering.service.id,
      name: offering.service.name,
      kind: offering.service.kind,
      heldOn: offering.service.heldOn,
    },
    categories: offering.categories.map((category, index) => {
      // The three fields that state this category's rate, or let it be worked
      // back out: the rate itself, the deduction, and the amount net of it.
      const { bucketRatePercent, bucketDeductionKobo, netAmountKobo, ...row } =
        totals.categories[index];

      return {
        ...row,
        // The computed row's id is optional because the same computation also
        // serves the provisional total the device shows while counting, where
        // no row is saved yet. Here every category is a saved row, so the id
        // comes from the row itself and the response type says so.
        id: category.id,
        ...(view.showBucketRates
          ? {
              bucketRatePercent: formatRatePercent(bucketRatePercent),
              bucketDeductionKobo,
              netAmountKobo,
            }
          : {}),
        denominations: category.denominations.map((count) => ({
          denomination: count.denomination,
          quantity: count.quantity,
          lineTotalKobo: categoryCashTotal([count]),
        })),
      };
    }),
    totals: {
      cashTotalKobo: totals.cashTotalKobo,
      transferTotalKobo: totals.transferTotalKobo,
      categoriesTotalKobo: totals.categoriesTotalKobo,
      bucketTotalKobo: totals.bucketTotalKobo,
      usableIncomeKobo: totals.usableIncomeKobo,
    },
    revisions: offering.revisions.map((revision) => ({
      id: revision.id,
      reason: revision.reason,
      incomeCategoryId: revision.incomeCategoryId,
      categoryName: revision.incomeCategory.name,
      receivedAs: revision.receivedAs,
      deltaAmountKobo: revision.deltaAmountKobo,
      originalTotalKobo: revision.originalTotalKobo,
      revisedTotalKobo: revision.revisedTotalKobo,
      recordedAt: revision.recordedAt,
      recordedBy: presentPerson(revision.recordedBy),
    })),
    /*
      Shown side by side wherever the record has been revised, and both now come
      off the same computation. They used to be two different bases on one card:
      `totals` was the categories alone and the revised figure added the deltas
      afterwards, so set-aside was taken on the pre-revision amount and the
      revised figure net of the bucket appeared nowhere at all (F-02d).
    */
    originalTotalKobo: totals.originalTotalKobo,
    revisedTotalKobo: totals.categoriesTotalKobo,
    hasRevisions: offering.revisions.length > 0,
    recordedBy: presentPerson(offering.recordedBy),
    finalizedBy: presentPerson(offering.finalizedBy),
    finalizedAt: offering.finalizedAt,
    approvedBy: presentPerson(offering.approvedBy),
    approvedAt: offering.approvedAt,
    comments: offering.comments.map((comment) => ({
      id: comment.id,
      body: comment.body,
      author: presentPerson(comment.author),
      createdAt: comment.createdAt,
      readAt: comment.readAt,
    })),
    createdAt: offering.createdAt,
    updatedAt: offering.updatedAt,
  };
}

export async function finalizeOffering(churchId: string, id: string, userId: string) {
  const offering = await findOffering(churchId, id);
  assertEditable(offering);

  if (offering.categories.length === 0) {
    throw badRequest("Add at least one category before finalizing.");
  }

  const preview = computeOfferingTotals(
    toCategoryInputs(offering.categories),
    await loadBucketRates(churchId, offering.service.heldOn),
    toRevisionInputs(offering.revisions),
  );

  if (preview.categoriesTotalKobo <= 0) {
    throw badRequest("This offering has no amounts recorded yet.");
  }

  await prisma.$transaction(async (tx) => {
    // The status is both the guard and the claim: only a row still DRAFT in
    // this church moves. Two taps 200ms apart therefore produce one transition
    // and one audit event, because the second matches no row.
    const claimed = await tx.offering.updateMany({
      where: { id, churchId, status: OfferingStatus.DRAFT },
      data: {
        status: OfferingStatus.FINALIZED,
        finalizedById: userId,
        finalizedAt: new Date(),
      },
    });

    if (claimed.count === 0) {
      throw conflict(
        "This offering was finalized while you were working. Review the latest version before continuing.",
      );
    }

    // Everything frozen below is read after the claim, inside it. A category
    // added or a count changed from the phone between the read above and this
    // transaction is legal while DRAFT, and is part of what is being finalized:
    // reading it here is what stops it being snapshotted with no rate and
    // contributing nothing to the bucket for the rest of its life, and what
    // keeps the audit figures equal to the offering's own total.
    const categories = await tx.offeringCategory.findMany({
      where: { offeringId: id, churchId },
      orderBy: { sortOrder: "asc" },
      include: { denominations: true, incomeCategory: { select: { id: true, name: true } } },
    });
    /*
      The rates in force on the SERVICE's date, not today's. A draft counted on
      Sunday the 11th and finalized on Wednesday the 14th, after the Treasurer
      set a new quarter's rate on the 13th, is set aside at the 11th's rate.
      Reading today's table here is what let a setting change rewrite a
      historical result (REVIEW-FINDINGS F-02b).
    */
    const rates = await loadBucketRates(churchId, offering.service.heldOn, tx);
    const totals = computeOfferingTotals(toCategoryInputs(categories), rates);

    if (totals.categoriesTotalKobo <= 0) {
      throw badRequest("This offering has no amounts recorded yet.");
    }

    // Freeze each category's rate in the same transaction as the status
    // change, so a finalized offering can never be short of a snapshot.
    for (const category of categories) {
      await tx.offeringCategory.update({
        where: { id: category.id },
        data: { bucketRateSnapshot: rates.get(category.incomeCategoryId) ?? null },
      });
    }

    await tx.auditEvent.create({
      data: {
        churchId,
        actorId: userId,
        action: "offering.finalized",
        entityType: "Offering",
        entityId: id,
        summary: `Finalized at ${formatNaira(totals.categoriesTotalKobo)}`,
        metadata: {
          cashTotalKobo: totals.cashTotalKobo,
          transferTotalKobo: totals.transferTotalKobo,
          categoriesTotalKobo: totals.categoriesTotalKobo,
        },
      },
    });
  });

  return findOffering(churchId, id);
}

export async function approveOffering(churchId: string, id: string, userId: string) {
  const offering = await findOffering(churchId, id);

  if (offering.status === OfferingStatus.DRAFT) {
    throw conflict("This offering has not been finalized yet.");
  }
  if (offering.status === OfferingStatus.APPROVED) {
    throw conflict("This offering has already been approved.");
  }

  /*
    DEC-03 interim, decided 2026-12-02: an account may not approve an offering
    it counted or finalized.

    `UserRole` is a list, so one account can hold TREASURER and PASTOR, and
    this endpoint became reachable in the slice that mounted the router. Without
    this the record reads "Approved by the Senior Pastor" against a figure the
    same person counted, and that is what the weekly report carries.

    Both actors are checked, because finalizing and recording can be different
    people and either of them approving their own work is the same problem.
    DEC-03 stays formally open: what it does not decide is whether a church
    with genuinely one person in both offices has any path at all, which is
    why this is one condition that reverses in a line rather than a schema
    rule.
  */
  if (userId === offering.finalizedById || userId === offering.recordedById) {
    throw conflict(
      "This offering was counted by you, so someone else has to approve it.",
    );
  }

  await prisma.$transaction(async (tx) => {
    // Same conditional claim as finalize, over exactly the statuses the guards
    // above permit: a phone and a laptop both tapping approve leave one
    // transition, one approver and one audit event.
    const claimed = await tx.offering.updateMany({
      where: {
        id,
        churchId,
        status: { in: [OfferingStatus.FINALIZED, OfferingStatus.REVISED] },
      },
      data: { status: OfferingStatus.APPROVED, approvedById: userId, approvedAt: new Date() },
    });

    if (claimed.count === 0) {
      throw conflict(
        "This offering changed while you were working. Review the latest version before continuing.",
      );
    }

    await tx.auditEvent.create({
      data: {
        churchId,
        actorId: userId,
        action: "offering.approved",
        entityType: "Offering",
        entityId: id,
        summary: "Approved by the Senior Pastor",
      },
    });
  });

  return findOffering(churchId, id);
}

export type RecordRevisionInput = {
  reason: string;
  /// Which category the correction belongs to. Required, not optional as the
  /// name it replaces was: a delta that belongs to no category cannot be rated,
  /// and an unrated delta is REVIEW-FINDINGS F-02c and F-02d.
  incomeCategoryId: string;
  /// Cash or transfer. Only cash moves the figure reconciled against the bank.
  receivedAs: "CASH" | "TRANSFER";
  deltaAmount: string;
  idempotencyKey: string;
};

/// A late transfer. Records the delta against a snapshot of the total at the
/// time, so the original and the revised figure can be shown distinctly.
///
/// `created` is false when the key resolved to the revision already written, so
/// the caller can answer 200 rather than claim a second one was recorded.
export async function recordRevision(
  churchId: string,
  id: string,
  userId: string,
  input: RecordRevisionInput,
): Promise<{ created: boolean; offering: OfferingWithRelations }> {
  const offering = await findOffering(churchId, id);

  if (offering.status === OfferingStatus.DRAFT) {
    throw conflict("This offering is still a draft — edit it directly instead.");
  }

  /*
    The category has to be one of this church's, and it is looked up rather than
    trusted: a category id from another church would otherwise attach a
    correction to a row the caller cannot see. Refused as missing, not as
    forbidden, because a different refusal would confirm it exists.
  */
  const category = await prisma.incomeCategory.findFirst({
    where: { id: input.incomeCategoryId, churchId },
    select: { id: true },
  });
  /*
    The one fixed refusal, with no message of its own: a category in another
    church, a category that never existed and a category id the caller invented
    all answer identically, byte for byte. Saying "we could not find that
    category" here would be the same sentence either way, but `notFound()` takes
    no argument precisely so nobody can reintroduce a distinguishing one.
  */
  if (!category) throw notFound();

  const delta = kobo(input.deltaAmount);

  // A retry of a revision already recorded resolves to that revision rather
  // than adding a second one — but only if it is the same correction. A key
  // reused for different figures is refused, never silently acknowledged.
  //
  // This lookup comes before the amount check on purpose: a retry carrying a
  // key already recorded has to hear that the earlier correction was saved,
  // even when the amount came back cleared. A 400 about the amount reads as
  // "nothing was saved" and invites a second revision under a fresh key.
  const alreadyRecorded = await prisma.offeringRevision.findFirst({
    where: { churchId, offeringId: id, idempotencyKey: input.idempotencyKey },
  });
  if (alreadyRecorded) {
    assertSameCorrection(alreadyRecorded, input, delta);
    return { created: false, offering: await findOffering(churchId, id) };
  }

  // Only a genuinely new key reaches the amount check.
  if (delta === 0) throw badRequest("A revision needs a non-zero amount.");

  try {
    await prisma.$transaction(async (tx) => {
      // Takes the row lock, for every status, before anything is read. It has
      // to be unconditional: Postgres applies `status = 'FINALIZED'` as a scan
      // qualification and never passes a failing tuple to the update node, so
      // on an offering already REVISED or APPROVED — every revision after the
      // first — the claim below matches nothing and locks nothing. Two
      // corrections submitted at once would then read the same prior revisions
      // and store two before-and-after pairs that neither chain nor agree with
      // the offering's own total, and their idempotency keys differ, so nothing
      // else catches it. Holding the lock here makes the loser wait and read
      // the winner's committed revision. It must write a real column: an empty
      // `data` is not guaranteed to emit an UPDATE.
      await tx.offering.updateMany({
        where: { id, churchId },
        data: { updatedAt: new Date() },
      });

      // Conditional and non-destructive. Michael decided on 2026-10-12 that a
      // revision returns an approved offering to REVISED and the Pastor
      // approves again, so no record reads APPROVED with his name against a
      // figure he never saw. `approvedById` and `approvedAt` are deliberately
      // left alone: they stand as the record of the earlier approval until he
      // approves the revised figure. DEC-04 remains formally open in the
      // brief's register — the other branch, where the approval survives and
      // the adjustment is marked unapproved on the next report, would need a
      // marker that does not exist yet. A zero count is the ordinary answer for
      // an offering in some other state, so it is not an error.
      await tx.offering.updateMany({
        where: {
          id,
          churchId,
          status: { in: [OfferingStatus.FINALIZED, OfferingStatus.APPROVED] },
        },
        data: { status: OfferingStatus.REVISED },
      });

      // The before-and-after this revision stores is read inside the
      // transaction. Two revisions with *different* keys submitted at once
      // would otherwise both read zero prior deltas and both store a pair that
      // never existed; the idempotency key cannot catch that, because the keys
      // differ.
      const categories = await tx.offeringCategory.findMany({
        where: { offeringId: id, churchId },
        orderBy: { sortOrder: "asc" },
        include: { denominations: true, incomeCategory: { select: { id: true, name: true } } },
      });
      const priorRevisions = await tx.offeringRevision.findMany({
        where: { offeringId: id, churchId },
        select: { deltaAmountKobo: true },
      });

      // Past DRAFT the rates are the offering's own frozen snapshots, never
      // the live table.
      const counted = computeOfferingTotals(
        toCategoryInputs(categories),
        frozenRates(categories),
      );
      const priorDelta = sum(priorRevisions.map((revision) => revision.deltaAmountKobo));
      const originalTotalKobo = counted.categoriesTotalKobo + priorDelta;
      const revisedTotalKobo = originalTotalKobo + delta;

      // Both stored totals are Postgres `Int`. A sum past that would fail the
      // insert and surface as a 500 the Treasurer can only retry, so refuse it
      // here with a message instead. Throwing inside the transaction also rolls
      // back the status change above (F-13 stays open for the storage fix).
      if (
        Math.abs(originalTotalKobo) > MAX_STORED_TOTAL_KOBO ||
        Math.abs(revisedTotalKobo) > MAX_STORED_TOTAL_KOBO
      ) {
        throw badRequest(
          "This correction would take the offering total past ₦21,474,836.47, the most the record can hold. Record it as a separate offering.",
        );
      }

      await tx.offeringRevision.create({
        data: {
          churchId,
          offeringId: id,
          idempotencyKey: input.idempotencyKey,
          reason: input.reason,
          incomeCategoryId: input.incomeCategoryId,
          receivedAs: input.receivedAs,
          deltaAmountKobo: delta,
          originalTotalKobo,
          revisedTotalKobo,
          recordedById: userId,
        },
      });

      await tx.auditEvent.create({
        data: {
          churchId,
          actorId: userId,
          action: "offering.revised",
          entityType: "Offering",
          entityId: id,
          summary: input.reason,
          metadata: {
            deltaAmountKobo: delta,
            originalTotalKobo,
            revisedTotalKobo,
          },
        },
      });
    });
  } catch (error) {
    // Two requests raced and the unique constraint caught the loser. Whether
    // that loser is a harmless retry or a different correction under the same
    // key is the same question as above, answered the same way.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await prisma.offeringRevision.findFirst({
        where: { churchId, offeringId: id, idempotencyKey: input.idempotencyKey },
      });
      if (winner) {
        assertSameCorrection(winner, input, delta);
        return { created: false, offering: await findOffering(churchId, id) };
      }
    }
    throw error;
  }

  return { created: true, offering: await findOffering(churchId, id) };
}

/// The request has to agree with the revision already stored under its key
/// before the retry counts as the same correction. If the treasurer changed the
/// figure, the reason or the category before retrying, the earlier save is
/// still what the record holds and she has to see that before saving again.
function assertSameCorrection(
  storedRevision: { deltaAmountKobo: Kobo; reason: string; incomeCategoryId: string },
  input: RecordRevisionInput,
  requestedDeltaKobo: Kobo,
) {
  const sameCorrection =
    storedRevision.deltaAmountKobo === requestedDeltaKobo &&
    storedRevision.reason === input.reason &&
    storedRevision.incomeCategoryId === input.incomeCategoryId;

  if (!sameCorrection) {
    throw conflict(
      "Your earlier correction to this offering was saved, and this different one was not. Review the record before trying again.",
    );
  }
}

// --- requests ------------------------------------------------------------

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
export const listQuery = z.object({
  status: z.enum(OfferingStatus, "Choose a status from the list.").optional(),
  take: z.coerce
    .number(TAKE_RANGE)
    .int(TAKE_RANGE)
    .min(1, TAKE_RANGE)
    .max(100, TAKE_RANGE)
    .default(25),
  skip: z.coerce.number(SKIP_RANGE).int(SKIP_RANGE).min(0, SKIP_RANGE).default(0),
});

/*
  One exported schema per request type, at the top of the controller that uses
  it (BLUEPRINT section 3).
*/
export const startSchema = z.object({ serviceId: z.string().min(1) });

export const addCategorySchema = z
  .object({
    /// A reference to the church's own category list, never a name typed
    /// here. The free text this replaces was matched to the rate table by
    /// lowercasing it, so "Tithes" against a table saying "Tithe" set aside
    /// nothing and said nothing (REVIEW-FINDINGS F-02a).
    incomeCategoryId: z.string().trim().min(1, "Choose a category"),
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
  });

export const updateCategorySchema = z.object({
  /*
    No `name`. A category on an offering IS its reference now, so there is
    nothing here to rename — changing which category this is means removing
    the row and adding the right one, which is also the only way the rate
    and the counts stay with the category they belong to. The field
    survived the T-0 rename for one commit and answered 500, because Prisma
    was handed a column that no longer exists.
  */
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
    });

export const commentSchema = z.object({ body: z.string().trim().min(1, "Write a note first") });

export const reviseSchema = z.object({
  reason: z.string().trim().min(1, "Say what changed and why"),
  /// Required, where the name it replaces was optional: a delta belonging
  /// to no category cannot be rated, and an unrated delta is F-02c and
  /// F-02d — ₦5,000 that moved the total and attracted no set-aside.
  incomeCategoryId: z.string().trim().min(1, "Choose the category this correction belongs to"),
  /// Cash or transfer. Only cash moves the figure reconciled against the
  /// bank deposit, so a late envelope and a late transfer are not the same
  /// correction even when they are the same amount.
  receivedAs: z.enum(["CASH", "TRANSFER"]),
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
});

export async function list(req: Request, res: Response) {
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
}

export async function detail(req: Request, res: Response) {
  const offering = await findOffering(churchOf(req), param(req, "id"));
  res.json({ data: await presentOffering(offering, viewFor(req)) });
}

export async function start(req: Request, res: Response) {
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
}

export async function addCategory(req: Request, res: Response) {
  const churchId = churchOf(req);
  const offering = await findOffering(churchId, param(req, "id"));
  assertEditable(offering);

  const { incomeCategoryId, isCash, transferAmount } = req.body as {
    incomeCategoryId: string;
    isCash: boolean;
    transferAmount?: string;
  };

  /*
    The category must be one of this church's. Looked up rather than trusted:
    an id from another church would otherwise put that church's name on this
    offering. Missing and not-yours answer identically.
  */
  const category = await prisma.incomeCategory.findFirst({
    where: { id: incomeCategoryId, churchId, active: true },
    select: { id: true, name: true },
  });
  if (!category) throw notFound();

  const duplicate = offering.categories.some((c) => c.incomeCategoryId === category.id);
  if (duplicate) throw alreadyOnThisOffering(category.name);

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
          incomeCategoryId: category.id,
          isCash,
          transferAmountKobo: isCash ? null : kobo(transferAmount),
          sortOrder: offering.categories.length,
        },
      });
    });
  } catch (error) {
    // Same race as the offering above: the in-memory check read categories
    // fetched before the insert, so a double-tapped "Add category" leaves the
    // unique index on (offeringId, incomeCategoryId) to refuse the second. It
    // is the duplicate this route already has copy for, not a server fault.
    if (!isUniqueViolation(error, "incomeCategoryId")) throw error;
    throw alreadyOnThisOffering(category.name);
  }

  res.status(201).json({ data: await presentOffering(await findOffering(offering.churchId, offering.id), viewFor(req)) });
}

export async function updateCategory(req: Request, res: Response) {
  const churchId = churchOf(req);
  const offering = await findOffering(churchId, param(req, "id"));
  assertEditable(offering);

  const category = offering.categories.find((c) => c.id === param(req, "categoryId"));
  if (!category) throw notFound();

  const { transferAmount, denominations } = req.body as {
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
}

export async function removeCategory(req: Request, res: Response) {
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
}

export async function finalize(req: Request, res: Response) {
  const offering = await finalizeOffering(churchOf(req), param(req, "id"), req.user!.sub);
  res.json({ data: await presentOffering(offering, viewFor(req)) });
}

export async function approve(req: Request, res: Response) {
  const offering = await approveOffering(churchOf(req), param(req, "id"), req.user!.sub);
  res.json({ data: await presentOffering(offering, viewFor(req)) });
}

export async function comment(req: Request, res: Response) {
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
}

export async function revise(req: Request, res: Response) {
  // 200, not 201, when the key resolved to a revision already recorded: the
  // write happened earlier, and this request did not add one.
  const { created, offering } = await recordRevision(
    churchOf(req),
    param(req, "id"),
    req.user!.sub,
    req.body as RecordRevisionInput,
  );
  res.status(created ? 201 : 200).json({ data: await presentOffering(offering, viewFor(req)) });
}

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
