/*
  The message as it arrives on the Secretary's phone.

  The owner needs to see this, not a description of it. A login in this
  product is a WhatsApp message sent from the church's own number, and the
  single most common support question will be "what did she actually get?" —
  so the screen shows it rather than summarising it.

  These are WhatsApp's own colours, and they are the one place in the product
  where its palette appears. That is deliberate: the preview should read as a
  different thing from the app around it, because it is. A preview styled in
  the product's own colours would look like a message the product sent to
  itself.

  The sender is the church, never the platform. "Messages never mention the
  platform" is a rule from the brief, and the header here is the proof of it:
  what the Secretary sees is her own church's name.
*/

type Props = {
  /// The church, as it appears in WhatsApp — its own name, not the product's.
  senderName: string;
  senderInitials: string;
  body: React.ReactNode;
  time: string;
  /// The one tappable thing in the message. Every notification in this
  /// product carries exactly one button to the exact record.
  buttonLabel?: string;
};

const WhatsAppPreview = ({ senderName, senderInitials, body, time, buttonLabel }: Props) => (
  <div className="max-w-[420px] overflow-hidden rounded-xl border border-line">
    <div className="flex items-center gap-2 bg-wa-header px-3 py-2">
      <span className="flex size-6.5 flex-none items-center justify-center rounded-full bg-wa-avatar-bg text-caption font-bold text-wa-avatar-ink">
        {senderInitials}
      </span>
      <span className="min-w-0 truncate text-secondary font-semibold text-wa-ink">
        {senderName}
      </span>
    </div>

    <div className="flex flex-col gap-2 bg-wa-thread p-3">
      <div className="max-w-[86%] self-start rounded-e-lg rounded-es-lg bg-wa-bubble px-2.5 pt-2 pb-1.5 shadow-sm">
        <div className="text-body text-wa-ink">{body}</div>
        <div className="mt-1 text-right text-caption text-wa-meta">{time}</div>
        {buttonLabel ? (
          <div className="mt-1.5 border-t border-line-2 pt-1.5 text-center text-secondary font-semibold text-accent-blue">
            {buttonLabel}
          </div>
        ) : null}
      </div>
    </div>
  </div>
);

export default WhatsAppPreview;
