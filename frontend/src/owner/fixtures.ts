/*
  The three churches the owner screens start with.

  Invented, like everything in the design handoff: the names, numbers and
  figures are the kit's own fixtures, already committed in
  design/screens/owner/*.html. No real church, person or number appears
  here, and none may.

  Three churches on purpose, because the owner's list is only interesting when
  it holds more than one kind of thing: one stuck mid-onboarding, two live,
  and of the two live ones a problem brewing on one. A seed where everything
  is fine tests nothing.

  The figures hold together the way O5 requires: for every live church,
  delivered + retrying + failed equals sent, and `failedMessages` has exactly
  as many rows as the failed count.
*/

import foursquareCrest from "@/owner/assets/foursquare-crest.png";
import type { FailedMessage, OnboardingStep, OwnerState, Reminder } from "@/owner/types";

/*
  The same five steps for every church. Worded twice: a step is described one
  way before it starts and another way once it has happened. O2 lists them as
  things that will happen ("Connect the church's WhatsApp"); O3 reports them
  as things that did ("Number connected").
*/
const steps = (): OnboardingStep[] => [
  {
    id: "number-connected",
    titleBefore: "Connect the church's WhatsApp",
    title: "Number connected",
    detailBefore: "With the person named, using Meta's connect button",
    detail: "Connected with Meta.",
    state: "todo",
  },
  {
    id: "messages-approved",
    titleBefore: "Name and messages approved",
    title: "Name and messages approved",
    detailBefore: "Meta checks the name and the message wording",
    detail: "Meta has approved the display name and the message templates.",
    state: "todo",
  },
  {
    id: "payment-card",
    titleBefore: "Payment card on Meta",
    title: "Payment card on Meta",
    detailBefore: "The church pays Meta per message",
    detail:
      "Not added yet, so Meta won't deliver messages. Someone with admin access needs to add a card in the billing settings of the church's Meta business account.",
    state: "todo",
  },
  {
    id: "test-message",
    titleBefore: "Test message",
    title: "Test message",
    detailBefore: "Sent to you, from the church's number",
    detail: "Sent to you from the church's number once the card is added.",
    state: "todo",
  },
  {
    id: "secretary-login",
    titleBefore: "Secretary login sent",
    title: "Send Secretary login",
    detailBefore: "Then she adds everyone else",
    detail: "Unlocks after the test message arrives.",
    state: "todo",
  },
];

/// Marks the first `count` steps done and leaves the rest alone.
const completed = (count: number, over: Partial<OnboardingStep>[] = []): OnboardingStep[] =>
  steps().map((step, index) => ({
    ...step,
    state: index < count ? "done" : step.state,
    ...(over[index] ?? {}),
  }));

const DAY = 24 * 60 * 60 * 1000;

/*
  N days back, at a stated time of day. The time matters: without one every
  seeded row inherits whatever o'clock the app happens to be opened at, so
  a screen full of timestamps reads as the same minute repeated. The frames
  show a working day — a reminder at 2:30 PM, a message that failed at
  6:02 PM — and these are the frames' own times.
*/
const daysAgo = (days: number, hour = 9, minute = 0): string => {
  const date = new Date(Date.now() - days * DAY);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

const reminder = (
  id: string,
  type: Reminder["type"],
  daysBack: number,
  hour = 9,
  minute = 0,
): Reminder => ({
  id,
  type,
  sentAt: daysAgo(daysBack, hour, minute),
  channel: "email",
});

const failed = (
  id: string,
  label: string,
  recipientRole: string,
  maskedNumber: string,
  reason: FailedMessage["reason"],
  daysBack: number,
  hour = 9,
  minute = 0,
): FailedMessage => ({
  id,
  label,
  recipientRole,
  maskedNumber,
  reason,
  occurredAt: daysAgo(daysBack, hour, minute),
});


export const OWNER_STATE_VERSION = 4;

export const seedState = (): OwnerState => ({
  version: OWNER_STATE_VERSION,
  platformReady: { techProvider: true, templatesWritten: true },
  churches: [
    {
      id: "grace-assembly",
      name: "Grace Assembly, Enugu",
      shortName: "Grace Assembly",
      cityState: "Enugu, Enugu State",
      sundayServices: "1st Service 7:30 AM · 2nd Service 10:00 AM",
      status: "onboarding",
      aiHelp: true,
      whatsapp: {
        number: "+234 806 902 3315",
        displayName: "Grace Assembly Enugu",
        templatesApproved: 7,
        templatesTotal: 7,
      },
      metaAdminContact: {
        fullName: "Pastor Uche Obi",
        email: "uche.obi@graceassembly.ng",
        phone: "+234 803 225 6610",
      },
      secretary: {
        fullName: "Ngozi Eze",
        whatsappNumber: "+234 803 512 9047",
        username: "n.eze",
      },
      /*
        Stuck on the payment card, which is the interesting case: the first
        two steps are Meta's to approve and this one is the church's to do,
        so it is the step that goes quiet. O1 surfaces it as a grey "Waiting
        4 days" — grey, because the church is the one who must act, not the
        owner — and O3 explains that only somebody with admin on the
        church's Meta account can add it.
      */
      steps: completed(2, [{}, {}, { state: "block", blockedSince: daysAgo(4) }]),
      reminders: [reminder("r-ga-1", "step", 4, 9, 10), reminder("r-ga-2", "step", 2, 14, 30)],
      startedAt: daysAgo(5),
      userCount: 0,
      activeUserCount: 0,
      lastActivity: "—",
      lastActivityDetail: "Not live yet",
      recentActivity: [],
      messagesSentThisMonth: 0,
      messagesDeliveredThisMonth: 0,
      messagesRetryingThisMonth: 0,
      failedMessages: [],
    },
    {
      id: "foursquare-tbc",
      name: "Foursquare TBC, Lagos",
      shortName: "Foursquare TBC",
      cityState: "Lagos",
      // The actual tenant's own crest, already the asset the church-facing
      // kit draws its four accent colours from (design/assets/
      // foursquare-crest.png) — Foursquare TBC is the one church that has
      // already uploaded a logo, so this is what a real one looks like.
      logoUrl: foursquareCrest,
      sundayServices: "1st Service 7:30 AM · 2nd Service 10:00 AM",
      status: "live",
      aiHelp: true,
      whatsapp: {
        number: "+234 809 114 2200",
        displayName: "Foursquare TBC",
        templatesApproved: 7,
        templatesTotal: 7,
      },
      metaAdminContact: {
        fullName: "Deacon Femi Adeyemi",
        email: "femi.adeyemi@foursquaretbc.ng",
        phone: "+234 802 114 3398",
      },
      secretary: {
        fullName: "Bisi Ade",
        whatsappNumber: "+234 802 114 3398",
        username: "b.ade",
        sentAt: daysAgo(186, 10, 42),
        deliveredAt: daysAgo(186, 10, 42),
        signedInAt: daysAgo(0),
      },
      steps: completed(5),
      reminders: [],
      startedAt: daysAgo(190),
      liveSince: daysAgo(186),
      userCount: 14,
      activeUserCount: 12,
      lastActivity: "Today",
      lastActivityDetail: "Offering saved",
      recentActivity: [
        { id: "a-ft-1", what: "Offering saved", who: "Treasurer", at: daysAgo(0, 10, 12) },
        { id: "a-ft-2", what: "Bisi Ade signed in", who: "Secretary", at: daysAgo(0, 8, 40) },
        { id: "a-ft-3", what: "Weekly report sent", who: "To the Senior Pastor", at: daysAgo(14, 16, 0) },
        { id: "a-ft-4", what: "New Usher added", who: "By Bisi Ade", at: daysAgo(15, 11, 20) },
      ],
      messagesSentThisMonth: 86,
      messagesDeliveredThisMonth: 84,
      messagesRetryingThisMonth: 1,
      failedMessages: [
        failed("f-ft-1", "Weekly report ready", "Senior Pastor", "+234 802 *** 5530", "blocked", 4, 8, 5),
      ],
    },
    {
      id: "christ-the-good-shepherd",
      name: "Christ the Good Shepherd Evangelical Fellowship, Ibadan",
      shortName: "Christ the Good Shepherd",
      cityState: "Ibadan, Oyo State",
      sundayServices: "Sunday Service 9:00 AM",
      status: "live",
      aiHelp: false,
      whatsapp: {
        number: "+234 803 771 0045",
        displayName: "Christ the Good Shepherd Ibadan",
        templatesApproved: 7,
        templatesTotal: 7,
      },
      metaAdminContact: {
        fullName: "Pastor Daniel Akin",
        email: "d.akin@goodshepherdibadan.org",
        phone: "+234 803 771 0045",
      },
      secretary: {
        fullName: "Funmi Eze",
        whatsappNumber: "+234 812 990 4413",
        username: "f.eze",
        sentAt: daysAgo(95, 10, 42),
        deliveredAt: daysAgo(95, 10, 42),
        signedInAt: daysAgo(2),
      },
      steps: completed(5),
      reminders: [],
      startedAt: daysAgo(99),
      liveSince: daysAgo(95),
      // 26 days out from 5 Dec, inside the 30-day window the owner watches.
      cardExpiresAt: "2026-12-31T00:00:00.000Z",
      userCount: 9,
      activeUserCount: 9,
      lastActivity: "Yesterday",
      lastActivityDetail: "Weekly report approved",
      recentActivity: [
        { id: "a-cg-1", what: "Weekly report approved", who: "Senior Pastor", at: daysAgo(0, 9, 5) },
        { id: "a-cg-2", what: "Offering approved", who: "Senior Pastor", at: daysAgo(4, 19, 40) },
      ],
      messagesSentThisMonth: 226,
      messagesDeliveredThisMonth: 222,
      messagesRetryingThisMonth: 1,
      failedMessages: [
        failed("f-cg-1", "Setup link", "Usher", "+234 816 *** 4410", "number-not-on-whatsapp", 2, 18, 2),
        failed("f-cg-2", "Report returned", "Department Leader", "+234 705 *** 2281", "phone-off", 3, 11, 15),
        failed("f-cg-3", "Offering approved", "Treasurer", "+234 809 *** 1172", "phone-off", 4, 19, 40),
      ],
    },
  ],
  notifications: [
    {
      id: "n-1",
      type: "stuck",
      title: "Grace Assembly has waited 4 days on step 3",
      detail: "No payment card on Meta yet. Last reminder went by email.",
      createdAt: daysAgo(0, 9, 0),
      churchId: "grace-assembly",
    },
    {
      id: "n-2",
      type: "card-expiring",
      title: "Card expires 31 Dec at Christ the Good Shepherd",
      detail: "The church's messages stop if it runs out.",
      body: [
        "The payment card on the church's Meta account expires on 31 December. If it runs out, the church's WhatsApp messages stop, including setup links and approvals.",
        "Only their Meta admin contact can update the card, so the fix is an email to them.",
      ],
      createdAt: daysAgo(0, 8, 30),
      churchId: "christ-the-good-shepherd",
    },
    {
      id: "n-3",
      type: "message-failed",
      title: "A setup link didn't arrive at Christ the Good Shepherd",
      detail: "The Usher's number isn't on WhatsApp.",
      createdAt: daysAgo(1, 18, 2),
      churchId: "christ-the-good-shepherd",
    },
    {
      id: "n-4",
      type: "reminder-sent",
      title: "Reminder emailed to Pastor Uche",
      detail: "Grace Assembly, Enugu · payment card on Meta",
      createdAt: daysAgo(1, 14, 30),
      readAt: daysAgo(1, 14, 30),
      churchId: "grace-assembly",
    },
    {
      id: "n-5",
      type: "monthly-summary",
      title: "November delivery: 97% across 2 churches",
      detail: "Monthly summary. No church below 95%.",
      createdAt: daysAgo(4, 7, 0),
      readAt: daysAgo(4, 7, 0),
    },
    {
      id: "n-6",
      type: "meta-approval",
      title: "Meta approved Grace Assembly's name and messages",
      detail: "7 of 7 approved. Next: payment card.",
      createdAt: daysAgo(5, 16, 15),
      readAt: daysAgo(5, 16, 15),
      churchId: "grace-assembly",
    },
  ],
});

/*
  The longest church name in the seed is 54 characters, deliberately. The
  handoff asks every screen to be shown with a long church name, and a
  sidebar or a row that only ever met "Foursquare TBC" breaks the first time
  it meets this one.
*/
export const LONGEST_SEEDED_NAME = "Christ the Good Shepherd Evangelical Fellowship, Ibadan";
