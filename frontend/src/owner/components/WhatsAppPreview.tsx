/*
  The message as it arrives on the Secretary's phone.

  The owner needs to see this, not a description of it. A login in this
  product is a WhatsApp message sent from the church's own number, and the
  single most common support question will be "what did she actually get?" —
  so the screen shows it rather than summarising it.

  The sender is the church, never the platform. "Messages never mention the
  platform" is a rule from the brief, and the header here is the proof of
  it — what the Secretary sees is her own church's name.

  Two shapes, matching the design exactly rather than one generic preview
  squeezed to fit both: O6 is the only screen that identifies the sender,
  with a header strip (avatar, name, "Business account") above the bubble.
  O4a and O4b show the bare bubble on its own — omit `senderName` for that
  shape. Only the thread and bubble get WhatsApp's own colours
  (`--color-owner-wa-*`); the header strip is the owner's own palette,
  because that's what the design source itself does.
*/

type Props = {
  /// The church, as it appears in WhatsApp — its own name, not the
  /// product's. Omit for the bare-bubble shape (O4a, O4b).
  senderName?: string;
  senderInitials?: string;
  /// "Business account" on O6. Only meaningful alongside senderName.
  subtitle?: string;
  body: React.ReactNode;
  time: string;
  /// The one tappable thing in the message. Every notification in this
  /// product carries exactly one button to the exact record.
  buttonLabel?: string;
};

const WhatsAppPreview = ({ senderName, senderInitials, subtitle, body, time, buttonLabel }: Props) => (
  <div className="max-w-[420px] overflow-hidden rounded-[14px]">
    {senderName ? (
      <div className="flex items-center gap-2.5 bg-owner-sidebar px-4 py-3">
        <span className="flex size-7 flex-none items-center justify-center rounded-full bg-owner-avatar-bg text-caption font-bold text-owner-avatar-ink">
          {senderInitials}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-secondary font-semibold text-owner-ink">{senderName}</span>
          {subtitle ? <span className="block text-[12px] text-owner-ink-3">{subtitle}</span> : null}
        </span>
      </div>
    ) : null}

    <div className="flex flex-col gap-2 bg-owner-wa-bg p-3">
      <div className="max-w-[86%] self-start rounded-e-lg rounded-es-lg bg-owner-wa-bubble px-2.5 pt-2 pb-1.5 shadow-sm">
        <div className="text-[15px] leading-[22px] text-owner-ink">{body}</div>
        <div className="mt-1 text-right text-caption text-owner-ink-3">{time}</div>
        {buttonLabel ? (
          <div className="mt-1.5 border-t border-owner-line-2 pt-1.5 text-center text-secondary font-semibold text-owner-accent-blue">
            {buttonLabel}
          </div>
        ) : null}
      </div>
    </div>
  </div>
);

export default WhatsAppPreview;
