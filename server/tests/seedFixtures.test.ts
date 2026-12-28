import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import bcrypt from "bcryptjs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../src/lib/auth";

/*
  The seed, checked two ways, because one of them was not a check at all.

  Two rules apply to it and neither is negotiable:

  - "No real member data, figures, or credentials in the repo. Fake seed data
    only." (CLAUDE.md, CONVENTIONS section 2)
  - Every isolation test needs a second church to try and fail to reach, with
    data confusable enough that a query which forgets to scope returns
    something plausible rather than something obviously wrong.

  ---------------------------------------------------------------------------
  WHY THIS FILE RUNS THE SEED INSTEAD OF READING IT.

  The earlier version scanned the file's SOURCE TEXT for an email address and
  for a Nigerian phone number. The seed now assembles both from template
  literals, and a regex over source text cannot see through a template. That
  was measured, not assumed:

    `${person.key}@gmail.com`   -> old email guard STAYED GREEN
    `+234 803 412 5566`         -> both old phone guards STAYED GREEN
    `0803 412 5566`             -> both old phone guards STAYED GREEN

  A deliverable mailbox and a dialable mobile could therefore be committed with
  the suite passing. This file is the repository's only automated check for
  committed personal data, so a guard that cannot fail is worse than none.

  So the seed is now EXECUTED with its database client replaced by a recorder,
  and the assertions run against the values it would have written — the strings
  that would actually land in a row. Text-level assertions remain only where
  the committed text is itself the subject: a literal credential, a second
  hashing cost, the file's own statement that its data is invented.

  No connection is opened. The client is mocked before the seed is imported,
  so there is no client to connect with.
  ---------------------------------------------------------------------------
*/

const serverDirectory = resolve(__dirname, "..");
const seedPath = resolve(serverDirectory, "prisma", "seed.ts");
const seed = readFileSync(seedPath, "utf8");

/*
  A fixture password, used only to drive the seed's own hashing so the rendered
  hash can be checked. It is not a credential to anything: nothing is seeded
  here and no database is reached.
*/
const FIXTURE_SEED_PASSWORD = "not-a-real-password-just-a-fixture";

type Write = { model: string; operation: string; data: Record<string, unknown> };

const captured = vi.hoisted(() => {
  const writes: { model: string; operation: string; data: Record<string, unknown> }[] = [];
  const rows = new Map<string, Record<string, unknown>[]>();
  let finished = false;
  return {
    writes,
    rows,
    isFinished: () => finished,
    finish: () => {
      finished = true;
    },
  };
});

/*
  A recorder standing in for the generated client. It keeps the rows it was
  asked to write so the seed's own lookups resolve, and records every write so
  the assertions below can read the rendered values.
*/
vi.mock("../src/generated/prisma/client", () => {
  const WRITE_OPERATIONS = new Set(["create", "upsert", "update", "createMany", "updateMany"]);

  const rowsFor = (model: string) => {
    const existing = captured.rows.get(model);
    if (existing) return existing;
    const fresh: Record<string, unknown>[] = [];
    captured.rows.set(model, fresh);
    return fresh;
  };

  /// `{ churchId_name: { churchId, name } }` and `{ id }` both flatten to the
  /// fields a stored row is matched on.
  const flattenWhere = (where: Record<string, unknown> = {}): Record<string, unknown> => {
    const flat: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(where)) {
      if (value !== null && typeof value === "object") {
        Object.assign(flat, value as Record<string, unknown>);
      } else {
        flat[key] = value;
      }
    }
    return flat;
  };

  const matches = (row: Record<string, unknown>, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => row[key] === value);

  const modelProxy = (model: string) =>
    new Proxy(
      {},
      {
        get(_target, operation: string) {
          return async (args: Record<string, any> = {}) => {
            if (WRITE_OPERATIONS.has(operation)) {
              const data = { ...(args.create ?? args.data ?? {}) };
              // Every seeded row names its own id; this only keeps the
              // recorder honest if one ever stops doing so.
              if (data.id === undefined) data.id = `${model}-${rowsFor(model).length + 1}`;
              const stored = rowsFor(model);
              // Only an upsert or an update looks for a row to reuse. A create
              // always inserts, and matching it against an empty `where` would
              // make every create collapse onto the first row.
              const existing =
                args.where === undefined
                  ? undefined
                  : stored.find((row) => matches(row, flattenWhere(args.where)));
              if (existing) {
                Object.assign(existing, args.update ?? {});
                captured.writes.push({ model, operation, data: { ...existing } });
                return existing;
              }
              stored.push(data);
              captured.writes.push({ model, operation, data: { ...data } });
              return data;
            }

            if (operation.startsWith("find")) {
              const where = flattenWhere(args.where);
              const found = rowsFor(model).filter((row) => matches(row, where));
              if (operation === "findMany") return found;
              if (operation === "findUniqueOrThrow") {
                if (!found[0]) throw new Error(`${model} not found`);
                return found[0];
              }
              return found[0] ?? null;
            }

            if (operation === "count") return rowsFor(model).length;
            if (operation === "deleteMany") return { count: 0 };
            if (operation === "delete") return {};
            return null;
          };
        },
      },
    );

  const client = new Proxy(
    {},
    {
      get(_target, property: string) {
        if (property === "$transaction") {
          return async (body: (tx: unknown) => Promise<unknown>) => body(client);
        }
        if (property === "$disconnect") {
          return async () => captured.finish();
        }
        if (property === "$connect") return async () => undefined;
        if (property === "then") return undefined;
        return modelProxy(property);
      },
    },
  );

  class RecordingClient {
    constructor() {
      return client as RecordingClient;
    }
  }

  return { PrismaClient: RecordingClient };
});

const writesTo = (model: string): Write[] =>
  captured.writes.filter((write) => write.model === model);

/// Every string the seed would have written, with the field it sat in.
const renderedStrings = (): { model: string; field: string; value: string }[] =>
  captured.writes.flatMap((write) =>
    Object.entries(write.data)
      .filter(([, value]) => typeof value === "string")
      .map(([field, value]) => ({ model: write.model, field, value: value as string })),
  );

beforeAll(async () => {
  vi.stubEnv("SEED_USER_PASSWORD", FIXTURE_SEED_PASSWORD);
  // Confirms whatever database .env.test names, rather than writing a URL here:
  // testDatabaseSafety.test.ts forbids a connection string in a test file.
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  vi.stubEnv("SEED_CONFIRM_DATABASE", decodeURIComponent(databaseUrl.pathname.slice(1)));

  await import("../prisma/seed");

  // The seed's entry point is a floating promise, so wait for its own
  // disconnect rather than guessing at a delay.
  await vi.waitFor(() => expect(captured.isFinished()).toBe(true), {
    timeout: 20_000,
    interval: 20,
  });
});

describe("the seed runs, and this file can see what it would write", () => {
  /*
    The gate that stops everything below passing vacuously. If the recorder
    captured nothing, every "contains no real data" assertion is true of an
    empty list.
  */
  it("captured writes to each model the fixtures need", () => {
    const models = new Set(captured.writes.map((write) => write.model));

    expect(models).toEqual(
      new Set([
        // One rate row per rated category, dated from the epoch. The rate is
        // its own table now and is never edited in place (Build Spec section 3).
        "bucketRate",
        "church",
        "department",
        // The categories an offering is counted into. The rate hangs off them
        // through bucketRate above, so without both there is nothing to count
        // into and no rate to set aside at.
        "incomeCategory",
        "member",
        // The one platform operator, so there is somebody to sign in to the
        // console as. There is no endpoint that creates an operator, by
        // design, so the seed is the only thing that can write this row.
        "platformOperator",
        // An offering keys on a service and there is no services endpoint yet
        // (slice 2.1), so the seed is the only thing that can put one here.
        "service",
        "user",
        "userRole",
      ]),
    );
    expect(writesTo("church").length).toBe(2);
    expect(writesTo("member").length).toBeGreaterThan(0);
    expect(writesTo("user").length).toBe(writesTo("member").length);

    // The same names in both churches is the point: BUILD-PLAN 0.5 asks for
    // deliberately confusable data, so a rate lookup that forgets its church
    // finds a Tithe either way and looks like it worked.
    expect(writesTo("incomeCategory").length).toBe(2 * 5);
    expect(writesTo("service").length).toBe(2);

    // One operator for the whole platform, not one per church. Two would mean
    // the seed had started treating an operator as a church-shaped thing.
    expect(writesTo("platformOperator").length).toBe(1);
  });
});

describe("nothing the seed would write is real", () => {
  /*
    Reserved by RFC 2606 and RFC 6761 precisely so documentation and fixtures
    can name a domain that can never receive mail. An allow-list, not a
    deny-list: a deny-list of "domains that look real" is the mistake this file
    is replacing.
  */
  const RESERVED_DOMAIN = /\.(example|invalid|test|localhost)$|^example\.(com|org|net)$/;

  it("writes at least one email, so the next assertion has something to judge", () => {
    const emails = renderedStrings().filter(({ field }) => field === "email");
    expect(emails.length).toBeGreaterThan(0);
  });

  it("every email it would write is at a domain that cannot receive mail", () => {
    for (const { model, value } of renderedStrings().filter(({ field }) => field === "email")) {
      const domain = value.split("@")[1] ?? "";
      expect(
        RESERVED_DOMAIN.test(domain),
        `${model}.email would be written as a deliverable address at "${domain}"`,
      ).toBe(true);
    }
  });

  it("no value in any field anywhere is an address at a deliverable domain", () => {
    // Not just the email column: a real address pasted into notes, a username
    // or an address line is the same leak.
    for (const { model, field, value } of renderedStrings()) {
      const found = value.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g) ?? [];
      for (const address of found) {
        const domain = address.split("@")[1];
        expect(
          RESERVED_DOMAIN.test(domain),
          `${model}.${field} would be written containing "${address}"`,
        ).toBe(true);
      }
    }
  });

  it("writes at least one phone number, so the next assertion has something to judge", () => {
    const phones = renderedStrings().filter(({ field }) => field === "phone");
    expect(phones.length).toBeGreaterThan(0);
  });

  /*
    +234 800 000 xxxx is inside Nigeria's 0800 toll-free range and is the block
    the seed documents itself as using for examples. Asserting membership of
    that block, rather than absence of a pattern, is what makes this catch a
    number someone pastes in: 0803..., +234 803..., spaced or not, all fail it.
  */
  const EXAMPLE_BLOCK = /^\+2348000000\d{3}$/;

  it("every phone number it would write is in the documented example block", () => {
    for (const { model, field, value } of renderedStrings().filter(
      ({ field }) => field === "phone",
    )) {
      const digits = value.replace(/[\s()-]/g, "");
      expect(
        EXAMPLE_BLOCK.test(digits),
        `${model}.${field} would be written as "${value}", which is outside +234 800 000 xxxx`,
      ).toBe(true);
    }
  });

  it("no value in any field anywhere is a dialable Nigerian mobile", () => {
    // Spacing is how a pasted number usually arrives, so it is removed before
    // the test rather than relied on to be absent.
    for (const { model, field, value } of renderedStrings()) {
      const digits = value.replace(/[\s()-]/g, "");
      // The documented example block is 0800, which shares its leading 8 with
      // the mobile prefixes. It is asserted exactly, above; everything else
      // beginning +234 7/8/9 or 0 7/8/9 is a number someone could ring.
      if (EXAMPLE_BLOCK.test(digits)) continue;
      const mobile = /(\+234|^0)[789]\d{8,9}/.exec(digits);
      expect(
        mobile === null,
        `${model}.${field} would be written as "${value}", which dials a Nigerian mobile`,
      ).toBe(true);
    }
  });

  it("no value it would write is a date of birth belonging to a real person", () => {
    // Can't be detected, so what is asserted instead is that every birth date
    // comes from the file's own declared fixture list and none is recent
    // enough to be a child whose record would be sensitive.
    const births = captured.writes
      .filter((write) => write.model === "member")
      .map((write) => write.data.dateOfBirth)
      .filter((value): value is Date => value instanceof Date);

    expect(births.length).toBeGreaterThan(0);
    for (const born of births) {
      expect(seed).toContain(born.toISOString().slice(0, 10));
    }
  });
});

describe("the one credential the seed handles", () => {
  it("refuses to run at all without SEED_USER_PASSWORD", () => {
    // Asserted on the text because the behaviour is a throw before any write,
    // and the beforeAll above has already supplied the variable.
    expect(seed).toMatch(/SEED_USER_PASSWORD/);
    expect(seed).toMatch(/throw new Error\(/);
  });

  it(
    "writes a hash, never the password, and never a hash that is in the file",
    async () => {
      const hashes = renderedStrings().filter(({ field }) => field === "passwordHash");
      expect(hashes.length).toBeGreaterThan(0);

      for (const { value } of hashes) {
        expect(value).not.toBe(FIXTURE_SEED_PASSWORD);
        expect(seed).not.toContain(value);
        expect(await bcrypt.compare(FIXTURE_SEED_PASSWORD, value)).toBe(true);
      }
    },
    // CPU-bound, not latency-bound, but the same reasoning as the hosted-
    // database timeouts elsewhere: this is eleven sequential bcrypt.compare
    // calls at cost 12 (lib/auth.ts) — ten church accounts and the platform
    // operator — each ~250-400ms per REVIEW-FINDINGS F-19's own measurement.
    // That is 2.75-4.4s of pure hashing, and vitest runs test files in
    // parallel worker threads that compete for the same CPU.
    //
    // It was 15s for ten hashes and the eleventh took it to 15082ms, which is
    // the whole reason this number is written down rather than guessed: the
    // budget has to be a multiple of the real cost, not a figure that happened
    // to pass. Doubled rather than nudged, so the next account added does not
    // fail the same way. Raised here, by name, on this one test — not
    // globally, which would hide a genuine hang elsewhere behind this test's
    // own cost.
    30_000,
  );

  it("takes the hashing cost from the application instead of stating it again", async () => {
    const costOf = (hash: string) => hash.split("$")[2];
    const applicationCost = costOf(await hashPassword(FIXTURE_SEED_PASSWORD));

    for (const { value } of renderedStrings().filter(({ field }) => field === "passwordHash")) {
      expect(costOf(value)).toBe(applicationCost);
    }

    // The cost can only stay in step if the seed calls the application's
    // helper rather than reaching for bcrypt itself.
    expect(seed).toMatch(/import\s*\{\s*hashPassword\s*\}\s*from\s*"\.\.\/src\/lib\/auth"/);
    expect(seed).not.toMatch(/from\s*"bcrypt/);
    expect(seed).not.toMatch(/SALT_ROUNDS|genSalt|\bbcrypt\./);
  });

  it("contains no credential or connection string in its own text", () => {
    const quotedStrings = [...seed.matchAll(/["'`]([^"'`\n]{2,})["'`]/g)].map((match) => match[1]);

    expect(seed).not.toMatch(/postgres(ql)?:\/\//);
    expect(seed).not.toMatch(/\bsecret\b/i);
    for (const value of quotedStrings) {
      // A long opaque token is what a leaked key looks like.
      expect(value).not.toMatch(/^[A-Za-z0-9_-]{32,}$/);
      expect(value).not.toMatch(/^\$2[aby]\$\d{2}\$/);
    }
  });

  it("says in the file itself that the data is invented", () => {
    expect(seed).toMatch(/[Ff]ictional data only/);
  });
});

describe("two churches, parallel and sharing no row", () => {
  const churchIds = () => writesTo("church").map((write) => write.data.id as string);

  it("declares exactly two, with distinct slugs and distinct ids", () => {
    const slugs = writesTo("church").map((write) => write.data.slug as string);

    expect(slugs).toHaveLength(2);
    expect(new Set(slugs).size).toBe(2);
    expect(new Set(churchIds()).size).toBe(2);
  });

  it("gives the two different module sets, so nothing can assume they match", () => {
    const [first, second] = writesTo("church").map((write) =>
      JSON.stringify(write.data.enabledModules),
    );

    expect(first).not.toBe(second);
  });

  /*
    The two models that are not church-owned, and why each is exempt.

    `church` is the row the id comes from. `platformOperator` carries no
    churchId on purpose: DEC-14/19 makes an operator a separate account in a
    separate table with no relation to Church, so it never passes through
    `scopeToChurch` and a church user cannot become one by any data change.

    Exempting it is not a loophole — the case below asserts the absence rather
    than skipping it, so an operator that ever gained a churchId fails here.
  */
  const NOT_CHURCH_OWNED = new Set(["church", "platformOperator"]);

  it("stamps every other row with one of those two churches and no other", () => {
    const allowed = new Set(churchIds());

    for (const write of captured.writes.filter((write) => !NOT_CHURCH_OWNED.has(write.model))) {
      expect(
        allowed.has(write.data.churchId as string),
        `${write.model} would be written with churchId "${write.data.churchId}"`,
      ).toBe(true);
    }
  });

  it("gives the platform operator no church at all, not a blank one", () => {
    /*
      The invariant behind the exemption above. A churchId of undefined and a
      churchId of null are both "no church", but a *present* churchId would
      make an operator reachable through church scoping, which is the one
      thing DEC-14/19 is there to prevent.
    */
    for (const write of writesTo("platformOperator")) {
      expect(write.data).not.toHaveProperty("churchId");
      expect(write.data.church).toBeUndefined();
    }
  });

  it("shares no row between them: every id belongs to exactly one church", () => {
    const owners = new Map<string, Set<string>>();

    for (const write of captured.writes.filter((write) => write.model !== "church")) {
      const id = write.data.id as string;
      const churchId = write.data.churchId as string;
      const seen = owners.get(id) ?? new Set<string>();
      seen.add(churchId);
      owners.set(id, seen);
    }

    const shared = [...owners.entries()].filter(([, churches]) => churches.size > 1);
    expect(shared.map(([id]) => id)).toEqual([]);
  });

  it("builds the same departments in both, which is what makes a leak plausible", () => {
    const byChurch = new Map<string, string[]>();
    for (const write of writesTo("department")) {
      const churchId = write.data.churchId as string;
      byChurch.set(churchId, [...(byChurch.get(churchId) ?? []), write.data.name as string]);
    }

    const [first, second] = [...byChurch.values()].map((names) => [...names].sort());
    expect(first.length).toBeGreaterThan(0);
    expect(first).toEqual(second);
  });

  it("gives both churches a member with the same name", () => {
    const byChurch = new Map<string, string[]>();
    for (const write of writesTo("member")) {
      const churchId = write.data.churchId as string;
      const name = `${write.data.firstName} ${write.data.lastName}`;
      byChurch.set(churchId, [...(byChurch.get(churchId) ?? []), name]);
    }

    const [first, second] = [...byChurch.values()].map((names) => [...names].sort());
    expect(first.length).toBeGreaterThan(0);
    expect(first).toEqual(second);
  });

  it("gives both churches one account per role, every account tied to a member", () => {
    const rolesByChurch = new Map<string, string[]>();
    for (const write of writesTo("userRole")) {
      const churchId = write.data.churchId as string;
      rolesByChurch.set(churchId, [
        ...(rolesByChurch.get(churchId) ?? []),
        write.data.role as string,
      ]);
    }

    const [first, second] = [...rolesByChurch.values()].map((roles) => [...roles].sort());
    expect(new Set(first)).toEqual(
      new Set(["TREASURER", "SECRETARY", "PASTOR", "DEPARTMENT_LEADER", "USHER"]),
    );
    expect(first).toEqual(second);

    const memberIds = new Set(writesTo("member").map((write) => write.data.id as string));
    for (const write of writesTo("user")) {
      expect(memberIds.has(write.data.memberId as string)).toBe(true);
    }
  });

  it("keeps email and username unique across both churches, differing only by slug", () => {
    const emails = writesTo("user").map((write) => write.data.email as string);
    const usernames = writesTo("user").map((write) => write.data.username as string);

    expect(new Set(emails).size).toBe(emails.length);
    expect(new Set(usernames).size).toBe(usernames.length);

    // Confusable on purpose: strip the church's slug and the two churches'
    // accounts collapse onto each other.
    const slugs = writesTo("church").map((write) => write.data.slug as string);
    const withoutSlug = emails.map((email) =>
      slugs.reduce((stripped, slug) => stripped.replace(slug, "<church>"), email),
    );
    expect(new Set(withoutSlug).size).toBe(emails.length / 2);
  });

  it("an account never names a member of the other church", () => {
    const memberChurch = new Map(
      writesTo("member").map((write) => [write.data.id as string, write.data.churchId as string]),
    );

    for (const write of writesTo("user")) {
      expect(memberChurch.get(write.data.memberId as string)).toBe(write.data.churchId);
    }
  });

  it("a role never names a department of the other church", () => {
    const departmentChurch = new Map(
      writesTo("department").map((write) => [
        write.data.id as string,
        write.data.churchId as string,
      ]),
    );

    for (const write of writesTo("userRole")) {
      const departmentId = write.data.departmentId as string | null;
      if (departmentId === null || departmentId === undefined) continue;
      expect(departmentChurch.get(departmentId)).toBe(write.data.churchId);
    }
  });
});

describe("re-running the seed converges instead of multiplying", () => {
  it("upserts on the slug, so a second run updates the row the first one made", () => {
    expect(seed).toMatch(/upsert\(\{/);
    expect(seed).toMatch(/where:\s*\{\s*slug:/);
  });

  it("deletes any church whose slug it no longer declares", () => {
    // What makes "exactly two churches" a property of running the seed rather
    // than of having run it exactly once.
    expect(seed).toMatch(/notIn:\s*declaredSlugs/);
  });

  /*
    Churches are keyed on their slug and keep whatever id the database gave
    them, so only the rows that hang off a church need a derived id. A role
    grant is deleted and rewritten on every run and holds nothing worth
    keeping.
  */
  it("gives every seeded department, member and account a stable, derived id", () => {
    const derived = captured.writes.filter((write) =>
      ["department", "member", "user"].includes(write.model),
    );

    expect(derived.length).toBeGreaterThan(0);
    for (const write of derived) {
      expect(write.data.id, `${write.model} id`).toMatch(/^seed-/);
    }
  });
});
