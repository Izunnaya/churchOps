/*
  The owner's data, in the browser.

  There is no owner API yet. Rather than block the screens on one, this holds
  the same shapes a server will send, in localStorage, and does every piece of
  arithmetic the screens show: how many churches are onboarding, which step a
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
  OnboardingStep,
  OnboardingStepId,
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

// --- reading --------------------------------------------------------------

export const findChurch = (state: OwnerState, id: string | undefined): Church | undefined =>
  state.churches.find((church) => church.id === id);

export const onboardingChurches = (state: OwnerState): Church[] =>
  state.churches
    .filter((church) => church.status === "onboarding")
    // Oldest first, "so nobody goes quiet" — a church that has been waiting
    // longest is the one most likely to have been forgotten.
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

export const liveChurches = (state: OwnerState): Church[] =>
  state.churches.filter((church) => church.status !== "onboarding");

/// "3 churches · 1 still onboarding", or just the count when none are.
export const churchesSummary = (state: OwnerState): string => {
  const total = state.churches.length;
  const onboarding = onboardingChurches(state).length;
  const churches = `${total} ${total === 1 ? "church" : "churches"}`;
  return onboarding === 0 ? churches : `${churches} · ${onboarding} still onboarding`;
};

export type StepProgress = {
  done: number;
  total: number;
  /// 1-based, for "step 3 of 5". The first step that is not done.
  currentNumber: number;
  blockedStep?: OnboardingStep;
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

/// Whole days since a step stalled. Floored, so "4 days" never flatters.
export const daysBlocked = (church: Church): number | null => {
  const blocked = church.steps.find((step) => step.state === "block");
  if (!blocked?.blockedSince) return null;
  return Math.floor((Date.now() - new Date(blocked.blockedSince).getTime()) / DAY);
};

export type Tone = "act" | "waiting" | "done" | "problem";

/// What a church's chip says, and which of the four meanings it carries.
export const churchChip = (church: Church): { tone: Tone; label: string } => {
  if (church.status === "paused") return { tone: "waiting", label: "Paused" };
  if (church.status === "live") return { tone: "done", label: "Live" };

  const stuck = daysBlocked(church);
  if (stuck !== null) {
    return { tone: "problem", label: `Stuck ${stuck} ${stuck === 1 ? "day" : "days"}` };
  }

  const { currentNumber, total } = stepProgress(church);
  return { tone: "act", label: `Step ${currentNumber} of ${total}` };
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

export type HealthTotals = {
  sent: number;
  delivered: number;
  failed: number;
  deliveredPercent: number | null;
};

export const healthTotals = (state: OwnerState): HealthTotals => {
  const sent = state.churches.reduce((total, c) => total + c.messagesSentThisMonth, 0);
  const delivered = state.churches.reduce((total, c) => total + c.messagesDeliveredThisMonth, 0);
  return {
    sent,
    delivered,
    failed: sent - delivered,
    // No messages is not 0% delivered, it is no answer. A church that has
    // sent nothing should not read as a church that is failing.
    deliveredPercent: sent === 0 ? null : Math.round((delivered / sent) * 100),
  };
};

/// A live church's own delivery health, by the same rule.
export const churchHealthChip = (church: Church): { tone: Tone; label: string } => {
  if (church.status === "onboarding") return { tone: "waiting", label: "Not live yet" };
  if (church.status === "paused") return { tone: "waiting", label: "Paused" };
  if (church.messagesSentThisMonth === 0) return { tone: "waiting", label: "Nothing sent yet" };

  const delivered = Math.round(
    (church.messagesDeliveredThisMonth / church.messagesSentThisMonth) * 100,
  );
  if (delivered < 90) return { tone: "problem", label: `${delivered}% delivered` };
  if (delivered < 97) return { tone: "act", label: `${delivered}% delivered` };
  return { tone: "done", label: "Healthy" };
};

// --- writing --------------------------------------------------------------

export type NewChurch = {
  name: string;
  shortName: string;
  cityState: string;
  sundayServices: string;
  aiHelp: boolean;
  whatsappNumber: string;
  whatsappDisplayName: string;
  connectedByName: string;
  connectedByEmail: string;
  secretaryFullName: string;
  secretaryWhatsappNumber: string;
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
        sundayServices: input.sundayServices,
        status: "onboarding",
        aiHelp: input.aiHelp,
        whatsapp: {
          number: input.whatsappNumber,
          displayName: input.whatsappDisplayName,
          connectedBy: {
            name: input.connectedByName,
            email: input.connectedByEmail,
            phone: input.whatsappNumber,
          },
          templatesApproved: 0,
          templatesTotal: seeded.whatsapp.templatesTotal,
        },
        secretary: {
          fullName: input.secretaryFullName,
          whatsappNumber: input.secretaryWhatsappNumber,
          username: usernameFor(input.secretaryFullName),
        },
        // Every step still to do. Nothing is assumed done because a form was
        // filled in — the whole point of the tracker is that Meta's approvals
        // and the church's payment card happen outside this app.
        steps: seeded.steps.map((step) => ({ ...step, state: "todo" as StepState })),
        startedAt: new Date().toISOString(),
        userCount: 0,
        activeUserCount: 0,
        lastActivity: "—",
        lastActivityDetail: "Not live yet",
        messagesSentThisMonth: 0,
        messagesDeliveredThisMonth: 0,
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

export const setStepState = (
  churchId: string,
  stepId: OnboardingStepId,
  state: StepState,
): void =>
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
    steps: c.steps.map((step) =>
      step.id === "secretary-login" ? { ...step, state: "done" } : step,
    ),
    secretary: {
      ...c.secretary,
      sentAt: now.toISOString(),
      deliveredAt: now.toISOString(),
      linkExpiresAt: expires.toISOString(),
    },
    messagesSentThisMonth: c.messagesSentThisMonth + 1,
    messagesDeliveredThisMonth: c.messagesDeliveredThisMonth + 1,
    lastActivity: "Today",
    lastActivityDetail: "Secretary login sent",
  }));

  return true;
};

export const setAiHelp = (churchId: string, aiHelp: boolean): void =>
  mapChurch(churchId, (church) => ({ ...church, aiHelp }));

export const setPaused = (churchId: string, paused: boolean): void =>
  mapChurch(churchId, (church) => ({
    ...church,
    status: paused ? "paused" : "live",
  }));
