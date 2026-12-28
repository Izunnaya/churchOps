import { describe, expect, it } from "vitest";
import {
  presentOffering,
  type OfferingWithRelations,
} from "../src/controllers/OfferingController";

/*
  Who an offering names, now that a name is composed rather than stored.

  This slice removed `User.fullName`. Every actor on an offering — who
  recorded it, who finalized it, who approved it, who recorded each revision,
  who wrote each comment — is now read through the account's Member record and
  put back together by `presentPerson`. That function has two branches and the
  existing fixtures only ever exercised one: every actor in
  frontend/tests/presentOfferingWire.test.ts is `null` and its `comments` is
  empty, so `${firstName} ${lastName}` had never run.

  ---------------------------------------------------------------------------
  THIS OPENS NO DATABASE CONNECTION, AND CANNOT OPEN ONE BY ACCIDENT.

  Importing the service constructs the shared Prisma client, which connects
  lazily and is never asked for anything here: a FINALIZED offering takes the
  frozen-rate branch, which reads each rate off the category row instead of
  querying the rate table. The fixtures below are therefore passed straight to
  the real function with nothing mocked.

  If that ever stopped being true the failure would be loud rather than quiet.
  Under NODE_ENV=test the client resolves DATABASE_URL from .env.test, which
  points at a local database that is not running, so a query would raise a
  connection error rather than silently reach anything.
  ---------------------------------------------------------------------------

  Invented people, invented figures.
*/

type Actor = { id: string; member: { firstName: string; lastName: string } };

const actor = (id: string, firstName: string, lastName: string): Actor => ({
  id,
  member: { firstName, lastName },
});

const offeringNaming = (actors: {
  recordedBy?: Actor | null;
  finalizedBy?: Actor | null;
  approvedBy?: Actor | null;
  revisionRecordedBy?: Actor | null;
  commentAuthor?: Actor | null;
}) =>
  ({
    id: "offering-1",
    churchId: "church-a",
    status: "FINALIZED",
    notes: null,
    service: {
      id: "service-1",
      name: "Sunday First Service",
      kind: "SUNDAY_FIRST",
      heldOn: new Date("2026-03-01T08:00:00.000Z"),
    },
    categories: [
      {
        id: "category-tithe",
        // The category is a reference; the name comes off the related row.
        incomeCategoryId: "cat-tithe",
        incomeCategory: { id: "cat-tithe", name: "Tithe" },
        isCash: true,
        transferAmountKobo: null,
        bucketRateSnapshot: "10",
        denominations: [{ denomination: 1000, quantity: 3 }],
      },
    ],
    revisions:
      actors.revisionRecordedBy === undefined
        ? []
        : [
            {
              id: "revision-1",
              reason: "A transfer arrived after the count was closed.",
              incomeCategoryId: "cat-tithe",
              incomeCategory: { id: "cat-tithe", name: "Tithe" },
              receivedAs: "TRANSFER",
              deltaAmountKobo: 50_000,
              originalTotalKobo: 300_000,
              revisedTotalKobo: 350_000,
              recordedAt: new Date("2026-03-03T10:00:00.000Z"),
              recordedBy: actors.revisionRecordedBy,
            },
          ],
    comments:
      actors.commentAuthor === undefined
        ? []
        : [
            {
              id: "comment-1",
              body: "Please confirm the transfer reference.",
              author: actors.commentAuthor,
              createdAt: new Date("2026-03-04T10:00:00.000Z"),
              readAt: null,
            },
          ],
    recordedBy: actors.recordedBy ?? null,
    finalizedBy: actors.finalizedBy ?? null,
    finalizedAt: new Date("2026-03-01T11:00:00.000Z"),
    approvedBy: actors.approvedBy ?? null,
    approvedAt: new Date("2026-03-02T11:00:00.000Z"),
    createdAt: new Date("2026-03-01T09:00:00.000Z"),
    updatedAt: new Date("2026-03-01T11:00:00.000Z"),
  }) as unknown as OfferingWithRelations;

describe("an offering that names somebody", () => {
  it("composes the name from the member record, in every actor position", async () => {
    const presented = await presentOffering(
      offeringNaming({
        recordedBy: actor("user-treasurer", "Grace", "Adeyemi"),
        finalizedBy: actor("user-treasurer", "Grace", "Adeyemi"),
        approvedBy: actor("user-pastor", "Samuel", "Eze"),
        revisionRecordedBy: actor("user-treasurer", "Grace", "Adeyemi"),
        commentAuthor: actor("user-pastor", "Samuel", "Eze"),
      }),
      { showBucketRates: true },
    );

    expect(presented.recordedBy).toEqual({ id: "user-treasurer", fullName: "Grace Adeyemi" });
    expect(presented.finalizedBy).toEqual({ id: "user-treasurer", fullName: "Grace Adeyemi" });
    expect(presented.approvedBy).toEqual({ id: "user-pastor", fullName: "Samuel Eze" });
    expect(presented.revisions[0]!.recordedBy).toEqual({
      id: "user-treasurer",
      fullName: "Grace Adeyemi",
    });
    expect(presented.comments[0]!.author).toEqual({ id: "user-pastor", fullName: "Samuel Eze" });
  });

  it("puts exactly two keys on a person and nothing else from the member record", async () => {
    /*
      The point of this one. A name now comes from Member, which also carries
      phone, email, address, date of birth and sex. The response must have
      gained none of them.
    */
    const presented = await presentOffering(
      offeringNaming({
        recordedBy: actor("user-treasurer", "Grace", "Adeyemi"),
        approvedBy: actor("user-pastor", "Samuel", "Eze"),
        revisionRecordedBy: actor("user-treasurer", "Grace", "Adeyemi"),
        commentAuthor: actor("user-pastor", "Samuel", "Eze"),
      }),
      { showBucketRates: true },
    );

    for (const person of [
      presented.recordedBy,
      presented.approvedBy,
      presented.revisions[0]!.recordedBy,
      presented.comments[0]!.author,
    ]) {
      expect(Object.keys(person!)).toEqual(["id", "fullName"]);
    }
  });

  it("never exposes a member id, a church id or any contact detail", async () => {
    const presented = await presentOffering(
      offeringNaming({
        recordedBy: actor("user-treasurer", "Grace", "Adeyemi"),
        commentAuthor: actor("user-pastor", "Samuel", "Eze"),
      }),
      { showBucketRates: true },
    );

    const wire = JSON.stringify(presented);

    for (const forbidden of [
      "member",
      "memberId",
      "churchId",
      "phone",
      "email",
      "dateOfBirth",
      "address",
      "passwordHash",
      "username",
    ]) {
      expect(wire, `the offering response carries "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("names that are not two tidy words", () => {
  /*
    `Member.lastName` is not required to be a useful word. One name, a name
    typed with a trailing space, a name imported from a spreadsheet cell with
    padding — all of them reach this code, and `${firstName} ${lastName}` has
    an opinion about each.
  */
  it("a member with no last name does not gain a trailing space", async () => {
    const presented = await presentOffering(
      offeringNaming({ recordedBy: actor("user-1", "Ayodele", "") }),
      { showBucketRates: true },
    );

    expect(presented.recordedBy!.fullName).toBe("Ayodele");
  });

  it("a name stored with padding is presented without it", async () => {
    const presented = await presentOffering(
      offeringNaming({
        recordedBy: actor("user-2", "  Grace ", " Adeyemi  "),
        commentAuthor: actor("user-3", "Samuel  ", "  Eze"),
      }),
      { showBucketRates: true },
    );

    expect(presented.recordedBy!.fullName).toBe("Grace Adeyemi");
    expect(presented.comments[0]!.author!.fullName).toBe("Samuel Eze");
  });

  it("a member with neither name presented is not an empty space", async () => {
    const presented = await presentOffering(
      offeringNaming({ recordedBy: actor("user-4", "", "") }),
      { showBucketRates: true },
    );

    expect(presented.recordedBy!.fullName).toBe("");
  });
});

describe("an offering that names nobody", () => {
  it("still presents null, which is what an unfinalized record carries", async () => {
    const presented = await presentOffering(
      offeringNaming({
        recordedBy: null,
        finalizedBy: null,
        approvedBy: null,
        revisionRecordedBy: null,
        commentAuthor: null,
      }),
      { showBucketRates: true },
    );

    expect(presented.recordedBy).toBeNull();
    expect(presented.finalizedBy).toBeNull();
    expect(presented.approvedBy).toBeNull();
    expect(presented.revisions[0]!.recordedBy).toBeNull();
    // A comment outlives the account that wrote it, so this is reachable in
    // production, not only in a fixture.
    expect(presented.comments[0]!.author).toBeNull();
  });

  it("an authorless comment keeps its body and its timestamps", async () => {
    const presented = await presentOffering(offeringNaming({ commentAuthor: null }), {
      showBucketRates: true,
    });

    expect(presented.comments[0]).toEqual({
      id: "comment-1",
      body: "Please confirm the transfer reference.",
      author: null,
      createdAt: new Date("2026-03-04T10:00:00.000Z"),
      readAt: null,
    });
  });
});
