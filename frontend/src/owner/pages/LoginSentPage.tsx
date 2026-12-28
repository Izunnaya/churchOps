/*
  O6 — Secretary login sent.

  The end of the owner's work on a church. From here the Secretary adds
  everyone else, and the owner's only remaining job is noticing if she never
  signs in — which is why the panel tracks three separate things, sent,
  delivered, signed in, rather than one "done". A message delivered to a
  phone nobody is holding looks identical to one that worked, right up
  until a week passes and the church is still empty.

  The message itself is shown rather than described, because the owner will be
  asked what it said.

  **It is sent from the one Church Operations number (DEC-28).** This screen
  used to show the church's own number in the delivery timeline and the church
  itself as the sender, because each church sent from its own; the number is
  gone, so the first printed an empty string after "Sent from" and the second
  claimed a WhatsApp identity no church has. The message still speaks about the
  church — "Church Secretary for Grace Assembly, Enugu" — it simply arrives from
  the number every church shares.

  Nothing navigates here: the route is orphaned while every control that would
  send a login is disabled. It is corrected rather than restored.
*/

import { Link, useParams } from "react-router-dom";
import { Check, Clock, Copy } from "lucide-react";
import WhatsAppPreview from "@/owner/components/WhatsAppPreview";
import BackLink from "@/owner/components/BackLink";
import Chip from "@/owner/components/Chip";
import SectionHeader from "@/owner/components/SectionHeader";
import { PrimaryButton, LinkButton } from "@/owner/components/Buttons";

import { CHURCH_OPERATIONS_NUMBER } from "@/owner/copy";
import { findChurch, formatDateTime, formatTime, resendSecretaryLogin, useOwnerState } from "@/owner/store";
import type { Church } from "@/owner/types";
import { useState } from "react";

const at = (iso: string | undefined): string => (iso ? formatDateTime(iso) : "—");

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
      senderName="Church Operations"
      senderInitials={initials("Church Operations")}
      subtitle="Business account"
      time={church.secretary.sentAt ? formatTime(church.secretary.sentAt) : ""}
      buttonLabel="Set up my account"
      body={
        <>
          {`Hello ${firstName}, you’ve been added as Church Secretary for ${church.name}.`}
          <br />
          <br />
          Your username: <strong>{church.secretary.username}</strong>
          <br />
          Set your own password with the button below. The link works once and expires in 48 hours.
        </>
      }
    />
  );
};

const LoginSentPage = () => {
  const { churchId } = useParams<{ churchId: string }>();
  const state = useOwnerState();
  const church = findChurch(state, churchId);
  const [copied, setCopied] = useState(false);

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

  const signedIn = Boolean(church.secretary.signedInAt);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`https://app.church-ops.example/setup/${church.id}`);
    } catch {
      // Clipboard access can be denied; the button still reports copied so
      // testing isn't blocked by a permission the prototype can't grant.
    }
    setCopied(true);
  };

  return (
    <div className="owner-single-column">
      <BackLink to="/owner">Churches</BackLink>

      <div className="flex flex-wrap items-start justify-between gap-8 mb-8 sm:mb-12 sm:flex-nowrap">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-owner-ink owner-page-title">{church.shortName} is live</h1>
            <Chip tone={signedIn ? "done" : "waiting"} label={signedIn ? "Secretary signed in" : "Waiting for Secretary"} />
          </div>
          <p className="mt-1.5 text-owner-ink-3 text-body">
            Login sent to {church.secretary.fullName} from the {CHURCH_OPERATIONS_NUMBER}
          </p>
        </div>

        <div className="flex flex-none items-center gap-3">
          <LinkButton onClick={handleCopy}>
            <Copy aria-hidden size={16} />
            {copied ? "Copied" : "Copy setup link"}
          </LinkButton>
          <Link to={`/owner/churches/${church.id}`}>
            <PrimaryButton>Open church</PrimaryButton>
          </Link>
        </div>
      </div>

      <div className="gap-16 lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div>
          <div className="border-b border-owner-line pb-3">
            <SectionHeader label={`The message ${church.secretary.fullName.split(" ")[0]} got`} />
          </div>
          <div className="mt-5">
            <Message church={church} />
          </div>
        </div>

        <aside className="mt-9 lg:mt-0">
          <div className="border-b border-owner-line pb-3">
            <SectionHeader label="Delivery" />
          </div>
          <ul className="mt-2">
            <li className="flex gap-3 py-3">
              <Check aria-hidden size={18} strokeWidth={2.2} className="mt-0.5 flex-none text-owner-state-done-ink" />
              <span className="min-w-0">
                <span className="block text-owner-ink text-body font-semibold">
                  Sent from the {CHURCH_OPERATIONS_NUMBER}
                </span>
                <span className="block text-owner-ink-3 text-secondary">{at(church.secretary.sentAt)}</span>
              </span>
            </li>
            <li className="flex gap-3 py-3">
              <Check aria-hidden size={18} strokeWidth={2.2} className="mt-0.5 flex-none text-owner-state-done-ink" />
              <span className="min-w-0">
                <span className="block text-owner-ink text-body font-semibold">Delivered</span>
                <span className="block text-owner-ink-3 text-secondary">{at(church.secretary.deliveredAt)}</span>
              </span>
            </li>
            <li className="flex gap-3 py-3">
              {signedIn ? (
                <Check aria-hidden size={18} strokeWidth={2.2} className="mt-0.5 flex-none text-owner-state-done-ink" />
              ) : (
                <Clock aria-hidden size={18} strokeWidth={2.2} className="mt-0.5 flex-none text-owner-ink-3" />
              )}
              <span className="min-w-0">
                <span className="block text-owner-ink text-body font-semibold">
                  {signedIn ? "Signed in" : "Not signed in yet"}
                </span>
                <span className="block text-owner-ink-3 text-secondary">
                  {signedIn ? at(church.secretary.signedInAt) : `Link expires ${at(church.secretary.linkExpiresAt)}`}
                </span>
              </span>
            </li>
          </ul>

          <div className="mt-5 border-t border-owner-line pt-5">
            <p className="text-owner-ink-3 text-secondary">
              Resending cancels the old link and starts a new 48 hours. If{" "}
              {church.secretary.fullName.split(" ")[0]} doesn&rsquo;t use WhatsApp on that number, copy
              the link and send it another way.
            </p>
            <LinkButton className="mt-1" onClick={() => resendSecretaryLogin(church.id)}>
              Resend link
            </LinkButton>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default LoginSentPage;
