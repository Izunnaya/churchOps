import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import {
  ChurchStatus,
  OnboardingStepId,
  OnboardingStepState,
  UserStatus,
} from "../generated/prisma/enums";
import { isUniqueViolation, notFound } from "../lib/errors";
import { param } from "../lib/http";

/*
  The platform owner's churches: list, read one, create one.

  --- why this is not scoped ---

  Every other list endpoint in this codebase filters on the caller's church.
  This one has no church to filter on, because a platform operator has none
  (DEC-14/19). That is not an exemption from the isolation rule, it is the one
  place the rule does not apply: `authenticateOwner` admits only an operator
  token, signed with the operator secret, and a church user's access token
  fails that check for exactly that reason. Nothing here ever runs behind
  `scopeToChurch`, and nothing a church user holds can reach it.

  --- what an operator may see ---

  DEC-15, decided 15 December and confirmed 16 December: platform metadata
  only, never member or financial data, and no break-glass. So this returns who
  a church is, how to reach whoever administers its WhatsApp, and how far
  through onboarding it has got. The two user figures are counts and nothing
  else — never a name, an email or a role — because "how many accounts does
  this church have" is a fact about the church, and the moment it became a list
  of people it would be the thing DEC-15 refuses.

  There is deliberately no offering, report, member or attendance read here,
  and adding one is a decision for Michael and not a convenience.

  --- what is missing, and honestly so ---

  The owner screens also show message counts, delivery rates, Meta template
  approvals and card expiry. All four come from Meta, which this platform is
  not yet connected to. They are absent from this response rather than
  defaulted to zero: a delivery rate of 0% is a claim, and "we have not been
  told" is the truth.

  DEC-13 — who may create a church, and through what interface — is recorded as
  open in Build Spec section 17. This endpoint answers it in one direction only
  (a signed-in platform operator, through the O2 frame of 4 December) because
  the frame exists and CLAUDE.md says the owner screens are no longer deferred.
  It is still Michael's to record.
*/

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

/*
  "Phone fields have a country prefix (default NG +234) and accept any format"
  — the owner journey spec. So this checks that a number is plausibly a number
  and nothing more: no normalising, no reformatting. The owner types what Meta
  shows them, and reads it back to check the two match. A field that silently
  rewrote +234 802 123 4567 into one form would break exactly that comparison.
*/
const phoneNumber = z
  .string()
  .trim()
  .min(7, "Enter the full number, including the country code")
  .max(32, "That is longer than a phone number")
  .regex(/^[+()\d][\d\s().+-]*$/, "Use digits, spaces and + ( ) - only");

/*
  The same field when O2 marks it optional.

  An untouched optional input submits "", not nothing, and `phoneNumber` alone
  rejects "" on its minimum length — so the form's own empty Meta-admin phone
  came back 400 "Enter the full number, including the country code" against a
  field the owner was never asked to fill. The empty string is turned into
  `null` BEFORE the shape is checked, the way `optionalText` does it below, so
  "nobody answered" and "answered badly" stay different answers.
*/
const optionalPhone = () =>
  z
    .string()
    .trim()
    .transform((value) => (value.length === 0 ? null : value))
    .nullish()
    .transform((value) => value ?? null)
    .pipe(phoneNumber.nullable());

const requiredText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, "That is longer than this field allows");

/// Optional text that treats "" as "not given". The form submits empty strings
/// for the fields it marks optional, and storing "" would record a blank as an
/// answer; `null` records that nobody said.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "That is longer than this field allows")
    .transform((value) => (value.length === 0 ? null : value))
    .nullish()
    .transform((value) => value ?? null);

/// One exported schema per request type, at the top of the controller that
/// uses it (BLUEPRINT section 3). The required fields here are the ones O2
/// marks required; the columns behind them are nullable because churches
/// provisioned before this form existed have no answer to any of them.
export const createChurchSchema = z.object({
  name: requiredText(120, "Give the church its name"),
  shortName: optionalText(60),
  cityState: requiredText(120, "Say where the church is"),
  sundayServices: optionalText(200),

  whatsappNumber: phoneNumber,
  /// O2 fills this from the church name until it is edited, and warns when the
  /// two differ because Meta may reject it. The warning is the form's; the
  /// server stores whichever name the owner settled on.
  whatsappDisplayName: requiredText(120, "Say what name WhatsApp should show"),

  metaAdminName: requiredText(120, "Name whoever administers the church's Meta account"),
  metaAdminEmail: z.email("Enter a valid email address").max(254),
  metaAdminPhone: optionalPhone(),

  secretaryName: requiredText(120, "Name the church's first Secretary"),
  secretaryWhatsappNumber: phoneNumber,

  aiHelpEnabled: z.boolean().default(false),
});

// ---------------------------------------------------------------------------
// Presenting
// ---------------------------------------------------------------------------

/*
  The owner screens speak of churches as onboarding, live or paused. The
  database records a lifecycle that also has CLOSED, which has no owner screen.
  Mapped here rather than in the browser so one vocabulary crosses the wire and
  the screens never have to know that "live" is spelled ACTIVE in a table.
*/
const STATUS_WORDS = {
  [ChurchStatus.ONBOARDING]: "onboarding",
  [ChurchStatus.ACTIVE]: "live",
  [ChurchStatus.SUSPENDED]: "paused",
  [ChurchStatus.CLOSED]: "closed",
} as const;

/// The step ids the screens already use. The enum is the database's spelling
/// and this is the product's; neither should have to change for the other.
const STEP_WORDS = {
  [OnboardingStepId.NUMBER_CONNECTED]: "number-connected",
  [OnboardingStepId.MESSAGES_APPROVED]: "messages-approved",
  [OnboardingStepId.PAYMENT_CARD]: "payment-card",
  [OnboardingStepId.TEST_MESSAGE]: "test-message",
  [OnboardingStepId.SECRETARY_LOGIN]: "secretary-login",
} as const;

const STEP_STATE_WORDS = {
  [OnboardingStepState.TODO]: "todo",
  [OnboardingStepState.NOW]: "now",
  [OnboardingStepState.BLOCKED]: "block",
  [OnboardingStepState.DONE]: "done",
} as const;

/// Fixed, and the order the five steps are always shown in. Each gates the
/// next, so this is also the order they are created and advanced in.
const STEP_ORDER = [
  OnboardingStepId.NUMBER_CONNECTED,
  OnboardingStepId.MESSAGES_APPROVED,
  OnboardingStepId.PAYMENT_CARD,
  OnboardingStepId.TEST_MESSAGE,
  OnboardingStepId.SECRETARY_LOGIN,
] as const;

type ChurchRow = Awaited<ReturnType<typeof readChurches>>[number];

function presentChurch(church: ChurchRow) {
  return {
    id: church.id,
    name: church.name,
    slug: church.slug,
    shortName: church.shortName,
    cityState: church.cityState,
    sundayServices: church.sundayServices,
    status: STATUS_WORDS[church.status],
    aiHelp: church.aiHelpEnabled,

    whatsapp: {
      number: church.whatsappNumber,
      displayName: church.whatsappDisplayName,
    },
    metaAdminContact: {
      fullName: church.metaAdminName,
      email: church.metaAdminEmail,
      phone: church.metaAdminPhone,
    },
    /// A name and a number, not an account. No `User` exists for this person
    /// until they follow their own setup link at step five (DEC-14).
    secretary: {
      fullName: church.secretaryName,
      whatsappNumber: church.secretaryWhatsappNumber,
    },

    /// Always five, always in order, whatever order the rows came back in.
    steps: STEP_ORDER.map((id) => {
      const row = church.onboardingSteps.find((step) => step.step === id);
      return {
        id: STEP_WORDS[id],
        state: row ? STEP_STATE_WORDS[row.state] : STEP_STATE_WORDS[OnboardingStepState.TODO],
        blockedSince: row?.blockedSince?.toISOString() ?? null,
      };
    }),

    startedAt: (church.onboardingStartedAt ?? church.createdAt).toISOString(),
    liveSince: church.liveSince?.toISOString() ?? null,

    /// Counts, never people. See the DEC-15 note at the top of this file.
    userCount: church.users.length,
    activeUserCount: church.users.filter((user) => user.status === UserStatus.ACTIVE).length,
  };
}

/*
  One query shape for the list and the single read, so the two cannot drift
  into answering differently about the same church.

  `users` is selected down to a status and nothing else. Prisma's filtered
  relation counts would do the same job, but selecting one column makes it
  visible at the call site that no name, email or role is being loaded —
  which is the property DEC-15 actually cares about, and the one a future edit
  is most likely to break by widening an `include`.
*/
function readChurches(where: { id?: string; status?: { not: ChurchStatus } }) {
  return prisma.church.findMany({
    where,
    orderBy: [{ name: "asc" }],
    include: {
      onboardingSteps: true,
      users: { select: { status: true } },
    },
  });
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/*
  Every church except the closed ones.

  O1 sorts and groups these itself — onboarding by how long each has waited,
  then live churches with a problem — because "longest waiting" is computed
  from the step that stalled and the screen already does that arithmetic. The
  server sorts by name so the order is stable rather than arbitrary.

  CLOSED churches are left out: O1 has no section for one, and a list is not
  the place to introduce a state the screen cannot render. `show` still returns
  one, so a link kept in a notification does not break.
*/
export async function list(_req: Request, res: Response) {
  const churches = await readChurches({ status: { not: ChurchStatus.CLOSED } });

  res.json({ data: churches.map(presentChurch) });
}

export async function show(req: Request, res: Response) {
  const [church] = await readChurches({ id: param(req, "id") });

  // The same refusal a missing row gets everywhere else. There is no church
  // scoping to fail here, but an id that names nothing still answers with the
  // one sentence every absent thing answers with.
  if (!church) throw notFound();

  res.json({ data: presentChurch(church) });
}

/*
  Create a church.

  The church and its five steps are written in one transaction. A church
  without its steps would render as an empty progress bar on O1 and read as
  "nothing has happened", which is indistinguishable from a church that has
  genuinely stalled — the one thing that screen exists to tell apart.

  Nothing else is created. No `User`, no `Member`, no roles: the Secretary
  named on the form is a contact until they follow their own setup link, which
  is what DEC-14 settled. Writing an account here would be deciding account
  identity silently.
*/
export async function create(req: Request, res: Response) {
  const input = req.body as z.infer<typeof createChurchSchema>;
  const startedAt = new Date();

  const church = await createWithFreeSlug(input, startedAt);

  res.status(201).json({ data: presentChurch(church) });
}

/*
  `slug` is unique and the form does not ask for one, so it is derived from the
  name — and two churches may legitimately share a name, so a derived slug can
  collide.

  Checking for a free slug and then inserting is two statements, and two
  submissions a moment apart both pass the check. The database is the only
  thing that can refuse the second, so the P2002 it raises is caught and the
  next candidate tried, rather than surfacing as the 500 an unclassified error
  would get. Bounded, because an unbounded retry on a condition that is not
  clearing is a loop and not a recovery.
*/
async function createWithFreeSlug(
  input: z.infer<typeof createChurchSchema>,
  startedAt: Date,
): Promise<ChurchRow> {
  const base = slugify(input.name);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const slug = await nextFreeSlug(base);

    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.church.create({
          data: {
            name: input.name,
            slug,
            // Explicit, not the column default: a church created here is not
            // live, and nobody may sign in to it until its WhatsApp is
            // connected and its messages are approved.
            status: ChurchStatus.ONBOARDING,
            shortName: input.shortName,
            cityState: input.cityState,
            sundayServices: input.sundayServices,
            whatsappNumber: input.whatsappNumber,
            whatsappDisplayName: input.whatsappDisplayName,
            metaAdminName: input.metaAdminName,
            metaAdminEmail: input.metaAdminEmail,
            metaAdminPhone: input.metaAdminPhone,
            secretaryName: input.secretaryName,
            secretaryWhatsappNumber: input.secretaryWhatsappNumber,
            aiHelpEnabled: input.aiHelpEnabled,
            onboardingStartedAt: startedAt,
            // Nothing is enabled until somebody decides what this church has.
            // DEC-17 — configuration or entitlement — is open.
            enabledModules: [],
            onboardingSteps: {
              create: STEP_ORDER.map((step, index) => ({
                step,
                // The first step is the one being worked on and the rest are
                // not reachable yet. Both are true of a church created a
                // second ago, which is why they can be written here: nothing
                // about them is a guess at progress.
                state: index === 0 ? OnboardingStepState.NOW : OnboardingStepState.TODO,
              })),
            },
          },
          include: {
            onboardingSteps: true,
            users: { select: { status: true } },
          },
        });

        return created;
      });
    } catch (error) {
      if (!isUniqueViolation(error, "slug")) throw error;
    }
  }

  // Ten consecutive losses of the same race is not a race any more.
  throw new Error(`Could not find a free slug for "${input.name}" after 10 attempts`);
}

/// The first of `base`, `base-2`, `base-3` … that no church holds.
async function nextFreeSlug(base: string): Promise<string> {
  const taken = new Set(
    (
      await prisma.church.findMany({
        where: { OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }] },
        select: { slug: true },
      })
    ).map((church) => church.slug),
  );

  if (!taken.has(base)) return base;

  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/*
  A church's handle, from its name.

  Lower case, accents dropped, anything that is not a letter or a digit becomes
  a single hyphen. A name made entirely of characters this strips — which a
  non-Latin script would be — leaves nothing to key on, so "church" is used and
  the numeric suffix above does the distinguishing. That is a worse handle than
  a transliteration would be and it is recorded here rather than hidden: the
  slug is not shown to anyone yet, and inventing a transliteration scheme for
  scripts nobody has asked about would be the larger mistake.
*/
function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return slug.length > 0 ? slug : "church";
}
