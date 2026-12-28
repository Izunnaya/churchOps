/*
  The three churches the owner screens start with.

  Invented, like everything in the design handoff: the names, numbers and
  figures are the kit's own fixtures, already committed in
  design/screens/owner/*.html. No real church, person or number appears
  here, and none may.

  Three churches on purpose, because the owner's list is only interesting when
  it holds more than one kind of thing: one still being set up and two live.

  **Nothing here has sent a WhatsApp message, and nothing here is about
  WhatsApp at all (28 December).** It would be easy to seed a month of traffic
  — the frames do — but nothing in this platform is connected to WhatsApp, so
  every count would be invented twice over: invented as sample data, and
  invented as a claim that a service nobody has switched on has run. The screens
  read these absences and print "Not connected yet".

  Gone with them, because DEC-28 removed the things they described rather than
  merely leaving them unknown: the five-step onboarding tracker, each church's
  own WhatsApp number and display name, its Meta admin contact, its payment card
  on Meta, the reminders emailed to that contact, and the owner's six
  notifications — which between them reported a delivery rate, a Meta approval,
  an expiring card, a reminder and a failed message, not one of which happens.
*/

import foursquareCrest from "@/owner/assets/foursquare-crest.png";
import type { OwnerState } from "@/owner/types";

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

export const OWNER_STATE_VERSION = 6;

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
      secretary: {
        fullName: "Ngozi Eze",
        whatsappNumber: "+234 803 512 9047",
        username: "n.eze",
      },
      steps: [],
      reminders: [],
      startedAt: daysAgo(5),
      userCount: 0,
      activeUserCount: 0,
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
      secretary: {
        fullName: "Bisi Ade",
        whatsappNumber: "+234 802 114 3398",
        username: "b.ade",
        sentAt: daysAgo(186, 10, 42),
        deliveredAt: daysAgo(186, 10, 42),
        signedInAt: daysAgo(0),
      },
      steps: [],
      reminders: [],
      startedAt: daysAgo(190),
      liveSince: daysAgo(186),
      userCount: 14,
      activeUserCount: 12,
      messagesSentThisMonth: 0,
      messagesDeliveredThisMonth: 0,
      messagesRetryingThisMonth: 0,
      failedMessages: [],
    },
    {
      id: "christ-the-good-shepherd",
      name: "Christ the Good Shepherd Evangelical Fellowship, Ibadan",
      shortName: "Christ the Good Shepherd",
      cityState: "Ibadan, Oyo State",
      sundayServices: "Sunday Service 9:00 AM",
      status: "live",
      aiHelp: false,
      secretary: {
        fullName: "Funmi Eze",
        whatsappNumber: "+234 812 990 4413",
        username: "f.eze",
        sentAt: daysAgo(95, 10, 42),
        deliveredAt: daysAgo(95, 10, 42),
        signedInAt: daysAgo(2),
      },
      steps: [],
      reminders: [],
      startedAt: daysAgo(99),
      liveSince: daysAgo(95),
      userCount: 9,
      activeUserCount: 9,
      messagesSentThisMonth: 0,
      messagesDeliveredThisMonth: 0,
      messagesRetryingThisMonth: 0,
      failedMessages: [],
    },
  ],
  notifications: [],
});

/*
  The longest church name in the seed is 54 characters, deliberately. The
  handoff asks every screen to be shown with a long church name, and a
  sidebar or a row that only ever met "Foursquare TBC" breaks the first time
  it meets this one.
*/
export const LONGEST_SEEDED_NAME = "Christ the Good Shepherd Evangelical Fellowship, Ibadan";
