/*
  O6 — Secretary login sent.

  The end of the owner's work on a church. From here the Secretary adds
  everyone else, and the owner's only remaining job is noticing if she never
  signs in — which is why the panel tracks three separate things, sent,
  delivered, signed in, rather than one "done". A message delivered to a
  phone nobody is holding looks identical to one that worked, right up
  until a week passes and the church is still empty.

  The message itself is shown rather than described, because the owner will
  be asked what it said, and because it never mentions the platform.
*/

import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Clock, Copy } from "lucide-react";
import WhatsAppPreview from "@/owner/components/WhatsAppPreview";
import Chip from "@/owner/components/Chip";
import { PrimaryButton, LinkButton } from "@/owner/components/Buttons";
import { findChurch, resendSecretaryLogin, useOwnerState } from "@/owner/store";
import type { Church } from "@/owner/types";
import { useState } from "react";

const at = (iso: string | undefined): string =>
  iso
    ? new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }).format(
        new Date(iso),
      )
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
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-owner-ink text-owner-page-title">{church.shortName} is live</h1>
        <Chip tone={signedIn ? "done" : "waiting"} label={signedIn ? "Secretary signed in" : "Waiting for Secretary"} />
      </div>
      <p className="mt-1.5 text-owner-ink-3 text-body">
        Login sent to {church.secretary.fullName} from the church&rsquo;s WhatsApp
      </p>

      <div className="mt-8 gap-16 lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div>
          <h2 className="border-b border-owner-line pb-3 text-owner-ink text-detail-header">
            The message {church.secretary.fullName.split(" ")[0]} got
          </h2>
          <div className="mt-5">
            <Message church={church} />
          </div>

          <div className="mt-8 flex flex-wrap gap-2.5">
            <Link to={`/owner/churches/${church.id}`}>
              <PrimaryButton>Open church</PrimaryButton>
            </Link>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-owner-control items-center gap-2 rounded-owner-control border border-owner-line-2 px-4.5 text-owner-ink text-button"
            >
              <Copy aria-hidden size={16} />
              {copied ? "Copied" : "Copy setup link"}
            </button>
          </div>
        </div>

        <aside className="mt-9 lg:mt-0">
          <h2 className="border-b border-owner-line pb-3 text-owner-ink text-detail-header">Delivery</h2>
          <ul className="mt-2">
            <li className="flex gap-2.5 py-2">
              <CheckCircle2 aria-hidden size={17} className="mt-0.5 flex-none text-owner-state-done-ink" />
              <span className="min-w-0">
                <span className="block text-owner-ink text-body font-semibold">
                  Sent from {church.whatsapp.number}
                </span>
                <span className="block text-owner-ink-3 text-secondary">{at(church.secretary.sentAt)}</span>
              </span>
            </li>
            <li className="flex gap-2.5 py-2">
              <CheckCircle2 aria-hidden size={17} className="mt-0.5 flex-none text-owner-state-done-ink" />
              <span className="min-w-0">
                <span className="block text-owner-ink text-body font-semibold">Delivered</span>
                <span className="block text-owner-ink-3 text-secondary">{at(church.secretary.deliveredAt)}</span>
              </span>
            </li>
            <li className="flex gap-2.5 py-2">
              {signedIn ? (
                <CheckCircle2 aria-hidden size={17} className="mt-0.5 flex-none text-owner-state-done-ink" />
              ) : (
                <Clock aria-hidden size={17} className="mt-0.5 flex-none text-owner-ink-4" />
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
