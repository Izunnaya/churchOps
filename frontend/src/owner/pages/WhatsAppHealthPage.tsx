/*
  O5 — WhatsApp health.

  Every church sends from its own number and pays Meta for its own messages,
  so there is no single pipe to watch. One church's card can expire while the
  rest are fine, and nobody at that church will notice: the failure is
  silent, in a system they did not set up, on an account they rarely log
  into. The owner is the only person positioned to see it, which the kit says
  outright — "This is where you spot problems first."

  The totals at the top are the platform's; the table underneath is where the
  problem actually lives. A 98% delivery rate across three churches can be one
  church at 100% and another at 60%, which is why the per-church row carries
  its own verdict rather than inheriting the average.
*/

import { Link } from "react-router-dom";
import Chip from "@/owner/components/Chip";
import { churchHealthChip, healthTotals, useOwnerState } from "@/owner/store";

const WhatsAppHealthPage = () => {
  const state = useOwnerState();
  const totals = healthTotals(state);

  return (
    <div>
      <h1 className="text-page-title text-ink">WhatsApp health</h1>
      <p className="mt-1 max-w-2xl text-secondary text-ink-3">
        Each church sends from its own number. This is where you spot problems first.
      </p>

      <div className="mt-7 flex flex-wrap gap-6 border-y border-line-2 py-5">
        <div className="min-w-0 flex-1">
          <p className="text-secondary text-ink-3">Sent this month</p>
          <p className="mt-0.5 text-stat tabular-nums text-ink">{totals.sent}</p>
          <p className="mt-0.5 text-secondary text-ink-3">all churches</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-secondary text-ink-3">Delivered</p>
          <p className="mt-0.5 text-stat tabular-nums text-ink">{totals.delivered}</p>
          <p className="mt-0.5 text-secondary text-ink-3">
            {/*
              No messages is no answer, not a 0% failure. A month that has not
              started yet should not read as a platform that is broken.
            */}
            {totals.deliveredPercent === null ? "nothing sent yet" : `${totals.deliveredPercent}%`}
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-secondary text-ink-3">Failed, retrying</p>
          <p className="mt-0.5 text-stat tabular-nums text-ink">{totals.failed}</p>
        </div>
      </div>

      <div className="mt-9 gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div>
          {/* A table on a wide screen, a list of rows on a phone. */}
          <div className="hidden grid-cols-[minmax(0,1fr)_150px_150px] gap-4 border-b border-line-4 pb-2 sm:grid">
            {["Church", "Number", "Status"].map((heading) => (
              <p key={heading} className="text-caption uppercase text-ink-4">
                {heading}
              </p>
            ))}
          </div>

          <ul>
            {state.churches.map((church) => {
              const chip = churchHealthChip(church);
              return (
                <li key={church.id} className="border-b border-line-2">
                  <Link
                    to={`/owner/churches/${church.id}`}
                    className="flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-1 py-3 sm:grid sm:grid-cols-[minmax(0,1fr)_150px_150px]"
                  >
                    <span className="w-full text-row-title text-ink sm:w-auto">{church.name}</span>
                    <span className="text-secondary tabular-nums text-ink-2">
                      {church.whatsapp.number}
                    </span>
                    <span>
                      <Chip tone={chip.tone} label={chip.label} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <aside className="mt-8 lg:mt-0">
          <p className="rounded-xl bg-neutral-bg p-4 text-secondary text-ink-2">
            If a message fails, it is retried and still appears in the person&rsquo;s in-app
            Notifications.
          </p>

          <div className="mt-5 rounded-xl bg-sunken p-5">
            <h2 className="text-caption uppercase text-ink-4">Message templates</h2>
            <dl className="mt-2">
              <div className="flex justify-between gap-3 py-1.5">
                <dt className="text-secondary text-ink-3">Templates</dt>
                <dd className="text-secondary tabular-nums text-ink">7</dd>
              </div>
              <div className="flex justify-between gap-3 py-1.5">
                <dt className="flex-none text-secondary text-ink-3">Copied to each church</dt>
                <dd className="min-w-0 text-right text-secondary text-ink">
                  Automatically, when connected
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default WhatsAppHealthPage;
