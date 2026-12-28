import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { ChurchStatus, UserStatus } from "../generated/prisma/enums";
import { isUniqueViolation, notFound } from "../lib/errors";
import { param } from "../lib/http";

/*
  The platform owner's churches: list, read one, create one, edit one's details.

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
  a church is, where it is, who its first Secretary is and when it was set up.
  The two user figures are counts and nothing else — never a name, an email or a
  role — because "how many accounts does this church have" is a fact about the
  church, and the moment it became a list of people it would be the thing DEC-15
  refuses.

  There is deliberately no offering, report, member or attendance read here,
  and adding one is a decision for Michael and not a convenience.

  --- what is missing, and honestly so ---

  The owner screens also show message counts and delivery rates. Both come from
  WhatsApp, which this platform is not connected to. They are absent from this
  response rather than defaulted to zero: a delivery rate of 0% is a claim, and
  "we have not been told" is the truth.

  So are the three fields the canvas's own O1 is now computed from — when the
  Secretary's login was sent, whether she has signed in, and the daily send
  limit with the time it was reached. None of the three is recorded anywhere
  yet (DEC-28), and inventing a column for them here would be guessing at a
  screen nobody has built.

  --- what DEC-28 took out ---

  A church WhatsApp number, a display name for Meta to approve, a Meta admin
  contact and a five-step onboarding tracker were all here for one commit.
  Michael settled the one-number world on 21 December: every church sends from
  the one Church Operations number, so none of the four described anything that
  exists. Four of the tracker's five steps were per-church-number steps.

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
  and nothing more: no normalising, no reformatting. The owner copies it off the
  church's onboarding form and the Secretary reads it back to check it is hers,
  and a field that silently rewrote +234 802 123 4567 into one form would break
  exactly that comparison.

  One field uses this now: the Secretary's WhatsApp number, which is where her
  login is sent. It is required, so it needs no empty-string handling — but the
  next optional phone to arrive will, and `optionalText` below says why.
*/
const phoneNumber = z
  .string()
  .trim()
  .min(7, "Enter the full number, including the country code")
  .max(32, "That is longer than a phone number")
  .regex(/^[+()\d][\d\s().+-]*$/, "Use digits, spaces and + ( ) - only");

const requiredText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, "That is longer than this field allows");

/*
  Optional text that treats "" as "not given".

  An untouched optional input submits "", not nothing. Storing it would record a
  blank as though somebody had answered; `null` records that nobody did. The
  empty string is turned into `null` BEFORE any shape is checked, which is the
  part that matters: the optional Meta-admin phone skipped this step and
  answered 400 "Enter the full number, including the country code" against a
  field the owner was never asked to fill. Any optional field added here needs
  this order, not just this helper.
*/
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "That is longer than this field allows")
    .transform((value) => (value.length === 0 ? null : value))
    .nullish()
    .transform((value) => value ?? null);

/*
  One exported schema per request type, at the top of the controller that uses it
  (BLUEPRINT section 3).

  The four sections the canvas's O2 has, and only those: the church, its Sunday
  services, its first Secretary, and whether it agreed to AI help. A church
  WhatsApp number and a Meta admin contact were here for one commit and went with
  DEC-28.

  The required fields are the ones O2 marks required. The columns behind them are
  nullable because churches provisioned before this form existed have no answer
  to any of them.
*/
export const createChurchSchema = z.object({
  name: requiredText(120, "Give the church its name"),
  shortName: optionalText(60),
  cityState: requiredText(120, "Say where the church is"),
  sundayServices: optionalText(200),

  secretaryName: requiredText(120, "Name the church's first Secretary"),
  secretaryWhatsappNumber: phoneNumber,

  aiHelpEnabled: z.boolean().default(false),
});

/*
  Optional text a PATCH can also CLEAR.

  `optionalText` above cannot be reused here, and the difference is the whole
  point of a PATCH: it folds undefined into `null`, so a field the caller never
  mentioned would be emptied. Here `undefined` means "leave it alone" and
  `null` means "the church has no short name", and the two have to stay apart
  all the way to the `data` object below. "" still becomes `null`, for the same
  reason it does on create — a cleared input is an answer of "none", not a
  stored blank.
*/
const clearableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "That is longer than this field allows")
    .transform((value) => (value.length === 0 ? null : value))
    .nullable()
    .optional();

/*
  Edit a church's details — the three fields the owner console's "Edit details"
  dialog holds, and nothing else.

  Every field is optional because the dialog may send only what changed, and a
  body naming none of the three is refused: a PATCH that asks for nothing is a
  mistake on the caller's side, and answering it 200 with an unchanged church
  would report a save that saved nothing.

  What is deliberately NOT here: `slug`, because it is identity and a rename
  must not move a church out from under anything keyed on it; `status`, the
  onboarding timestamps and `liveSince`, which are lifecycle rather than
  details and whose owner screen is DEC-28's open question; `enabledModules`
  (DEC-17); and the Secretary's name and number, which decide where a login is
  sent and so are account identity, not a detail. Each of those needs its own
  endpoint and its own decision.
*/
export const updateChurchSchema = z
  .object({
    name: requiredText(120, "Give the church its name").optional(),
    shortName: clearableText(60),

    /*
      Present-or-absent, like `name`, and never `null`. `createChurchSchema`
      makes `cityState` required, so letting a PATCH clear it would let an edit
      put a church into a state the create form forbids — a church on the list
      with no city, which O2 has no way to produce. `shortName` stays clearable
      because O2 itself treats it as optional.
    */
    cityState: requiredText(120, "Say where the church is").optional(),
  })
  .refine(
    (input) =>
      input.name !== undefined ||
      input.shortName !== undefined ||
      input.cityState !== undefined,
    /*
      Reported against `name`, not against the object.

      `validate` keys a field message on the issue's path, and an object-level
      refine has none — it would arrive as a field called "body", which no form
      has and nothing would highlight, so the only refusal this route can give
      would render nowhere. `name` is the first field of the dialog and the one
      a person looking for what to change looks at first.
    */
    { message: "Change something before saving", path: ["name"] },
  );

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

    /// A name and a number, not an account. No `User` exists for this person
    /// until she follows the login sent to that number (DEC-14). Whether it has
    /// been sent, and whether she has signed in, are what the owner's "needs
    /// attention" is now computed from and are not recorded yet (DEC-28).
    secretary: {
      fullName: church.secretaryName,
      whatsappNumber: church.secretaryWhatsappNumber,
    },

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
      users: { select: { status: true } },
    },
  });
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/*
  Every church except the closed ones.

  O1 sorts and groups these itself, so the server sorts by name only — a stable
  order rather than an arbitrary one. How the screen groups them is in flux:
  "longest waiting" used to be measured from the onboarding step that stalled,
  and DEC-28 removed the steps. What replaces it is the Secretary not having
  signed in, which nothing records yet.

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

  One row, and nothing else is created. No `User`, no `Member`, no roles: the
  Secretary named on the form is a contact until she follows the login sent to
  her number, which is what DEC-14 settled. Writing an account here would be
  deciding account identity silently, with a password nobody chose.

  It was a transaction of six writes until DEC-28 — the church and its five
  onboarding steps. With the tracker gone there is one write, and the
  transaction with it: `prisma.$transaction` around a single `create` buys
  nothing, and leaving it would suggest something else in here needed it.
*/
export async function create(req: Request, res: Response) {
  const input = req.body as z.infer<typeof createChurchSchema>;
  const startedAt = new Date();

  const church = await createWithFreeSlug(input, startedAt);

  res.status(201).json({ data: presentChurch(church) });
}

/*
  Edit a church's details.

  One row and three columns, so no transaction: `prisma.$transaction` around a
  single `update` buys nothing and would suggest something else in here needed
  it, exactly as the note on `create` says.

  **The slug is not touched by a rename.** It is derived from the name on
  create, so regenerating it here would look consistent — and it is the one
  thing that must not happen. The slug is how a church is identified; moving it
  under a correction to a spelling would move the church out from under
  anything holding the old one. A church that wants a different handle needs a
  deliberate change of identity, not a side effect of fixing a typo.
*/
export async function update(req: Request, res: Response) {
  // Read first, so an id that names nothing answers with the one sentence
  // `show` answers with. Letting Prisma's P2025 reach `errorHandler` instead
  // would answer a missing church with a 500.
  const [existing] = await readChurches({ id: param(req, "id") });
  if (!existing) throw notFound();

  const input = req.body as z.infer<typeof updateChurchSchema>;

  /*
    Spread per field rather than `data: input`.

    Prisma would read `undefined` as "no change" either way, so this is not
    about correctness today — it is about what the next edit can see. Written
    out, the three columns this route may touch are the three columns on the
    page, and a fourth cannot arrive by having been added to the schema. Spread
    straight from the body, every key the schema grows is a column this route
    silently starts writing, and `status` and the Secretary's number are two
    keys away.

    The `!== undefined` test is also where the clear lives: a key the caller
    never sent leaves the column alone, and an explicit `null` empties it.
  */
  const church = await prisma.church.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.shortName !== undefined ? { shortName: input.shortName } : {}),
      ...(input.cityState !== undefined ? { cityState: input.cityState } : {}),
    },
    /// The same select as `readChurches`, written out because this is a write
    /// and that helper is a `findMany`. It is the third copy of a DEC-15
    /// boundary: if one of them ever widens past a status, widen none of them
    /// — load no name, no email and no role here either.
    include: {
      users: { select: { status: true } },
    },
  });

  res.json({ data: presentChurch(church) });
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
      return await prisma.church.create({
        data: {
          name: input.name,
          slug,
          /*
            Explicit, not the column default. Nothing yet sends the Secretary
            her login, so a church created here has nobody who can sign in, and
            ACTIVE — the one status `scopeToChurch` admits a session to — would
            claim otherwise.

            Whether a church should instead be live from creation is open
            (DEC-28): the canvas shows every church as live, with the owner's
            "needs attention" meaning the Secretary has not signed in rather
            than the church not being live.
          */
          status: ChurchStatus.ONBOARDING,
          shortName: input.shortName,
          cityState: input.cityState,
          sundayServices: input.sundayServices,
          secretaryName: input.secretaryName,
          secretaryWhatsappNumber: input.secretaryWhatsappNumber,
          aiHelpEnabled: input.aiHelpEnabled,
          onboardingStartedAt: startedAt,
          // Nothing is enabled until somebody decides what this church has.
          // DEC-17 — configuration or entitlement — is open.
          enabledModules: [],
        },
        include: {
          users: { select: { status: true } },
        },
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
