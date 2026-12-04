/*
  Where each role lands after signing in.

  Deliberately thin. BUILD-PLAN 1.4a asks for "each role lands on its own empty
  home", and empty is the honest state: the Treasurer's real dashboard is TRE-001
  in slice 7.8, and the Pastor's, Secretary's, Leader's and Usher's homes are
  later still. The Treasurer gets a list of this church's offerings because that
  is the one thing the server can already answer, and a home that links to
  nothing would be impossible to tell apart from a home that is broken.

  Every figure here comes from the server. Nothing on this page adds anything up.
*/

import { Link } from "react-router-dom";
import { useSession, useSignOut } from "@/api/AuthApi";
import { useGetOfferings } from "@/api/OfferingApi";
import Money from "@/components/Money";
import StatusBadge from "@/components/StatusBadge";
import { formatShortDate } from "@/lib/dates";
import type { Role } from "@/types";

/// What each role's home will be, named so the empty state says what is coming
/// rather than just that nothing is here.
const HOME_FOR_ROLE: Record<Role, string> = {
  TREASURER: "Offerings, weekly report, expenses and the bucket rates",
  PASTOR: "The approvals waiting for you, and the week's figures",
  SECRETARY: "Members, attendance, visitors and the department reports",
  DEPARTMENT_LEADER: "Your department's weekly and quarterly reports",
  USHER: "Sunday attendance",
};

const TreasurerOfferings = () => {
  const { offerings, isLoading, isError } = useGetOfferings();

  if (isLoading) return <p className="text-body text-ink-3">Loading…</p>;
  if (isError) return <p className="text-body text-ink-3">We could not load the offerings.</p>;
  if (!offerings || offerings.length === 0) {
    return <p className="text-body text-ink-3">No offering has been recorded yet.</p>;
  }

  return (
    <ul className="mt-2">
      {offerings.map((offering) => (
        <li key={offering.id} className="border-b border-line last:border-b-0">
          <Link
            to={`/offerings/${offering.id}`}
            className="flex min-h-touch items-center gap-3 py-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-row-title text-ink">
                {offering.service.name}
              </span>
              <span className="block text-hint text-ink-3">{formatShortDate(offering.service.heldOn)}</span>
            </span>
            <StatusBadge status={offering.status} />
            <Money amountKobo={offering.totals.categoriesTotalKobo} className="text-row-title text-ink" />
          </Link>
        </li>
      ))}
    </ul>
  );
};

const HomePage = () => {
  const { user } = useSession();
  const signOut = useSignOut();

  if (!user) return null;

  const roles = user.roles.map((grant) => grant.role);
  const isTreasurer = roles.includes("TREASURER");

  return (
    <div>
      <h1 className="text-page-title text-ink">{user.fullName}</h1>
      <p className="mt-1 text-body text-ink-2">
        {roles.length > 0 ? roles.map(readableRole).join(" · ") : "No role yet"}
      </p>

      {isTreasurer ? (
        <section className="mt-7">
          <h2 className="text-section-label uppercase text-ink-4">Offerings</h2>
          <TreasurerOfferings />
        </section>
      ) : null}

      {roles.length === 0 ? (
        /*
          O1, the no-role landing. An account can exist with no role granted —
          the seed does not make one, but a Secretary revoking the last role
          leaves exactly this. It says what to do rather than showing an empty
          screen with no explanation.
        */
        <p className="mt-7 text-body text-ink-2">
          Your account has no role yet. Ask your church secretary to grant one.
        </p>
      ) : (
        <section className="mt-7">
          <h2 className="text-section-label uppercase text-ink-4">Not built yet</h2>
          <ul className="mt-2">
            {roles.map((role) => (
              <li key={role} className="py-2 text-body text-ink-2">
                {HOME_FOR_ROLE[role]}
              </li>
            ))}
          </ul>
        </section>
      )}

      <button
        type="button"
        onClick={signOut}
        className="mt-9 min-h-touch rounded-card border-control border-line-3 px-4 text-body text-ink-2"
      >
        Sign out
      </button>
    </div>
  );
};

const readableRole = (role: Role): string =>
  ({
    TREASURER: "Treasurer",
    PASTOR: "Senior Pastor",
    SECRETARY: "Church Secretary",
    DEPARTMENT_LEADER: "Department Leader",
    USHER: "Usher",
  })[role];

export default HomePage;
