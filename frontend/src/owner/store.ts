/*
  The owner's data, in the browser.

  There is no owner API yet. Rather than block the screens on one, this holds
  the same shapes a server will send, in localStorage, and does every piece of
  arithmetic the screens show: how many churches need attention, which step a
  church is stuck on and for how long, what proportion of messages were
  delivered, whether a Secretary's login may be sent yet.

  **All of it lives here and none of it lives in a component.** That is the
  same rule the server works under — "the backend owns every total" — and it
  is what makes this swappable later: replacing this file with API calls is a
  change of where figures come from, not an exercise in unpicking sums out of
  JSX.

  Writes go through `update`, which saves and then tells React. Reads go
  through `useOwnerState`, which subscribes. localStorage can be unavailable
  or full — a private window, a cleared profile — so every access is guarded
  and the worst case is a session that forgets, never one that crashes.
*/

import { useSyncExternalStore } from "react";
import { OWNER_STATE_VERSION, seedState } from "@/owner/fixtures";
import type {
  Church,
  FailedMessage,
  FailureReason,
  MetaAdminContact,
  OnboardingStepId,
  OwnerNotification,
  OwnerState,
  StepState,
} from "@/owner/types";

const STORAGE_KEY = "church-ops.owner";

// --- persistence ----------------------------------------------------------

const read = (): OwnerState => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as OwnerState;
      // A browser holding last week's shape reseeds rather than rendering
      // against fields that have since been renamed or dropped.
      if (parsed?.version === OWNER_STATE_VERSION) return parsed;
    }
  } catch {
    // Unreadable or unavailable. Fall through to the seed.
  }
  return seedState();
};

const write = (state: OwnerState): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Full, or storage is blocked. The session keeps working from memory and
    // forgets on reload, which is better than losing the screen.
  }
};

let current: OwnerState = read();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const update = (change: (state: OwnerState) => OwnerState): void => {
  current = change(current);
  write(current);
  for (const listener of listeners) listener();
};

/// The whole state, re-rendering the caller whenever it changes.
export const useOwnerState = (): OwnerState =>
  useSyncExternalStore(subscribe, () => current, () => current);

/// Back to the three seeded churches. The screens are for testing, and a
/// tester needs a way back to a known state after breaking something.
export const resetOwnerState = (): void => update(() => seedState());

// --- reading: churches ------------------------------------------------------

export const findChurch = (state: OwnerState, id: string | undefined): Church | undefined =>
  state.churches.find((church) => church.id === id);

const SKIP_WORDS = new Set(["the", "st", "st.", "of", "and"]);

/// Two letters from a church's name, for its avatar when it has no logo.
/// Skips small connecting words so "Christ the Good Shepherd" reads as
/// "CG", not the "the" that happens to come first.
export const churchInitials = (name: string): string =>
  name
    .split(/[\s,]+/)
    .filter((word) => word && !SKIP_WORDS.has(word.toLowerCase()))
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

export type StepProgress = {
  done: number;
  total: number;
  /// 1-based, for "step 3 of 5". The first step that is not done.
  currentNumber: number;
  blockedStep?: Church["steps"][number];
  complete: boolean;
};

export const stepProgress = (church: Church): StepProgress => {
  const done = church.steps.filter((step) => step.state === "done").length;
  const blockedStep = church.steps.find((step) => step.state === "block");
  return {
    done,
    total: church.steps.length,
    currentNumber: Math.min(done + 1, church.steps.length),
    blockedStep,
    complete: done === church.steps.length,
  };
};

const DAY = 24 * 60 * 60 * 1000;

/// Whole days an onboarding church has gone without the step it's on moving.
/// Anchored on when the current step stalled, or when the church started if
/// nothing has stalled yet — a church one day into step 1 is "waiting 1 day"
/// the same way one stuck on step 3 for a week is "waiting 7".
export const waitingDays = (church: Church): number => {
  const blocked = church.steps.find((step) => step.state === "block");
  const since = blocked?.blockedSince ?? church.startedAt;
  return Math.floor((Date.now() - new Date(since).getTime()) / DAY);
};

/// Whole days the current step has specifically been blocked, or null if
/// nothing is. Distinct from `waitingDays`, which never returns null.
export const daysBlocked = (church: Church): number | null => {
  const blocked = church.steps.find((step) => step.state === "block");
  if (!blocked?.blockedSince) return null;
  return Math.floor((Date.now() - new Date(blocked.blockedSince).getTime()) / DAY);
};

const CARD_WARNING_WINDOW_DAYS = 30;

/// Whether a live church's Meta card is close enough to expiry to be the
/// owner's problem. Everything else about a healthy church is the
/// Secretary's.
export const cardExpiringSoon = (church: Church): boolean => {
  if (!church.cardExpiresAt) return false;
  const daysLeft = Math.ceil((new Date(church.cardExpiresAt).getTime() - Date.now()) / DAY);
  return daysLeft <= CARD_WARNING_WINDOW_DAYS;
};

export const formatCardExpiry = (church: Church): string =>
  church.cardExpiresAt
    ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short" }).format(
        new Date(church.cardExpiresAt),
      )
    : "";

/*
  Dates and times, worded the way the owner screens print them.

  en-NG gives a lower-case meridiem ("6:02 pm") and puts a comma after the
  weekday ("Thu, 3 Dec"); the design does neither — it writes "Thu 3 Dec"
  and "6:02 PM", and keeps a single comma only between a date and the time
  that follows it.
*/
const upperMeridiem = (value: string): string => value.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());

/// "10:42 AM"
export const formatTime = (iso: string): string =>
  upperMeridiem(
    new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", hour12: true }).format(
      new Date(iso),
    ),
  );

/// "Thu 3 Dec"
export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short" })
    .format(new Date(iso))
    .replace(/,/g, "");

/// "today, 10:12 AM" on the day itself, "Tue 1 Dec" before it — the two
/// forms the canvas uses in O4's Recent activity.
export const formatActivityWhen = (iso: string): string => {
  const date = new Date(iso);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay ? `today, ${formatTime(iso)}` : formatDate(iso);
};

/// "Thu 3 Dec, 10:42 AM"
export const formatDateTime = (iso: string): string => `${formatDate(iso)}, ${formatTime(iso)}`;

/// A live church with a problem belongs in "Needs attention", not "Live" —
/// for now that problem is only an expiring card, but the check is isolated
/// so a second kind of live-church problem has one place to join it.
export const churchHasLiveProblem = (church: Church): boolean =>
  church.status === "live" && cardExpiringSoon(church);

/// Onboarding churches, longest waiting first, "so nobody goes quiet" — the
/// church that has been stuck longest is the one most likely to have been
/// forgotten.
export const onboardingChurches = (state: OwnerState): Church[] =>
  state.churches
    .filter((church) => church.status === "onboarding")
    .sort((a, b) => waitingDays(b) - waitingDays(a));

/// Live churches with a current problem, for the top of "Needs attention".
export const liveChurchesWithProblem = (state: OwnerState): Church[] =>
  state.churches.filter(churchHasLiveProblem);

/// Everything O1 puts under "Needs attention": every onboarding church, then
/// every live church with a problem.
export const needsAttentionChurches = (state: OwnerState): Church[] => [
  ...onboardingChurches(state),
  ...liveChurchesWithProblem(state),
];

/// Everything O1 puts under "Live": live churches with nothing currently
/// wrong with them. A church with a problem is listed once, in "Needs
/// attention", not twice.
export const healthyLiveChurches = (state: OwnerState): Church[] =>
  state.churches.filter((church) => church.status !== "onboarding" && !churchHasLiveProblem(church));

/// "3 churches · 2 need attention", or just the count when none do.
export const churchesSummary = (state: OwnerState): string => {
  const total = state.churches.length;
  const attention = needsAttentionChurches(state).length;
  const churches = `${total} ${total === 1 ? "church" : "churches"}`;
  return attention === 0 ? churches : `${churches} · ${attention} need attention`;
};

export type Tone = "act" | "waiting" | "done" | "problem";

/// The chip on an O1 row. Grey for an onboarding church — it is waiting on
/// the church, not on the owner — amber for a live church with a problem,
/// and green for a live church with none.
export const attentionChip = (church: Church): { tone: Tone; label: string } => {
  if (church.status === "onboarding") {
    const days = waitingDays(church);
    return { tone: "waiting", label: `Waiting ${days} ${days === 1 ? "day" : "days"}` };
  }
  if (church.status === "paused") return { tone: "waiting", label: "Paused" };
  if (churchHasLiveProblem(church)) {
    return { tone: "act", label: `Card expires ${formatCardExpiry(church)}` };
  }
  return { tone: "done", label: "Live" };
};

/// The chip on a church's own page: O3's header ("Waiting on church · step 3
/// of 5") and O4's ("Live" or "Paused").
export const churchChip = (church: Church): { tone: Tone; label: string } => {
  if (church.status === "paused") return { tone: "waiting", label: "Paused" };
  if (church.status === "live") return { tone: "done", label: "Live" };
  const { currentNumber, total } = stepProgress(church);
  return { tone: "waiting", label: `Waiting on church · step ${currentNumber} of ${total}` };
};

/*
  The gate the handoff states outright: "A church goes live only on its own
  WhatsApp. Nobody gets a login until its number is connected and its messages
  are approved." Every step before the login must be done — including the test
  message, which is the proof that the church's number can actually deliver.
*/
export const canSendSecretaryLogin = (church: Church): boolean =>
  church.steps
    .filter((step) => step.id !== "secretary-login")
    .every((step) => step.state === "done");

// --- reading: WhatsApp health -----------------------------------------------

export type HealthTotals = {
  sent: number;
  delivered: number;
  retrying: number;
  failed: number;
  deliveredPercent: number | null;
};

const totalsFor = (churches: Church[]): HealthTotals => {
  const sent = churches.reduce((total, c) => total + c.messagesSentThisMonth, 0);
  const delivered = churches.reduce((total, c) => total + c.messagesDeliveredThisMonth, 0);
  const retrying = churches.reduce((total, c) => total + c.messagesRetryingThisMonth, 0);
  return {
    sent,
    delivered,
    retrying,
    // Kept as sent minus the other two rather than counted separately, so
    // the identity O5 states — "delivered + retrying + failed must equal
    // sent" — holds by construction instead of by hoping three numbers agree.
    failed: sent - delivered - retrying,
    // No messages is not 0% delivered, it is no answer. A month that has not
    // started yet should not read as a church that is failing.
    deliveredPercent: sent === 0 ? null : Math.round((delivered / sent) * 100),
  };
};

/// Across every live church.
export const healthTotals = (state: OwnerState): HealthTotals =>
  totalsFor(state.churches.filter((c) => c.status !== "onboarding"));

/// One church's own figures, same shape as the platform totals.
export const churchHealthTotals = (church: Church): HealthTotals => totalsFor([church]);

/// A live church's own delivery health, by the same rule the chips use.
export const churchHealthChip = (church: Church): { tone: Tone; label: string } => {
  if (church.status === "onboarding") return { tone: "waiting", label: "Not live yet" };
  if (church.status === "paused") return { tone: "waiting", label: "Paused" };
  if (churchHasLiveProblem(church)) {
    return { tone: "act", label: `Card expires ${formatCardExpiry(church)}` };
  }
  if (church.messagesSentThisMonth === 0) return { tone: "waiting", label: "Nothing sent yet" };
  return { tone: "done", label: "Healthy" };
};

export type FailedMessageRow = FailedMessage & {
  churchId: string;
  churchName: string;
  /// O5's wide panel names the church in a 400px column, where the full
  /// registered name does not fit on one line.
  churchShortName: string;
};

/// Every failed message across every church, newest first — the list O5b
/// shows, and the thing O5's per-church "Failed" count is counted from.
export const allFailedMessages = (state: OwnerState): FailedMessageRow[] =>
  state.churches
    .flatMap((church) =>
      church.failedMessages.map((message) => ({
        ...message,
        churchId: church.id,
        churchName: church.name,
        churchShortName: church.shortName,
      })),
    )
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

export const FAILURE_REASON_COPY: Record<FailureReason, { label: string; fix: string }> = {
  "number-not-on-whatsapp": {
    label: "Number not on WhatsApp",
    fix: "The Secretary corrects the number, then resends.",
  },
  "phone-off": {
    label: "Phone off for 24 hours",
    fix: "Nothing to do. It's in their in-app Notifications.",
  },
  blocked: {
    label: "Blocked the church's number",
    fix: "Ask the church to have them unblock it.",
  },
};

/// Whether anything on the platform needs the owner's attention right now —
/// what the sidebar's WhatsApp health dot watches.
export const platformHasProblem = (state: OwnerState): boolean =>
  state.churches.some((church) => churchHasLiveProblem(church) || church.failedMessages.length > 0);

// --- reading: notifications --------------------------------------------------

export const sortedNotifications = (state: OwnerState): OwnerNotification[] =>
  [...state.notifications].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

export const unreadNotificationCount = (state: OwnerState): number =>
  state.notifications.filter((n) => !n.readAt).length;

/// Where a notification opens. A church-specific one keeps working after a
/// rename because it carries the church's id, not its name.
export const notificationHref = (notification: OwnerNotification): string => {
  switch (notification.type) {
    case "stuck":
    case "reminder-sent":
    case "meta-approval":
      return notification.churchId ? `/owner/churches/${notification.churchId}/connect` : "/owner";
    case "card-expiring":
      return notification.churchId ? `/owner/churches/${notification.churchId}` : "/owner";
    case "message-failed":
      return "/owner/whatsapp/failed";
    case "monthly-summary":
      return "/owner/whatsapp";
  }
};

/// What the panel's link says. The canvas draws only "Open church", on the
/// card-expiry one; the rest name their own destination rather than send
/// the owner somewhere unnamed.
export const notificationOpenLabel = (notification: OwnerNotification): string => {
  switch (notification.type) {
    case "stuck":
    case "reminder-sent":
    case "meta-approval":
      return "Open setup";
    case "card-expiring":
      return "Open church";
    case "message-failed":
      return "Open failed messages";
    case "monthly-summary":
      return "Open WhatsApp health";
  }
};

export const markNotificationRead = (id: string): void =>
  update((state) => ({
    ...state,
    notifications: state.notifications.map((n) =>
      n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n,
    ),
  }));

export const markAllNotificationsRead = (): void =>
  update((state) => ({
    ...state,
    notifications: state.notifications.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })),
  }));

// --- writing: churches -------------------------------------------------------

export type NewChurch = {
  name: string;
  shortName: string;
  cityState: string;
  sundayServices: string;
  logoName?: string;
  /// An object URL for the file the owner picked on O2. Session-only — the
  /// prototype never uploads an image, the same reasoning logoName already
  /// carries.
  logoUrl?: string;
  aiHelp: boolean;
  whatsappNumber: string;
  whatsappDisplayName: string;
  metaAdminContactName: string;
  metaAdminContactEmail: string;
  metaAdminContactPhone: string;
  secretaryFullName: string;
  secretaryWhatsappNumber: string;
};

const HONORIFICS = new Set([
  "pastor",
  "deacon",
  "deaconess",
  "dr",
  "mr",
  "mrs",
  "ms",
  "prophet",
  "evangelist",
  "apostle",
  "rev",
  "reverend",
]);

/// "1st", "2nd", "3rd", "4th" — for "This will be the 3rd reminder."
export const ordinal = (n: number): string => {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
};

/// The name to greet someone by, skipping a leading honorific — "Pastor
/// Uche Obi" is greeted as Uche, not as "Pastor". Several of the seeded
/// contacts carry one, and a plain `.split(" ")[0]` would address every
/// email and dialog title to "Pastor" instead of the person.
export const firstName = (fullName: string): string => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts.find((part) => !HONORIFICS.has(part.replace(/\.$/, "").toLowerCase()));
  return first ?? parts[0] ?? fullName;
};

/// A username from a full name: first initial, dot, surname. The same shape
/// the design shows ("Ngozi Eze" → "n.eze").
export const usernameFor = (fullName: string): string => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first || !last) return "";
  if (parts.length === 1) return first.toLowerCase();
  return `${first[0]}.${last}`.toLowerCase();
};

const slugFor = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export const addChurch = (input: NewChurch): string => {
  const id = slugFor(input.name) || `church-${Date.now()}`;
  // The seed's first church is the template for a new one: the same five
  // steps, the same template count. It is always present, but the compiler
  // cannot know that, and an empty seed should fail loudly rather than
  // silently produce a church with no steps.
  const seeded = seedState().churches[0];
  if (!seeded) throw new Error("The owner seed has no church to build from");

  update((state) => ({
    ...state,
    churches: [
      ...state.churches,
      {
        id,
        name: input.name,
        shortName: input.shortName || input.name,
        cityState: input.cityState,
        logoName: input.logoName,
        logoUrl: input.logoUrl,
        sundayServices: input.sundayServices,
        status: "onboarding",
        aiHelp: input.aiHelp,
        whatsapp: {
          number: input.whatsappNumber,
          displayName: input.whatsappDisplayName,
          templatesApproved: 0,
          templatesTotal: seeded.whatsapp.templatesTotal,
        },
        metaAdminContact: {
          fullName: input.metaAdminContactName,
          email: input.metaAdminContactEmail,
          phone: input.metaAdminContactPhone,
        },
        secretary: {
          fullName: input.secretaryFullName,
          whatsappNumber: input.secretaryWhatsappNumber,
          username: usernameFor(input.secretaryFullName),
        },
        // Every step still to do. Nothing is assumed done because a form was
        // filled in — the whole point of the tracker is that Meta's approvals
        // and the church's payment card happen outside this app.
        steps: seeded.steps.map((step) => ({ ...step, state: "todo" as StepState, blockedSince: undefined })),
        reminders: [],
        startedAt: new Date().toISOString(),
        userCount: 0,
        activeUserCount: 0,
        lastActivity: "—",
        lastActivityDetail: "Not live yet",
        messagesSentThisMonth: 0,
        messagesDeliveredThisMonth: 0,
        messagesRetryingThisMonth: 0,
        failedMessages: [],
        /// A church added a moment ago has not done anything yet.
        recentActivity: [],
      },
    ],
  }));

  return id;
};

const mapChurch = (id: string, change: (church: Church) => Church) =>
  update((state) => ({
    ...state,
    churches: state.churches.map((church) => (church.id === id ? change(church) : church)),
  }));

const addNotification = (
  state: OwnerState,
  notification: Omit<OwnerNotification, "id" | "createdAt">,
): OwnerState => ({
  ...state,
  notifications: [
    ...state.notifications,
    { ...notification, id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, createdAt: new Date().toISOString() },
  ],
});

export const setStepState = (churchId: string, stepId: OnboardingStepId, state: StepState): void =>
  mapChurch(churchId, (church) => ({
    ...church,
    steps: church.steps.map((step) =>
      step.id === stepId
        ? {
            ...step,
            state,
            blockedSince: state === "block" ? (step.blockedSince ?? new Date().toISOString()) : undefined,
          }
        : step,
    ),
  }));

/*
  Sending the login is the one write that changes a church's status, so it
  refuses rather than trusting the screen to have hidden the button. A guard
  that only exists in the interface is not a guard.
*/
export const sendSecretaryLogin = (churchId: string): boolean => {
  const church = findChurch(current, churchId);
  if (!church || !canSendSecretaryLogin(church)) return false;

  const now = new Date();
  const expires = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  mapChurch(churchId, (c) => ({
    ...c,
    status: "live",
    liveSince: now.toISOString(),
    steps: c.steps.map((step) => (step.id === "secretary-login" ? { ...step, state: "done" } : step)),
    secretary: {
      ...c.secretary,
      sentAt: now.toISOString(),
      deliveredAt: now.toISOString(),
      linkExpiresAt: expires.toISOString(),
    },
    lastActivity: "Today",
    lastActivityDetail: "Secretary login sent",
  }));

  return true;
};

/// Resending cancels the old link and starts a new 48 hours — the same
/// write as sending the first one, since nothing about a resend is special
/// except that the church is already live.
export const resendSecretaryLogin = (churchId: string): void => {
  const now = new Date();
  const expires = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  mapChurch(churchId, (c) => ({
    ...c,
    secretary: {
      ...c.secretary,
      sentAt: now.toISOString(),
      deliveredAt: now.toISOString(),
      signedInAt: undefined,
      linkExpiresAt: expires.toISOString(),
    },
  }));
};

export const setAiHelp = (churchId: string, aiHelp: boolean): void =>
  mapChurch(churchId, (church) => ({ ...church, aiHelp }));

export const setPaused = (churchId: string, paused: boolean): void =>
  mapChurch(churchId, (church) => ({ ...church, status: paused ? "paused" : "live" }));

export const setWhatsAppNumber = (churchId: string, number: string): void =>
  mapChurch(churchId, (church) => ({ ...church, whatsapp: { ...church.whatsapp, number } }));

/// A step reminder (O3a) or a card-expiry one (O5c/O3a on a live church).
/// Both log to the church's own history and both tell the owner they did it,
/// the same way O7 lists "Reminder sent" as one of its six notification
/// types.
export const sendReminder = (churchId: string, type: "step" | "card-expiry"): void => {
  const church = findChurch(current, churchId);
  if (!church) return;
  const now = new Date().toISOString();

  update((state) => ({
    ...addNotification(state, {
      type: "reminder-sent",
      title:
        type === "step"
          ? `Reminder emailed to ${firstName(church.metaAdminContact.fullName)}`
          : `Card-expiry email sent to ${firstName(church.metaAdminContact.fullName)}`,
      detail:
        type === "step"
          ? `${church.name} · payment card on Meta`
          : `${church.name} · card expires ${formatCardExpiry(church)}`,
      churchId,
    }),
    churches: state.churches.map((c) =>
      c.id === churchId
        ? {
            ...c,
            reminders: [
              ...c.reminders,
              { id: `r-${Date.now()}`, type, sentAt: now, channel: "email" as const },
            ],
          }
        : c,
    ),
  }));
};

/// The step reminder's text, in BLOCKED_STEP_REASON's words — shared by O1's
/// row action, O3's own "Send reminder", and O3a, so the same church says
/// the same thing in the email wherever the button is pressed.
const BLOCKED_STEP_REASON: Record<OnboardingStepId, string> = {
  "number-connected": "the church's number has not been connected to WhatsApp yet",
  "messages-approved": "Meta is still checking the display name and the message wording",
  "payment-card": "Meta needs a payment card on the church's Meta business account before it will deliver messages",
  "test-message": "the test message has not arrived yet",
  "secretary-login": "everything else is done and the Secretary's login can go out",
};

export const reminderEmailContent = (church: Church): { subject: string; body: string } => {
  const blocked = church.steps.find((step) => step.state === "block");
  const greeting = firstName(church.metaAdminContact.fullName);
  return {
    subject: `${church.shortName} WhatsApp: one step left`,
    body: `Hello ${greeting},\n\n${church.shortName}'s WhatsApp is almost ready. ${
      blocked ? BLOCKED_STEP_REASON[blocked.id] : "One step is still outstanding"
    }.\n\nOnce it's done, we'll send a test message and then the Secretary's login.`,
  };
};

export const cardExpiryEmailContent = (church: Church): { subject: string; body: string } => {
  const greeting = firstName(church.metaAdminContact.fullName);
  return {
    subject: `Your church's WhatsApp card expires ${formatCardExpiry(church)}`,
    body: `Hello ${greeting},\n\nThe payment card on ${church.shortName}'s Meta account expires on ${formatCardExpiry(
      church,
    )}. When it does, Meta stops delivering the church's WhatsApp messages, including offering approvals and reports.\n\nTo update it, open the church's Meta Business settings, go to Billing and payments, and add a new card.`,
  };
};

export const changeMetaAdminContact = (churchId: string, contact: MetaAdminContact): void =>
  mapChurch(churchId, (church) => ({ ...church, metaAdminContact: contact }));

export const changeSecretary = (churchId: string, fullName: string, whatsappNumber: string): void => {
  const now = new Date();
  const expires = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  // The prototype has no record of other users to keep, so "her account and
  // other roles stay as they are" (the handoff's own words for what changing
  // the Secretary does to the person being replaced) is not something this
  // local store can represent — there is nowhere else for that person to
  // keep existing. What it can do, and does, is not pretend the old
  // Secretary's account was deleted: it is simply not modelled here yet.
  mapChurch(churchId, (church) => ({
    ...church,
    secretary: {
      fullName,
      whatsappNumber,
      username: usernameFor(fullName),
      sentAt: now.toISOString(),
      deliveredAt: now.toISOString(),
      linkExpiresAt: expires.toISOString(),
    },
  }));
};

export type EditableChurchDetails = {
  name: string;
  shortName: string;
  cityState: string;
  logoName?: string;
  logoUrl?: string;
};

/// Short name, city and logo change immediately. A changed church name does
/// not — it waits for Meta, the same as the display name it drives, which is
/// what O4c and O4d show: the record keeps its old name until the rename in
/// `whatsapp.pendingDisplayName` is approved.
export const editChurchDetails = (churchId: string, input: EditableChurchDetails): void =>
  mapChurch(churchId, (church) => {
    const renaming = input.name.trim() !== church.name && church.status !== "onboarding";
    return {
      ...church,
      shortName: input.shortName || input.name,
      cityState: input.cityState,
      logoName: input.logoName,
      logoUrl: input.logoUrl ?? church.logoUrl,
      name: renaming ? church.name : input.name,
      whatsapp: renaming
        ? { ...church.whatsapp, pendingDisplayName: { name: input.name.trim(), sentAt: new Date().toISOString() } }
        : church.whatsapp,
    };
  });

export const cancelNameChange = (churchId: string): void =>
  mapChurch(churchId, (church) => ({
    ...church,
    whatsapp: { ...church.whatsapp, pendingDisplayName: undefined },
  }));

/*
  Not on any screen. Meta's approval happens outside this app, and without
  some way to move it along here a renamed church would wait for ever and
  the rest of that journey could never be reached. Kept as a plain write
  rather than a dialog, the same way ConnectWhatsAppPage's own "sample data
  only" section moves the four steps that happen at Meta or at the church.
*/
export const approveNameChange = (churchId: string): void =>
  mapChurch(churchId, (church) => {
    if (!church.whatsapp.pendingDisplayName) return church;
    const name = church.whatsapp.pendingDisplayName.name;
    return {
      ...church,
      name,
      whatsapp: { ...church.whatsapp, displayName: name, pendingDisplayName: undefined },
    };
  });
