// Reproduces the worked example rendered in desktop-kit.js (`wkLeft`) — the
// design's own numbers are the fixture — and then the reproduction qa rendered
// for REVIEW-FINDINGS F-02d, which must no longer reproduce.
import { bucketRatesById, computeOfferingTotals, categoryCashTotal } from "./offering";
import { formatNaira } from "../lib/money";

// Categories are referenced by id now, never matched by name, so the fixture
// names its ids the way the database would.
const TITHE = "cat_tithe";
const WORSHIP = "cat_worship";
const THANKSGIVING = "cat_thanksgiving";
const SEED_FAITH = "cat_seed_faith";

const rates = bucketRatesById([
  { incomeCategoryId: TITHE, ratePercent: 10 },
  { incomeCategoryId: WORSHIP, ratePercent: 10 },
]);

const totals = computeOfferingTotals(
  [
    // Cash, counted note by note: 88 x 1000 + 1 x 500 + 1 x 200 + 1 x 100 = 88,800
    {
      incomeCategoryId: TITHE,
      name: "Tithe",
      isCash: true,
      denominations: [
        { denomination: 1000, quantity: 88 },
        { denomination: 500, quantity: 1 },
        { denomination: 200, quantity: 1 },
        { denomination: 100, quantity: 1 },
      ],
    },
    // 29 x 1000 + -- 29,400
    {
      incomeCategoryId: WORSHIP,
      name: "Worship Offering",
      isCash: true,
      denominations: [
        { denomination: 1000, quantity: 29 },
        { denomination: 200, quantity: 2 },
      ],
    },
    {
      incomeCategoryId: THANKSGIVING,
      name: "Thanksgiving",
      isCash: true,
      denominations: [{ denomination: 100, quantity: 123 }],
    },
    // Transfer: no cash behind it at all.
    {
      incomeCategoryId: SEED_FAITH,
      name: "Seed Faith",
      isCash: false,
      transferAmountKobo: 350_000,
    },
  ],
  rates,
);

const expected: Record<string, string> = {
  "Tithe amount": "₦88,800",
  "Tithe net": "₦79,920",
  "Worship Offering amount": "₦29,400",
  "Worship Offering net": "₦26,460",
  "Set aside to bucket": "₦11,820",
  "Categories total": "₦134,000",
  "Usable income": "₦122,180",
};

const actual: Record<string, string> = {
  "Tithe amount": formatNaira(totals.categories[0].amountKobo),
  "Tithe net": formatNaira(totals.categories[0].netAmountKobo),
  "Worship Offering amount": formatNaira(totals.categories[1].amountKobo),
  "Worship Offering net": formatNaira(totals.categories[1].netAmountKobo),
  "Set aside to bucket": formatNaira(totals.bucketTotalKobo),
  "Categories total": formatNaira(totals.categoriesTotalKobo),
  "Usable income": formatNaira(totals.usableIncomeKobo),
};

let failures = 0;
for (const key of Object.keys(expected)) {
  const ok = expected[key] === actual[key];
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${key.padEnd(22)} expected ${expected[key].padStart(9)}  got ${actual[key].padStart(9)}`);
}

// The cash/transfer split must stay visible and must NOT read as an imbalance.
console.log("");
console.log(`cash counted      ${formatNaira(totals.cashTotalKobo)}`);
console.log(`transfers         ${formatNaira(totals.transferTotalKobo)}`);
console.log(`difference        ${formatNaira(totals.categoriesTotalKobo - totals.cashTotalKobo)}  <- normal, a transfer with no cash behind it`);

// A category with no counts entered yet is zero, not an error.
console.log("");
console.log(`empty category    ${formatNaira(categoryCashTotal([]))}`);

/*
  F-02d, exactly as qa rendered it: ₦18,000 counted in one category rated 10%,
  then one ₦5,000 late transfer recorded against the same category.

  What used to come out: a ₦1,800 set-aside taken on the pre-revision ₦18,000,
  a "usable income" of ₦16,200 emphasised as the bottom line, and a revised
  total of ₦23,000 sitting beside it on a different basis. ₦23,000 − ₦1,800 =
  ₦21,200 appeared nowhere, and the ₦5,000 attracted no set-aside at all.

  What must come out now: one basis. The rate applies to the revised figure, so
  the set-aside is 10% of ₦23,000 and the usable income is what is left of the
  revised total.
*/
const CORRECTED = "cat_corrected";
const revised = computeOfferingTotals(
  [
    {
      incomeCategoryId: CORRECTED,
      name: "Tithe",
      isCash: true,
      denominations: [{ denomination: 1000, quantity: 18 }],
    },
  ],
  bucketRatesById([{ incomeCategoryId: CORRECTED, ratePercent: 10 }]),
  [
    {
      incomeCategoryId: CORRECTED,
      name: "Tithe",
      receivedAs: "TRANSFER",
      deltaAmountKobo: 500_000,
    },
  ],
);

const revisedExpected: Record<string, string> = {
  "Originally counted": "₦18,000",
  "Revised total": "₦23,000",
  "Set aside (revised)": "₦2,300",
  "Usable income (revised)": "₦20,700",
  // The late money came by transfer, so the cash to bank is unchanged.
  "Cash counted": "₦18,000",
};

const revisedActual: Record<string, string> = {
  "Originally counted": formatNaira(revised.originalTotalKobo),
  "Revised total": formatNaira(revised.categoriesTotalKobo),
  "Set aside (revised)": formatNaira(revised.bucketTotalKobo),
  "Usable income (revised)": formatNaira(revised.usableIncomeKobo),
  "Cash counted": formatNaira(revised.cashTotalKobo),
};

console.log("");
console.log("F-02d, the reproduction that must no longer reproduce:");
for (const key of Object.keys(revisedExpected)) {
  const ok = revisedExpected[key] === revisedActual[key];
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${key.padEnd(26)} expected ${revisedExpected[key].padStart(9)}  got ${revisedActual[key].padStart(9)}`);
}

/*
  And the same correction arriving as cash instead: the envelope found under the
  counting table. The totals are identical, but it is now ₦23,000 of cash to
  reconcile against the bank deposit rather than ₦18,000 — which is the figure
  F-02c said stayed wrong forever and never self-corrected.
*/
const cashCorrection = computeOfferingTotals(
  [
    {
      incomeCategoryId: CORRECTED,
      name: "Tithe",
      isCash: true,
      denominations: [{ denomination: 1000, quantity: 18 }],
    },
  ],
  bucketRatesById([{ incomeCategoryId: CORRECTED, ratePercent: 10 }]),
  [
    {
      incomeCategoryId: CORRECTED,
      name: "Tithe",
      receivedAs: "CASH",
      deltaAmountKobo: 500_000,
    },
  ],
);

const cashOk = formatNaira(cashCorrection.cashTotalKobo) === "₦23,000";
if (!cashOk) failures++;
console.log(
  `${cashOk ? "PASS" : "FAIL"}  ${"Cash counted (cash fix)".padEnd(26)} expected   ₦23,000  got ${formatNaira(cashCorrection.cashTotalKobo).padStart(9)}`,
);

process.exit(failures === 0 ? 0 : 1);
