/*
  O6 — Secretary login sent.

  The end of the owner's work on a church. From here the Secretary adds
  everyone else, and the owner's only remaining job is noticing if she never
  signs in.

  Which is why the panel tracks three separate things — sent, delivered,
  signed in — rather than one "done". A message that was delivered to a phone
  nobody is holding looks identical to one that worked, right up until a week
  passes and the church is still empty. The link expiring in 48 hours is the
  deadline that makes the difference matter.

  The message itself is shown rather than described. A login here is a
  WhatsApp message from the church's own number, and the owner will be asked
  what it said.
*/

import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, CheckCircle2, Clock, Copy } from "lucide-react";
import Chip from "@/owner/components/Chip";
import WhatsAppPreview from "@/owner/components/WhatsAppPreview";
import { findChurch, useOwnerState } from "@/owner/store";
import type { Church } from "@/owner/types";

const at = (iso: string | undefined): string =>
  iso
    ? new Intl.DateTimeFormat("en-NG", {
        hour: "numeric",
        minute: "2-digit",
        day: "numeric",
        month: "short",
      }).format(new Date(iso))
    : "—";

const initials = (name: string): string =>
  name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

const Message = ({ church }: { church: Church }) => {
  const firstName = church.secretary.fullName.split(" ")[0] ?? church.secretary.fullName;

  return (
    <WhatsAppPreview
      senderName={church.name}
      senderInitials={initials(church.name)}
      time={at(church.secretary.sentAt).split(",")[0] ?? ""}
      buttonLabel="Set up my account"
      body={
        <>
          Hello {firstName}, you have been set up as the first Secretary on{" "}
          <strong>{church.name}</strong>&rsquo;s operations app.
          <br />
          <br />
          Your username: <strong>{church.secretary.username}</strong>
          <br />
          <br />
          Tap the button to set your password. The link works once and expires in 48 hours.
          If you weren&rsquo;t expecting this, ignore this message.
        </>
      }
    />
  );
};

const LoginSentPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const navigate = useNavigate();
  const state = useOwnerState();
  const church = findChurch(state, churchId);

  if (!church) {
    return (
      <div>
        <p className="text-body text-ink-2">We could not find that church.</p>
        <Link
          to="/owner"
          className="mt-4 inline-flex min-h-touch items-center text-body font-semibold text-accent-blue"
        >
          Back to churches
        </Link>
      </div>
    );
  }

  const signedIn = Boolean(church.secretary.signedInAt);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-page-title text-ink">{church.shortName} is live</h1>
        <Chip
          tone={signedIn ? "done" : "waiting"}
          label={signedIn ? "Secretary signed in" : "Waiting for Secretary"}
        />
      </div>
      <p className="mt-1 text-secondary text-ink-3">
        Login sent to {church.secretary.fullName} from the church&rsquo;s WhatsApp
      </p>

      <div className="mt-8 gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div>
          <h2 className="text-caption uppercase text-ink-4">The message she got</h2>
          <div className="mt-2">
            <Message church={church} />
          </div>

          <div className="mt-8 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => navigate("/owner")}
              className="flex min-h-control items-center justify-center gap-2 rounded-lg bg-accent-blue px-5 text-button text-surface sm:flex-none"
            >
              <Check aria-hidden size={18} />
              Done
            </button>
            <button
              type="button"
              className="flex min-h-control items-center justify-center gap-2 rounded-lg border-control border-line-3 px-5 text-button text-ink-2 sm:flex-none"
            >
              <Copy aria-hidden size={18} />
              Copy setup link
            </button>
          </div>
        </div>

        <aside className="mt-10 lg:mt-0">
          <div className="rounded-xl bg-sunken p-5">
            <h2 className="text-caption uppercase text-ink-4">Delivery</h2>
            <ul className="mt-2">
              <li className="flex gap-2.5 py-1.5">
                <CheckCircle2 aria-hidden size={17} className="mt-0.5 flex-none text-step-done" />
                <span className="min-w-0">
                  <span className="block text-secondary text-ink">
                    Sent from {church.whatsapp.number}
                  </span>
                  <span className="block text-secondary text-ink-3">
                    {at(church.secretary.sentAt)}
                  </span>
                </span>
              </li>
              <li className="flex gap-2.5 py-1.5">
                <CheckCircle2 aria-hidden size={17} className="mt-0.5 flex-none text-step-done" />
                <span className="min-w-0">
                  <span className="block text-secondary text-ink">Delivered</span>
                  <span className="block text-secondary text-ink-3">
                    {at(church.secretary.deliveredAt)}
                  </span>
                </span>
              </li>
              <li className="flex gap-2.5 py-1.5">
                {signedIn ? (
                  <CheckCircle2 aria-hidden size={17} className="mt-0.5 flex-none text-step-done" />
                ) : (
                  <Clock aria-hidden size={17} className="mt-0.5 flex-none text-step-todo" />
                )}
                <span className="min-w-0">
                  <span className="block text-secondary text-ink">
                    {signedIn ? "Signed in" : "Not signed in yet"}
                  </span>
                  <span className="block text-secondary text-ink-3">
                    {signedIn
                      ? at(church.secretary.signedInAt)
                      : `Link expires ${at(church.secretary.linkExpiresAt)}`}
                  </span>
                </span>
              </li>
            </ul>
          </div>

          <p className="mt-5 rounded-xl bg-neutral-bg p-4 text-secondary text-ink-2">
            If she doesn&rsquo;t use WhatsApp on that number, copy the link and send it
            another way.
          </p>
        </aside>
      </div>
    </div>
  );
};

export default LoginSentPage;
