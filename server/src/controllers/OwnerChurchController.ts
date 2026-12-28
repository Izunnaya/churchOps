import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { ChurchStatus, UserStatus } from "../generated/prisma/enums";
import { conflict, isUniqueViolation, notFound } from "../lib/errors";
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

  The whole of it is one transaction, and that is what makes it correct: the row
  is read, diffed and claimed from one committed state, and the record of who
  changed it lands with the change or neither does. A rename with no record of
  who made it is exactly the state REVIEW-FINDINGS F-33 describes, and a record
  whose `before` came from a different state than the write is the same gap
  wearing a trail. (The note on `create` says a transaction around one write
  buys nothing. This is the other case.)

  Two properties to keep, each argued where it is enforced below: the diff comes
  from a read inside the transaction, and the write is a claim on the values it
  was computed from rather than an update by id.

  **The slug is not touched by a rename.** It is derived from the name on
  create, so regenerating it here would look consistent — and it is the one
  thing that must not happen. The slug is how a church is identified; moving it
  under a correction to a spelling would move the church out from under
  anything holding the old one. A church that wants a different handle needs a
  deliberate change of identity, not a side effect of fixing a typo.
*/
export async function update(req: Request, res: Response) {
  const churchId = param(req, "id");
  const input = req.body as ChurchDetailsInput;

  const church = await prisma.$transaction(async (tx) => {
    /*
      Read, diff and write all inside the transaction, from one committed state.

      It used to read the church before the transaction opened and diff against
      that. Two operators editing at once — or one stolen token firing two
      PATCHes milliseconds apart — then produced the exact state F-33 exists to
      close: the second request's stale read made `describeChanges` see nothing
      moved, so no audit row was written, while the update wrote its values
      anyway. One untraceable rename, repeatable at will. The other ordering was
      no better: a stale read recorded a `before` that was never the value
      immediately before the change, so reverting from the record restores
      something nobody ever saved.

      Re-reading here fixes what `before` says. It does NOT by itself stop the
      overwrite — between this read and the write another transaction can still
      commit — which is what the guarded write below is for. Both halves are
      needed; neither alone is enough.
    */
    const current = await tx.church.findUnique({
      where: { id: churchId },
      include: { users: { select: { status: true } } },
    });

    // An id that names nothing answers with the one sentence `show` answers
    // with. Letting Prisma's P2025 reach `errorHandler` instead would answer a
    // missing church with a 500.
    if (!current) throw notFound();

    const changes = describeChanges(current, input);

    /*
      Nothing moved, so nothing is written — neither the column nor a record.

      The schema refuses a body that names no field, but it cannot tell that the
      name being sent is the name already stored, which a dialog submitting every
      field it holds does on every save. A trail of rows recording that nothing
      changed is a trail nobody can read, and the next genuine rename would be
      buried in it.
    */
    if (changes.fields.length === 0) return current;

    /*
      The old values are in the `where` on purpose. This is a claim on the row
      the diff was computed from, not an update by id: a row changed underneath
      this request matches nothing, `count` is 0, and the save is refused —
      rather than landing on a change it never read, with a `before` naming a
      value that was never immediately before it. That is F-33 reopened: a trail
      that reverts to something nobody saved.

      `updateMany` only because `update`'s `where` takes a unique field and this
      needs three ordinary columns in it. Narrowing it to
      `update({ where: { id } })` is not a simplification, it is removing the
      guard. The case that proves it is "refuses a save whose row moved
      underneath it" in `tests/ownerChurches.test.ts`, which forces the collision
      with a row lock; if you are reading this because that test is in your way,
      it is the thing you are about to break.

      Two operators editing DIFFERENT fields of the same church collide here too
      — the second one's claim names stale values for the field the first
      changed, so it gets the 409 even though the two edits would not have
      overwritten each other. That is deliberate. Merging them would mean writing
      a record whose `before` was assembled from two states, which is the thing
      this guard exists to prevent, and "someone else just changed this, look
      again" is a true sentence in that case.
    */
    const claimed = await tx.church.updateMany({
      where: {
        id: current.id,
        name: current.name,
        shortName: current.shortName,
        cityState: current.cityState,
      },
      /// The columns written are the columns recorded, by construction — see
      /// `describeChanges`.
      data: changes.after,
    });

    if (claimed.count === 0) {
      /// The sentence `approveOffering` already answers a lost claim with, with
      /// "offering" swapped for "church" — the one refusal this codebase has for
      /// "the row moved while you were working". Not a 404: the church exists
      /// and this operator may edit it, and telling them it is gone would send
      /// them looking for a church that is on the list in front of them.
      throw conflict(
        "This church changed while you were working. Review the latest version before continuing.",
      );
    }

    await tx.platformAuditEvent.create({
      data: {
        /*
          From the verified operator token and nothing else — never a body, a
          query or a header. `authenticateOwner` has already re-read this
          operator's row and their session, so `sub` names an account that was
          ACTIVE for this request and `sessionId` names the sign-in it came
          from.

          The session is recorded because F-33's own reproduction is a stolen
          token. Six months on, "Grace renamed the church" is not distinguishable
          from Grace's own work unless the row can be tied to the sign-in that
          was later revoked. It is a plain column, not a relation: a session row
          may be deleted or pruned and this record still has to stand.
        */
        operatorId: req.operator!.sub,
        sessionId: req.operator!.sessionId,
        churchId: current.id,
        action: "church.details_updated",
        entityType: "Church",
        entityId: current.id,
        summary: `Changed ${formatFieldList(changes.fields)}`,
        beforeValues: changes.before,
        afterValues: changes.after,
      },
    });

    /// Read back what was committed, rather than merging `changes.after` into
    /// the row this transaction started from. Same select as `readChurches` and
    /// `show`, and the DEC-15 boundary is the same in all three: if one of them
    /// ever widens past a status, widen none of them.
    return tx.church.findUniqueOrThrow({
      where: { id: current.id },
      include: { users: { select: { status: true } } },
    });
  });

  res.json({ data: presentChurch(church) });
}

/*
  What a PATCH may edit, and what each column is called in a sentence.

  `satisfies Record<EditableField, string>` is the tie that holds this file
  together: `EditableField` is `updateChurchSchema`'s own key set, so a field
  added to that schema fails to compile here until it is given a word, and the
  word is what the audit summary reads out. There is deliberately no
  `?? field` fallback — a missing entry used to degrade into "Changed the name
  and sundayServices", a raw column name in a sentence a person is meant to
  read months later. A compile error says it once, now, instead.
*/
type ChurchDetailsInput = z.infer<typeof updateChurchSchema>;
type EditableField = keyof ChurchDetailsInput;

const FIELD_WORDS = {
  name: "the name",
  shortName: "the short name",
  cityState: "the city",
} as const satisfies Record<EditableField, string>;

/*
  The fields this PATCH actually moves, before and after.

  A field the caller never mentioned is absent, and so is a field sent with the
  value already stored: `{ name: "Foursquare TBC" }` against a church already
  called that records nothing. Only what changed, which is what makes the record
  readable — a rename must not say the city changed too.

  `after` is what gets written as well as what gets recorded, so the two cannot
  describe different columns.
*/
function describeChanges(
  current: ChurchRow,
  input: ChurchDetailsInput,
): {
  fields: EditableField[];
  before: { [Field in EditableField]?: string | null };
  after: ChurchDetailsInput;
} {
  const fields: EditableField[] = [];
  const before: { [Field in EditableField]?: string | null } = {};
  const after: ChurchDetailsInput = {};

  /*
    Every editable field, by construction. The `-?` makes each key required, so
    this literal cannot be missing one: add a field to `updateChurchSchema` and
    this object stops compiling until it is listed here, which is what keeps the
    written columns and the recorded columns the same set.
  */
  const submitted: { [Field in EditableField]-?: ChurchDetailsInput[Field] } = {
    name: input.name,
    shortName: input.shortName,
    cityState: input.cityState,
  };

  /// `after`'s value type varies by key — `shortName` is clearable and the other
  /// two are not — so a write through a union-typed key needs this view of it.
  /// Only the assignment is widened; the returned type is not. It is also the
  /// one hole in this file's type guarantee: it would accept a `null` for `name`,
  /// which the schema forbids. Safe only because the loop below writes nothing
  /// but values out of `submitted`. Do not write to it from anywhere else.
  const writableAfter = after as Record<EditableField, string | null | undefined>;

  for (const [key, incoming] of Object.entries(submitted)) {
    const field = key as EditableField;
    if (incoming === undefined) continue;

    const stored = current[field];
    if (stored === incoming) continue;

    fields.push(field);
    before[field] = stored;
    writableAfter[field] = incoming;
  }

  return { fields, before, after };
}

/// "the name", "the name and the city", "the name, the short name and the city".
/// The words the owner's own dialog uses, so the summary reads as a sentence
/// about a church rather than as a list of column names.
function formatFieldList(fields: EditableField[]): string {
  const words = fields.map((field) => FIELD_WORDS[field]);
  if (words.length === 1) return words[0];

  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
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
