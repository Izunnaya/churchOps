import { kobo, percentOf, sum, ZERO, type Kobo } from "../lib/money";

/// The note values the treasurer counts with, in naira. These are face values —
/// which note she is holding — not amounts of money being added up, which is why
/// they are not kobo. The one place they become money is `categoryCashTotal`.
///
/// Ordered high to low because that is the order the stepper list is entered in.
export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5] as const;

const KOBO_PER_NAIRA = 100;

export type DenominationInput = {
  /// A naira face value from DENOMINATIONS.
  denomination: number;
  quantity: number;
};

export type CategoryInput = {
  id?: string;
  /// Which category this is, as a reference. Never a name typed on the offering:
  /// the free text this replaces was matched to the rate table by lowercasing it,
  /// so "Tithes" where the table said "Tithe" quietly attracted no set-aside
  /// (REVIEW-FINDINGS F-02a).
  incomeCategoryId: string;
  /// For display only. Totals never key on it.
  name: string;
  isCash: boolean;
  /// Set only when isCash is false.
  transferAmountKobo?: Kobo | string | null;
  denominations?: DenominationInput[];
  /// The rate frozen into the row at finalize. When set it wins over the live
  /// table, which is what keeps a rate change in July off a June offering.
  bucketRateSnapshot?: string | null;
};

export type RevisionInput = {
  incomeCategoryId: string;
  /// The category's name, for the case where a correction names a category the
  /// offering never counted and the row below has to be labelled from somewhere.
  name?: string;
  /// Whether the correction was physical cash or a transfer. Only cash moves the
  /// figure reconciled against the bank deposit.
  receivedAs: "CASH" | "TRANSFER";
  deltaAmountKobo: Kobo;
};

/// Percentages by category id, as written: "10", "12.5". Not money, so not kobo.
export type BucketRates = Map<string, string>;

export type CategoryTotals = {
  id?: string;
  incomeCategoryId: string;
  name: string;
  isCash: boolean;
  /// What was counted or stated on the day, before any correction.
  amountKobo: Kobo;
  /// The same figure once this category's corrections are applied. Every rate and
  /// every total below is taken from this, not from `amountKobo`.
  revisedAmountKobo: Kobo;
  /// Cash counted note by note. Zero for a transfer category.
  cashTotalKobo: Kobo;
  /// Money with no physical cash behind it. Zero for a cash category.
  transferTotalKobo: Kobo;
  bucketRatePercent: string | null;
  bucketDeductionKobo: Kobo;
  netAmountKobo: Kobo;
};

export type OfferingTotals = {
  categories: CategoryTotals[];
  /// Cash actually counted across every category, plus cash corrections. This is
  /// the figure that has to match the bank deposit.
  cashTotalKobo: Kobo;
  /// Transfers, which legitimately have no cash behind them.
  transferTotalKobo: Kobo;
  /// Everything, cash and transfer alike, corrections included. The offering's
  /// total.
  categoriesTotalKobo: Kobo;
  bucketTotalKobo: Kobo;
  usableIncomeKobo: Kobo;
  /// What the categories came to before any correction, kept so a screen can show
  /// "originally counted" beside the revised figure without recomputing it from a
  /// different basis — which is exactly how F-02d put two bases on one card.
  originalTotalKobo: Kobo;
};

/// A category's cash total is the sum of its own note counts. This is the only
/// place a cash total is ever produced — the treasurer never types one, and it
/// is never stored, so it cannot go stale against the counts behind it.
///
/// Also the only place a naira face value becomes kobo.
export function categoryCashTotal(denominations: DenominationInput[] = []): Kobo {
  return denominations.reduce<Kobo>(
    (total, { denomination, quantity }) =>
      total + denomination * KOBO_PER_NAIRA * Math.max(0, Math.trunc(quantity)),
    ZERO,
  );
}

/// A cash category is worth what was counted; a transfer category is worth its
/// stated amount. Nothing else is a valid source for a category amount.
export function categoryAmount(category: CategoryInput): Kobo {
  return category.isCash
    ? categoryCashTotal(category.denominations)
    : kobo(category.transferAmountKobo);
}

/// Rates keyed by the category's id. The map a caller builds is the set of rates
/// in force on one date — resolving which row that is belongs to the service,
/// which knows the offering's service date; this module only applies it.
export function bucketRatesById(
  rows: { incomeCategoryId: string; ratePercent: { toString(): string } | string | number }[],
): BucketRates {
  const rates: BucketRates = new Map();
  for (const row of rows) {
    if (row.ratePercent === null || row.ratePercent === undefined) continue;
    rates.set(row.incomeCategoryId, row.ratePercent.toString());
  }
  return rates;
}

/// The rate that applies to one category: the snapshot if this offering has been
/// finalized, otherwise whatever is in force now. No rate at all means no bucket,
/// which is a category the church has chosen not to set anything aside from.
function rateFor(category: CategoryInput, rates: BucketRates): string | null {
  if (category.bucketRateSnapshot !== null && category.bucketRateSnapshot !== undefined) {
    return category.bucketRateSnapshot;
  }
  return rates.get(category.incomeCategoryId) ?? null;
}

/// Every figure the Offering Entry and Full Financial Report screens show, derived
/// in one pass, on one basis.
///
/// That last part is the fix for F-02d. Set-aside and usable income used to be
/// computed from the categories alone while the revised total was computed
/// separately, so a ₦5,000 late transfer moved the total and attracted no
/// set-aside at all — and the one figure a treasurer would actually act on,
/// revised income after the bucket, appeared nowhere. Corrections are folded into
/// each category here, before anything is rated, so there is only ever one basis.
///
/// Note what is deliberately absent: there is no "discrepancy" or "balances" flag.
/// Cash and category totals differ whenever a transfer is present, and the brief is
/// explicit that this is normal and must never be surfaced as an error. Callers
/// that want to show the split read the cash and transfer totals.
export function computeOfferingTotals(
  categories: CategoryInput[],
  rates: BucketRates = new Map(),
  revisions: RevisionInput[] = [],
): OfferingTotals {
  const deltasByCategory = new Map<string, Kobo>();
  for (const revision of revisions) {
    const running = deltasByCategory.get(revision.incomeCategoryId) ?? ZERO;
    deltasByCategory.set(revision.incomeCategoryId, running + revision.deltaAmountKobo);
  }

  /*
    A correction can name a category that was never counted on the day — the
    envelope found under the table for a category nobody opened. Rather than let
    that delta fall outside every category and vanish from the totals, which is
    the shape of the bug this slice exists to fix, it becomes a row whose counted
    amount is zero. Arithmetically identical to the row having been there all
    along with nothing in it, and it keeps the money visible and rated.
  */
  const counted = new Set(categories.map((category) => category.incomeCategoryId));
  const correctionOnly: CategoryInput[] = [...deltasByCategory.keys()]
    .filter((id) => !counted.has(id))
    .map((id) => ({
      incomeCategoryId: id,
      name: revisions.find((revision) => revision.incomeCategoryId === id)?.name ?? "",
      isCash: true,
      denominations: [],
    }));

  const rows: CategoryTotals[] = [...categories, ...correctionOnly].map((category) => {
    const amountKobo = categoryAmount(category);
    const revisedAmountKobo = amountKobo + (deltasByCategory.get(category.incomeCategoryId) ?? ZERO);
    const rate = rateFor(category, rates);
    const bucketDeductionKobo = rate === null ? ZERO : percentOf(revisedAmountKobo, rate);

    return {
      id: category.id,
      incomeCategoryId: category.incomeCategoryId,
      name: category.name,
      isCash: category.isCash,
      amountKobo,
      revisedAmountKobo,
      cashTotalKobo: category.isCash ? amountKobo : ZERO,
      transferTotalKobo: category.isCash ? ZERO : amountKobo,
      bucketRatePercent: rate,
      bucketDeductionKobo,
      netAmountKobo: revisedAmountKobo - bucketDeductionKobo,
    };
  });

  /*
    Build Spec section 4: `cash_counted = Σ category_cash + cash revisions`. A
    correction's own cash-or-transfer marker decides which side it lands on, not
    the category it belongs to — a late cash envelope against a transfer category
    is still cash in the bag to be banked.
  */
  const countedCashKobo = sum(rows.map((row) => row.cashTotalKobo));
  const cashRevisionsKobo = sum(
    revisions.filter((revision) => revision.receivedAs === "CASH").map((r) => r.deltaAmountKobo),
  );
  const cashTotalKobo = countedCashKobo + cashRevisionsKobo;

  const originalTotalKobo = sum(rows.map((row) => row.amountKobo));
  const categoriesTotalKobo = sum(rows.map((row) => row.revisedAmountKobo));
  const bucketTotalKobo = sum(rows.map((row) => row.bucketDeductionKobo));

  return {
    categories: rows,
    cashTotalKobo,
    transferTotalKobo: categoriesTotalKobo - cashTotalKobo,
    categoriesTotalKobo,
    bucketTotalKobo,
    usableIncomeKobo: categoriesTotalKobo - bucketTotalKobo,
    originalTotalKobo,
  };
}

/// A revision never rewrites the categories underneath it. The original total
/// is snapshotted, the delta is recorded, and the revised total is the two
/// added — so both figures stay visible side by side.
export function applyRevision(originalTotalKobo: Kobo, deltaAmountKobo: Kobo): Kobo {
  return originalTotalKobo + deltaAmountKobo;
}
