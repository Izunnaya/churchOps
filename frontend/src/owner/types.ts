/*
  What the platform owner's screens are made of.

  These are the shapes a server will eventually send. They are written here
  first, and deliberately close to what O1–O6 render, so that swapping the
  local store for a real API later is a change of where the data comes from
  and not a change of what the screens expect.

  Nothing here is church-scoped. The owner is the one role that sits outside
  every church — which is also why none of this may ever leak into a
  church-facing screen.
*/

/// The five steps between "a church exists" and "its Secretary can sign in".
/// The order is fixed and each one gates the next: the handoff is explicit
/// that "a church goes live only on its own WhatsApp. Nobody gets a login
/// until its number is connected and its messages are approved."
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

export type ChurchStatus = "onboarding" | "live" | "paused";

export type WhatsAppNumber = {
  number: string;
  /// The name Meta shows on the message. Must match the church's name.
  displayName: string;
  /// Whoever at the church has admin on its Meta business account.
  connectedBy: { name: string; email: string; phone: string };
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
  sundayServices: string;
  status: ChurchStatus;
  /// Whether the church agreed to AI help on its onboarding form. It only
  /// ever drafts and suggests; it never produces a total and never approves.
  aiHelp: boolean;
  whatsapp: WhatsAppNumber;
  secretary: SecretaryInvite;
  steps: OnboardingStep[];
  startedAt: string;
  liveSince?: string;
  /// Figures the owner sees on a live church. A server would compute these;
  /// the local store does, in one place, for the same reason.
  userCount: number;
  activeUserCount: number;
  lastActivity: string;
  lastActivityDetail: string;
  messagesSentThisMonth: number;
  messagesDeliveredThisMonth: number;
};

export type OwnerState = {
  /// Bumped when the shape changes, so a stale browser reseeds instead of
  /// rendering against fields that no longer exist.
  version: number;
  churches: Church[];
  /// Things the owner does once, before the first church: register as a Meta
  /// Tech Provider, write the message templates.
  platformReady: { techProvider: boolean; templatesWritten: boolean };
};
