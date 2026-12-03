import { PrismaClient, type Church } from "../src/generated/prisma/client";
import { Role, Sex, UserStatus } from "../src/generated/prisma/enums";
import { hashPassword } from "../src/lib/auth";

const prisma = new PrismaClient();

/// Fictional data only, including for the first church. The brief is explicit
/// about that: nothing here is a real congregation, a real name, a real
/// address, a real telephone number or a real figure.
///
/// Two churches, not one, because every isolation test needs a second church to
/// try and fail to reach. They are deliberately confusable: the same five
/// people by name, the same role in each, the same department names, and
/// addresses that differ only by the church's slug. A query that forgets to
/// scope therefore returns something plausible rather than something obviously
/// wrong, which is the only kind of mistake worth testing for.
///
/// Between them they also cover the identity cases the design has to handle:
/// a short name with crest accents, and a long name with no logo at all.
///
/// This list is the whole statement of which churches exist. It is not a list
/// of churches to add: a Church row whose slug is not declared here is deleted
/// by the next run. That is what makes "exactly two churches" — the invariant
/// the isolation suite rests on — a property of running the seed rather than a
/// property of having run it exactly once.
const churches = [
  {
    slug: "living-spring",
    name: "Living Spring Assembly",
    accentSet: "crest",
    logoFileId: null,
    timezone: "Africa/Lagos",
    enabledModules: [
      "offerings",
      "expenses",
      "attendance",
      "members",
      "departmentReports",
      "notifications",
    ],
  },
  {
    // Long on purpose: exercises wrapping at 360px and in the 248px sidebar.
    slug: "everlasting-vine",
    name: "The Everlasting Vine Chapel and Fellowship Centre",
    accentSet: "default",
    logoFileId: null,
    timezone: "Africa/Lagos",
    // A deliberately smaller set, so nothing can assume every church has
    // every module.
    enabledModules: ["offerings", "attendance", "members", "notifications"],
  },
];

const declaredSlugs = churches.map((church) => church.slug);

/// The same three in both churches, because a department id that resolves in
/// the wrong congregation is exactly the mistake the isolation suite hunts for.
const departmentNames = ["Choir", "Ushering", "Media"];

/// Invented people. The same five names exist in both churches, so a read that
/// forgets its church finds a Grace Adeyemi either way and looks like it
/// worked.
///
/// Every one of them is a member first and an account second: an account is
/// created from a member record, so someone who is not a member of the church
/// can never hold the office of Treasurer.
type SeedPerson = {
  key: string;
  firstName: string;
  lastName: string;
  sex: Sex;
  bornOn: string;
  role: Role;
  /// Set only for the department leader; no other role carries a department.
  leads?: string;
};

const people: SeedPerson[] = [
  {
    key: "treasurer",
    firstName: "Grace",
    lastName: "Adeyemi",
    sex: Sex.FEMALE,
    bornOn: "1979-03-14",
    role: Role.TREASURER,
  },
  {
    key: "secretary",
    firstName: "Daniel",
    lastName: "Okonkwo",
    sex: Sex.MALE,
    bornOn: "1985-11-02",
    role: Role.SECRETARY,
  },
  {
    key: "pastor",
    firstName: "Samuel",
    lastName: "Eze",
    sex: Sex.MALE,
    bornOn: "1968-06-25",
    role: Role.PASTOR,
  },
  {
    key: "leader",
    firstName: "Ruth",
    lastName: "Bello",
    sex: Sex.FEMALE,
    bornOn: "1990-01-09",
    // The only role that carries a department.
    role: Role.DEPARTMENT_LEADER,
    leads: "Choir",
  },
  {
    key: "usher",
    firstName: "Peter",
    lastName: "Nwosu",
    sex: Sex.MALE,
    bornOn: "1995-08-30",
    role: Role.USHER,
  },
];

/// Not a dialable number. The 0800 000 range is reserved for examples, and the
/// spaces keep it from reading as a Nigerian mobile number to anyone grepping
/// this repository for one.
function examplePhone(churchIndex: number, personIndex: number): string {
  return `+234 800 000 0${churchIndex}0${personIndex}`;
}

/// Readable and stable, so a second run updates the row the first run made
/// instead of inserting a twin beside it. A cuid would be neither.
function seedId(slug: string, suffix: string): string {
  return `seed-${slug}-${suffix}`;
}

/*
  One password for every seeded account, supplied by whoever runs the seed and
  never written down here. A literal in this file would be a credential in a
  public repository, and a credential in a public repository is a credential.

  It is read once and hashed with the same cost the application signs up with,
  because `hashPassword` is imported rather than reimplemented.
*/
function requiredSeedPassword(): string {
  const supplied = process.env.SEED_USER_PASSWORD;
  if (!supplied || supplied.length < 8) {
    throw new Error(
      "SEED_USER_PASSWORD is missing or shorter than 8 characters. Set it in server/.env " +
        "before running the seed. It is the password every seeded account gets, it is " +
        "never stored in this repository, and the seeded accounts are development " +
        "fixtures that must never exist anywhere real.",
    );
  }
  return supplied;
}

async function main() {
  // The seed owns the Church table outright and deletes what it does not
  // declare. Against development data that is convergence; against real data it
  // would be destruction.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "The seed rewrites the Church table and must never run against production data.",
    );
  }

  const passwordHash = await hashPassword(requiredSeedPassword());

  const { saved, removedSlugs } = await prisma.$transaction(async (tx) => {
    const saved: Church[] = [];

    for (const [churchIndex, church] of churches.entries()) {
      // Keyed on slug, so a run that finds the slug updates that row in place
      // and keeps its id and everything pointing at it.
      const row = await tx.church.upsert({
        where: { slug: church.slug },
        update: church,
        create: church,
      });
      saved.push(row);

      const churchId = row.id;

      for (const name of departmentNames) {
        await tx.department.upsert({
          where: { churchId_name: { churchId, name } },
          update: {},
          create: { id: seedId(church.slug, name.toLowerCase()), churchId, name },
        });
      }

      for (const [personIndex, person] of people.entries()) {
        // Member first. The account's foreign key is the composite
        // (churchId, memberId), so a member has to exist in this church before
        // an account can point at them — which is the control, not an ordering
        // detail.
        const memberId = seedId(church.slug, person.key);
        const details = {
          firstName: person.firstName,
          lastName: person.lastName,
          sex: person.sex,
          dateOfBirth: new Date(person.bornOn),
          phone: examplePhone(churchIndex, personIndex),
        };

        const member = await tx.member.upsert({
          where: { id: memberId },
          update: details,
          create: { id: memberId, churchId, ...details },
        });

        // Email and username are unique across the whole platform (DEC-02), so
        // the church's slug is what separates two otherwise identical people.
        // Similar enough to be mistaken for one another, which is the point.
        const account = {
          churchId,
          memberId: member.id,
          email: `${person.key}@${church.slug}.example`,
          username: `${person.key}.${church.slug}`,
          phone: examplePhone(churchIndex, personIndex),
          passwordHash,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
          approvedAt: new Date(),
        };

        const accountId = seedId(church.slug, `${person.key}-account`);

        const user = await tx.user.upsert({
          where: { id: accountId },
          update: account,
          create: { id: accountId, ...account },
        });

        // Rewritten rather than upserted: the compound unique on a role
        // includes a nullable departmentId, which no `where` can match on, and
        // a role grant holds nothing worth preserving across a run.
        await tx.userRole.deleteMany({ where: { userId: user.id } });

        const department = person.leads
          ? await tx.department.findUniqueOrThrow({
              where: { churchId_name: { churchId, name: person.leads } },
            })
          : null;

        await tx.userRole.create({
          data: {
            churchId,
            userId: user.id,
            role: person.role,
            departmentId: department?.id ?? null,
          },
        });
      }
    }

    // The half an upsert cannot do. Renaming a church here changes its slug, so
    // the upsert above stops matching the row the previous run created and
    // inserts a second one beside it — which is how a third church appeared
    // after the last rename. Deleting every undeclared slug reconciles that,
    // and it holds for renames generally rather than for one of them: the file
    // never has to remember what a church used to be called, because the rule
    // is "a slug that is not in this list does not exist". Renaming the next
    // church is therefore still a one-place edit.
    //
    // Members and accounts are NOT reconciled the same way, deliberately. They
    // also arrive from the register import and from the Secretary, so a seed
    // that deleted every row it did not declare would delete a colleague's
    // work. Renaming a seeded person therefore leaves the old row behind, and
    // that is the trade: the seed owns the churches and only the rows it names.
    const undeclared = await tx.church.findMany({
      where: { slug: { notIn: declaredSlugs } },
      select: { slug: true, name: true },
    });

    await tx.church.deleteMany({ where: { slug: { notIn: declaredSlugs } } });

    return { saved, removedSlugs: undeclared.map((church) => `${church.slug} (${church.name})`) };
  },
  // Two churches of fixtures is well over a hundred round trips to a hosted
  // database, and the default five seconds is a rollback waiting to happen.
  { maxWait: 10_000, timeout: 60_000 });

  for (const church of saved) {
    console.log(`Seeded church ${church.slug} (${church.id})`);
  }

  for (const removed of removedSlugs) {
    console.log(`Removed church ${removed}: the seed no longer declares that slug.`);
  }

  const total = await prisma.church.count();
  console.log(
    `${total} churches, each with ${departmentNames.length} departments and ` +
      `${people.length} members holding one account apiece.`,
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
