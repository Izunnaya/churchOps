/*
  What the platform owner's screens are made of.

  These are the shapes a server will eventually send. They are written here
  first, and deliberately close to what O1–O7 render, so that swapping the
  local store for a real API later is a change of where the data comes from
  and not a change of what the screens expect.

  Nothing here is church-scoped. The owner is the one role that sits outside
  every church — which is also why none of this may ever leak into a
  church-facing screen.
*/

/*
  RESIDUE. Nothing the server sends fills any of this in (DEC-28, 21 December).

  These five steps were the gate between "a church exists" and "its Secretary
  can sign in", back when each church sent from its own WhatsApp number: connect
  the number, get Meta's approvals, add a card on Meta, send a test from it, then
  send the login. Every church now sends from the one Church Operations number,
  so four of the five describe nothing, and the server has no tracker to report.
  `api/OwnerChurchesApi.tsx` maps `steps` to an empty list.

  They stay in this file only because the screens that still read them — church
  detail, WhatsApp health, the parked connect screen — are the ones the canvas
  has redrawn and nothing has rebuilt yet. **Do not build anything new on them.**
  The same goes for `whatsapp` and `metaAdminContact` on `Church` below.
*/
export const ONBOARDING_STEPS = [
  "number-connected",
  "messages-approved",
  "payment-card",
  "test-message",
  "secretary-login",
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

/*
  done   finished, nothing to do
  block  something is wrong and somebody has to act
  now    the step currently being worked on
  todo   not started, and not reachable yet
*/
export type StepState = "done" | "block" | "now" | "todo";

export type OnboardingStep = {
  id: OnboardingStepId;
  /// What the step is called once it is under way. O2 and O3 word the same
  /// step differently — "Connect the church's WhatsApp" before it starts,
  /// "Number connected" after — so both live on the step.
  title: string;
  titleBefore: string;
  detail: string;
  detailBefore: string;
  state: StepState;
  /// Set when the step stalled, so "waiting 4 days" is a fact and not a guess.
  blockedSince?: string;
};

/// The four the server can send. "closed" has no owner screen of its own —
/// O1 does not list one and the server leaves it out of the list — but a
/// church read by id can be closed, so the screens have to be able to name it
/// rather than fall through to "Live".
export type ChurchStatus = "onboarding" | "live" | "paused" | "closed";

/// A reminder the owner sent while a church was stuck, or about an expiring
/// card. O3 shows the history as "last reminder, and a count"; O3a is what
/// sending one does to it.
export type ReminderType = "step" | "card-expiry";

export type Reminder = {
  id: string;
  type: ReminderType;
  sentAt: string;
  /// Email, because the gate this reminds about is exactly the thing that
  /// stops the church's own WhatsApp from being able to send yet.
  channel: "email";
};

export const FAILURE_REASONS = [
  "number-not-on-whatsapp",
  "phone-off",
  "blocked",
] as const;

export type FailureReason = (typeof FAILURE_REASONS)[number];

/// One message the church's WhatsApp tried to send, kept only while it
/// failed. O5 is computed from the aggregate counts below, but O5b needs the
/// individual rows: who, what, and why it didn't arrive.
export type FailedMessage = {
  id: string;
  /// What the message was, in the recipient's words — "Setup link", "Weekly
  /// report ready" — not a template id.
  label: string;
  recipientRole: string;
  /// Masked, the way O5b shows it: the owner never sees the full number.
  maskedNumber: string;
  reason: FailureReason;
  occurredAt: string;
};

export type MetaAdminContact = {
  fullName: string;
  email: string;
  phone: string;
};

export type WhatsAppNumber = {
  number: string;
  /// The name Meta shows on the message. Must match the church's name.
  displayName: string;
  /// Set while a renamed church is waiting for Meta to approve the new name.
  /// Messages keep using `displayName` until this clears.
  pendingDisplayName?: { name: string; sentAt: string };
  templatesApproved: number;
  templatesTotal: number;
};

export type SecretaryInvite = {
  fullName: string;
  whatsappNumber: string;
  username: string;
  sentAt?: string;
  deliveredAt?: string;
  signedInAt?: string;
  /// A setup link works once and expires 48 hours after it is sent.
  linkExpiresAt?: string;
};

export type Church = {
  id: string;
  name: string;
  shortName: string;
  cityState: string;
  /// A file name only — the prototype never uploads or stores an image.
  logoName?: string;
  /// Set once a logo has actually been uploaded. The seed gives one church
  /// this so the list shows what a church with a logo looks like next to
  /// ones that still fall back to initials.
  logoUrl?: string;
  sundayServices: string;
  status: ChurchStatus;
  /// Whether the church agreed to AI help on its onboarding form. It only
  /// ever drafts and suggests; it never produces a total and never approves.
  aiHelp: boolean;
  /// Both residue, both empty from the server. See the note above
  /// ONBOARDING_STEPS.
  whatsapp: WhatsAppNumber;
  metaAdminContact: MetaAdminContact;
  secretary: SecretaryInvite;
  steps: OnboardingStep[];
  /// Oldest first, the way O3 lists them.
  reminders: Reminder[];
  startedAt: string;
  liveSince?: string;
  /// Set from Meta once a card is on file. 30 days out, it is the owner's
  /// problem to chase; O1 and O5 both watch it.
  cardExpiresAt?: string;
  /// Figures the owner sees on a live church. A server would compute these;
  /// the local store does, in one place, for the same reason.
  userCount: number;
  activeUserCount: number;
  messagesSentThisMonth: number;
  messagesDeliveredThisMonth: number;
  messagesRetryingThisMonth: number;
  /// Kept so delivered + retrying + failed always equals sent, the rule O5
  /// states outright, and so O5b has somewhere to read the detail from.
  failedMessages: FailedMessage[];
};

/// What an owner notification opens, and why it fired. O7 groups these by
/// day; each one names the record it is about.
export const NOTIFICATION_TYPES = [
  "stuck",
  "card-expiring",
  "message-failed",
  "reminder-sent",
  "meta-approval",
  "monthly-summary",
] as const;

export type OwnerNotificationType = (typeof NOTIFICATION_TYPES)[number];

export type OwnerNotification = {
  id: string;
  type: OwnerNotificationType;
  title: string;
  detail: string;
  /// What the wide panel reads out in full, a paragraph per entry. Only
  /// the card-expiry notification has this copy drawn on the canvas; the
  /// rest fall back to `detail`, which is the one line the row shows.
  body?: string[];
  createdAt: string;
  readAt?: string;
  /// Where it opens. A church-specific one carries the church's id so the
  /// link survives a rename.
  churchId?: string;
};

export type OwnerState = {
  /// Bumped when the shape changes, so a stale browser reseeds instead of
  /// rendering against fields that no longer exist.
  version: number;
  churches: Church[];
  notifications: OwnerNotification[];
  /// Things the owner does once, before the first church: register as a Meta
  /// Tech Provider, write the message templates.
  platformReady: { techProvider: boolean; templatesWritten: boolean };
};
