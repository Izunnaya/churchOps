import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/*
  Which database a test run is pointed at, proved rather than assumed.

  The rule: a test run reads .env.test and never .env. The suites truncate what
  they are given, and .env is the development database — a live hosted Postgres
  — so a silent fallback would delete somebody's work with nothing to say it
  had.

  ---------------------------------------------------------------------------
  NOTHING IN THIS FILE MAY PRINT A CONNECTION STRING.

  An earlier version compared URLs with `toBe`. vitest prints both sides of a
  failed assertion, so the first time the assertion flipped the live Neon
  string — password included — went into a terminal and then into a report.
  Asserting a value you never meant to reveal is safe only while it passes,
  which is the one state you cannot rely on in a test.

  So every comparison below is on a SHA-256 digest or on a boolean. A digest
  distinguishes two strings without carrying either, and a boolean carries
  nothing at all. The raw values never enter an `expect`, a message, or a
  variable that an assertion can reach.
  ---------------------------------------------------------------------------

  This file reads configuration and the process environment. It opens no
  connection.
*/

const serverDirectory = resolve(__dirname, "..");
const developmentEnvPath = resolve(serverDirectory, ".env");
const testEnvPath = resolve(serverDirectory, ".env.test");

/// The only form a secret is allowed to take anywhere in this file.
const digest = (value: string | undefined): string =>
  value === undefined ? "absent" : createHash("sha256").update(value).digest("hex");

const readUrlFrom = (path: string): string | undefined => {
  if (!existsSync(path)) return undefined;
  const match = /^DATABASE_URL=(.*)$/m.exec(readFileSync(path, "utf8"));
  return match?.[1].trim().replace(/^["']|["']$/g, "");
};

/// Host and port only — never the user, password or database name. Still only
/// ever compared as a digest.
const hostOf = (url: string | undefined): string | undefined =>
  url === undefined ? undefined : /@([^/?]+)/.exec(url)?.[1];

const developmentUrlDigest = digest(readUrlFrom(developmentEnvPath));
const testUrlDigest = digest(readUrlFrom(testEnvPath));
const developmentHostDigest = digest(hostOf(readUrlFrom(developmentEnvPath)));
const testHostDigest = digest(hostOf(readUrlFrom(testEnvPath)));

/*
  Booleans computed outside any assertion, so the string they describe is never
  in scope where vitest could print it.
*/
const developmentUrlExists = readUrlFrom(developmentEnvPath) !== undefined;
const testUrlExists = readUrlFrom(testEnvPath) !== undefined;

/*
  The database NAME only — the path segment after the host, with any query
  string dropped. Not a credential on its own, but it is still only ever
  compared as a digest or as a boolean, to keep this file's one rule intact.
*/
const databaseNameOf = (url: string | undefined): string | undefined =>
  url === undefined ? undefined : /\/([^/?]+)(?:\?|$)/.exec(url.replace(/^[a-z]+:\/\//, ""))?.[1];

const developmentDatabaseNameDigest = digest(databaseNameOf(readUrlFrom(developmentEnvPath)));
const testDatabaseNameDigest = digest(databaseNameOf(readUrlFrom(testEnvPath)));

/*
  A boolean, computed out here so the name itself is never in scope where an
  assertion could print it. "Looks like a test database" is deliberately loose:
  any name carrying "test" passes, and the point is that the name ANNOUNCES
  what the suite is allowed to do to it.
*/
const testDatabaseNameSaysTest = /test/i.test(databaseNameOf(readUrlFrom(testEnvPath)) ?? "");

describe("the environment a test run gets", () => {
  it("runs as NODE_ENV=test", () => {
    expect(process.env.NODE_ENV).toBe("test");
  });

  it("has a .env.test to read", () => {
    expect(existsSync(testEnvPath)).toBe(true);
    expect(testUrlExists).toBe(true);
  });

  it("has a .env that is a different database from it", () => {
    /*
      If these were ever the same file or the same URL, every assertion below
      would pass while proving nothing.

      The comparison is on the database NAME, not on the host. It used to be
      on the host, and that was asserting the wrong thing: the test database is
      now a separate database on the same Neon endpoint as development, which
      is a real separation, while the host strings happen to differ only
      because development uses the `-pooler` form and a test run must not.
      Two databases on one host are genuinely separate; one database reached
      through two hosts is not. The name is what decides which rows the suite
      is about to truncate.
    */
    expect(developmentUrlExists).toBe(true);
    expect(testUrlDigest).not.toBe(developmentUrlDigest);
    expect(testDatabaseNameDigest).not.toBe(developmentDatabaseNameDigest);
    expect(testDatabaseNameDigest).not.toBe("absent");
  });

  it("is named as a test database, because the suite truncates what it finds", () => {
    /*
      Narrowed from "the test database is local, so a run cannot reach the
      hosted one", which was true when .env.test pointed at localhost:5432 and
      is deliberately false now — Michael approved a hosted `churchops_test`
      on the development endpoint, because this machine has neither Postgres
      nor Docker and the two-church isolation suite cannot run without a
      database.

      "Local" was never the safety property. The property is that the suite is
      pointed at something it is allowed to empty, and the strongest cheap
      signal of that is a name which says so. `neondb` would fail this;
      `churchops_test` passes. It is not a substitute for the digest
      comparison above — it is the second lock, for the case where someone
      creates a second development database and the digests differ for a
      reason that has nothing to do with safety.
    */
    expect(testDatabaseNameSaysTest).toBe(true);
  });

  /*
    The one that matters. `src/lib/env.ts` must resolve DATABASE_URL from
    .env.test under NODE_ENV=test, and must not fall back to .env.
  */
  it("resolves DATABASE_URL from .env.test, not from .env", async () => {
    await import("../src/lib/env");

    const resolvedDigest = digest(process.env.DATABASE_URL);

    expect(resolvedDigest).toBe(testUrlDigest);
    expect(resolvedDigest).not.toBe(developmentUrlDigest);
  });

  /*
    RETIRED: "no test file in this package opens a database connection yet".

    Its own comment said "It stops being true the moment a router is mounted",
    and three routers are mounted. tests/offeringsChurchIsolation.test.ts
    imports src/lib/prisma deliberately: the two-church isolation proof Build
    Spec 16.12 requires cannot be written without a database. Keeping the
    assertion would have meant deleting that suite, and keeping it green would
    have meant it was not checking anything.

    What it was really protecting survives in the two cases below. The risk was
    never "a test connects" — it was "a test reaches a database WITHOUT going
    through the one code path that enforces .env.test". That path is
    src/lib/prisma, which imports ./env, which throws unless .env.test exists
    and never falls back to .env. So the live rules are: go through that
    module, and do not build a client or a URL of your own.
  */
  /*
    Every TypeScript file in this directory, not only the suites.

    It was `.test.ts` until 2026-12-28, when `sessionFixtures.ts` became the
    first shared fixture helper that touches the database. A helper can build
    its own client or carry a URL exactly as a suite can, and the guard that
    exists to catch that must not stop at a filename pattern.
  */
  const testFiles = readdirSync(__dirname).filter(
    // This file names the module and the URL scheme in prose; it is the
    // checker, not a subject.
    (name) => name.endsWith(".ts") && name !== "testDatabaseSafety.test.ts",
  );
  const sourceOf = (name: string) => readFileSync(resolve(__dirname, name), "utf8");

  it("no test file builds its own database client", () => {
    /*
      `new PrismaClient()` in a test would read whatever DATABASE_URL happened
      to be in the environment and would bypass src/lib/env entirely — which
      is exactly how a suite ends up truncating the development database with
      nothing to say it had. Every test that needs the database imports the one
      shared client.
    */
    const buildingOwnClient = testFiles.filter((name) => /new\s+PrismaClient/.test(sourceOf(name)));

    expect(buildingOwnClient).toEqual([]);
  });

  it("no test file carries a connection string or loads .env itself", () => {
    /*
      A hard-coded URL, or a `dotenv.config` pointing at a path of its own
      choosing, would both route around the guard above. Neither may appear in
      a test file — and a literal connection string in a test file would also
      be a committed credential, which CLAUDE.md forbids outright.
    */
    const reachingRoundTheGuard = testFiles.filter((name) => {
      const source = sourceOf(name);
      return (
        /*
          The scheme must be followed by an actual host for this to be a URL.
          tests/errorHandlerEnvironments.test.ts holds the bare string
          "postgresql://" in the list of fragments it asserts must NEVER reach
          a caller — naming the scheme is how that file does its job, and a
          crude search for the scheme flagged it. Measured: that file was the
          only match before this was tightened.
        */
        /postgres(?:ql)?:\/\/[^"'`\s,)]/.test(source) ||
        /dotenv/.test(source) ||
        /process\.env\.DATABASE_URL\s*=/.test(source)
      );
    });

    expect(reachingRoundTheGuard).toEqual([]);
  });

  it("names the test files that do open a connection, so adding one is deliberate", () => {
    /*
      An allow-list, not a ban. A new database-backed suite is a normal thing
      to write; doing it by accident is not. This fails when a file starts
      importing the client, so the diff that adds it also has to say so here —
      and whoever reviews that diff is told, rather than having to notice.
    */
    const connecting = testFiles
      .filter((name) => /^\s*import[^;]*lib\/prisma/m.test(sourceOf(name)))
      .sort();

    expect(connecting).toEqual([
      "incomeCategoryDuplicateNames.test.ts",
      "offeringsChurchIsolation.test.ts",
      "ownerAuth.test.ts",
      "ownerChurches.test.ts",
      /// Not a suite: the shared helper that creates the `Session` and
      /// `PlatformOperatorSession` rows a token names (CONVENTIONS section 6).
      "sessionFixtures.ts",
      /// Added 2026-12-28 with the session claim: the session a token names is a
      /// real row, so proving a signed-out one is refused needs a database.
      "sessionRevocation.test.ts",
    ]);
  });
});

describe("what is committable", () => {
  it("both .example files carry keys with no values", () => {
    for (const example of [".env.example", ".env.test.example"]) {
      const contents = readFileSync(resolve(serverDirectory, example), "utf8");

      const assignments = contents
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("#"));

      expect(assignments.length).toBeGreaterThan(0);

      // The KEY is safe to name in a failure; whatever follows `=` is not, so
      // the assertion is on a boolean and the message carries the key alone.
      for (const assignment of assignments) {
        const key = assignment.split("=")[0];
        const isKeyOnly = /^[A-Z0-9_]+=$/.test(assignment);
        expect(isKeyOnly, `${example}: ${key} has a value next to it`).toBe(true);
      }
    }
  });

  it("neither .example file names a real host or credential", () => {
    // Compared as digests of the lines, never by printing either side.
    const developmentHost = hostOf(readUrlFrom(developmentEnvPath));
    const testHost = hostOf(readUrlFrom(testEnvPath));

    for (const example of [".env.example", ".env.test.example"]) {
      const contents = readFileSync(resolve(serverDirectory, example), "utf8");

      const namesDevelopmentHost =
        developmentHost !== undefined && contents.includes(developmentHost);
      const namesTestHost = testHost !== undefined && contents.includes(testHost);

      expect(namesDevelopmentHost, `${example} names the development host`).toBe(false);
      expect(namesTestHost, `${example} names the test host`).toBe(false);
    }
  });

  it("no .env file is reachable by git", () => {
    const ignored = readFileSync(resolve(serverDirectory, ".gitignore"), "utf8");

    expect(ignored).toMatch(/^\.env$/m);
    expect(ignored).toMatch(/^\.env\.\*$/m);
    expect(ignored).toMatch(/^!\.env\.example$/m);
    expect(ignored).toMatch(/^!\.env\.test\.example$/m);
  });
});

/*
  The guard itself — env.ts throwing when .env.test is absent — is NOT exercised
  here. Doing so means moving the engineer's own gitignored .env.test out of the
  way mid-run, and a crash between the move and the restore destroys a local
  file this suite had no business touching. Reported as unverified rather than
  risked.
*/
