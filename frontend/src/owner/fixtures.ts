/*
  The three churches the owner screens start with.

  Invented, like everything in the design handoff: the names, numbers and
  figures are the kit's own fixtures, already committed in
  design/source/v2-kit.js. No real church, person or number appears here, and
  none may.

  Three churches on purpose, because the owner's list is only interesting when
  it holds more than one kind of thing: one stuck mid-onboarding, two live,
  and of the two live ones a problem brewing on one. A seed where everything
  is fine tests nothing.
*/

import type { OnboardingStep, OwnerState } from "@/owner/types";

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
    detail: "The church keeps using WhatsApp Business on its phone.",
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
    detail: "Meta won't deliver messages until a card is on the account.",
    state: "todo",
  },
  {
    id: "test-message",
    titleBefore: "Test message",
    title: "Test message",
    detailBefore: "Sent to you, from the church's number",
    detail: "Sent to you from the church's number.",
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
const daysAgo = (days: number): string => new Date(Date.now() - days * DAY).toISOString();

export const OWNER_STATE_VERSION = 1;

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
        number: "0806 902 3315",
        displayName: "Grace Assembly Enugu",
        connectedBy: {
          name: "Pastor Uche Obi",
          email: "uche.obi@graceassembly.example",
          phone: "0806 902 3315",
        },
        templatesApproved: 7,
        templatesTotal: 7,
      },
      secretary: {
        fullName: "Ngozi Eze",
        whatsappNumber: "0803 512 9047",
        username: "n.eze",
      },
      /*
        Stuck on the payment card, which is the interesting case: the first
        two steps are Meta's to approve and this one is the church's to do,
        so it is the step that goes quiet. O1 surfaces it as "Stuck 4 days"
        and O3 explains that only somebody with admin on the church's Meta
        account can add it.
      */
      steps: completed(2, [
        {},
        {},
        { state: "block", blockedSince: daysAgo(4) },
      ]),
      startedAt: daysAgo(8),
      userCount: 0,
      activeUserCount: 0,
      lastActivity: "—",
      lastActivityDetail: "Not live yet",
      messagesSentThisMonth: 0,
      messagesDeliveredThisMonth: 0,
    },
    {
      id: "foursquare-tbc",
      name: "Foursquare TBC",
      shortName: "Foursquare TBC",
      cityState: "Lagos",
      sundayServices: "1st Service 7:30 AM · 2nd Service 10:00 AM",
      status: "live",
      aiHelp: true,
      whatsapp: {
        number: "0809 114 2200",
        displayName: "Foursquare TBC",
        connectedBy: {
          name: "Bisi Ade",
          email: "bisi.ade@foursquaretbc.example",
          phone: "0802 114 3398",
        },
        templatesApproved: 7,
        templatesTotal: 7,
      },
      secretary: {
        fullName: "Bisi Ade",
        whatsappNumber: "0802 114 3398",
        username: "b.ade",
        sentAt: daysAgo(186),
        deliveredAt: daysAgo(186),
        signedInAt: daysAgo(0),
      },
      steps: completed(5),
      startedAt: daysAgo(190),
      liveSince: daysAgo(186),
      userCount: 14,
      activeUserCount: 12,
      lastActivity: "Today",
      lastActivityDetail: "Sunday Offering saved",
      messagesSentThisMonth: 86,
      messagesDeliveredThisMonth: 84,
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
        number: "0803 771 0045",
        displayName: "Christ the Good Shepherd Ibadan",
        connectedBy: {
          name: "Tunde Ibrahim",
          email: "tunde.ibrahim@ctgs.example",
          phone: "0803 771 0045",
        },
        templatesApproved: 7,
        templatesTotal: 7,
      },
      secretary: {
        fullName: "Funmi Eze",
        whatsappNumber: "0812 990 4413",
        username: "f.eze",
        sentAt: daysAgo(95),
        deliveredAt: daysAgo(95),
        signedInAt: daysAgo(2),
      },
      steps: completed(5),
      startedAt: daysAgo(99),
      liveSince: daysAgo(95),
      userCount: 9,
      activeUserCount: 9,
      lastActivity: "Yesterday",
      lastActivityDetail: "Weekly report approved",
      messagesSentThisMonth: 226,
      messagesDeliveredThisMonth: 222,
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
