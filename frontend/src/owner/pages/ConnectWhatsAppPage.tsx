/*
  O3 — the screen a church waits on between being created and its Secretary
  signing in. PARKED, AND DUE TO BE DELETED (DEC-26).

  Every church sends from the one Church Operations number, so the five-step
  tracker this screen was built around is gone: four of its five steps were
  steps of connecting a church's own number, and the Meta admin contact existed
  to approve one. All of that is stripped out here rather than rebuilt — **do
  not build on this screen.** Its frames are in `design/screens/owner/parked/`
  and its replacement is Phases 8 to 12 of
  `docs/OWNER-SCREENS-IMPLEMENTATION-PLAN.md`.

  It is still routed only because `ChurchDetailPage` sends every church that is
  still being set up here, and deleting it today would leave such a church with
  no screen at all. What is left is the truth about one: when it was set up,
  that its Secretary has not signed in, and that the login she needs cannot be
  sent until WhatsApp is connected.
*/

import { Send } from "lucide-react";
import BackLink from "@/owner/components/BackLink";
import { Link, useParams } from "react-router-dom";
import Chip from "@/owner/components/Chip";
import { LOGIN_NOT_CONNECTED } from "@/owner/copy";
import { PrimaryButton } from "@/owner/components/Buttons";
import { findChurch, firstName, formatDate, useOwnerState } from "@/owner/store";

const ConnectWhatsAppPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const state = useOwnerState();
  const church = findChurch(state, churchId);

  if (!church) {
    return (
      <div>
        <p className="text-owner-ink-2 text-body">We could not find that church.</p>
        <Link to="/owner" className="mt-4 inline-flex min-h-owner-touch items-center text-owner-accent-blue text-body font-semibold">
          Back to churches
        </Link>
      </div>
    );
  }

  return (
    <div className="owner-single-column">
      <BackLink to="/owner">Churches</BackLink>

      <div className="flex flex-wrap items-start justify-between gap-8 sm:flex-nowrap">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-owner-ink owner-page-title">{church.name}</h1>
            <Chip tone="waiting" label="Waiting for Secretary" />
          </div>
          <p className="mt-1.5 text-owner-ink-3 text-body">
            Set up {formatDate(church.startedAt)} · the Secretary has not signed in yet
          </p>
        </div>

        <div className="flex-none">
          <PrimaryButton disabled>
            <Send aria-hidden size={17} />
            {/* A church provisioned before the form existed has no Secretary
                on file, and "Send 's login" is what naming her unconditionally
                produces. */}
            Send {firstName(church.secretary.fullName) || "the Secretary"}&rsquo;s login
          </PrimaryButton>
        </div>
      </div>

      <p className="mt-4 text-owner-ink-3 text-body">{LOGIN_NOT_CONNECTED}</p>
    </div>
  );
};

export default ConnectWhatsAppPage;
