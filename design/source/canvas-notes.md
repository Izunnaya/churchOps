# Notes on the canvas, as written there (17 Dec 2026)

## Design decisions

Design decisions, platform owner screens

Look: one page frame, no boxes. Sections are a heading and a hairline, 48 to 56px apart. One primary button per screen; everything else is a text link. Status chips always icon + label. Type sizes 12, 14, 16, 18, 20, 24, 28, 32 only.

Churches: one "Needs attention" list holds stuck onboarding and live churches with problems, each with its fix on the row.
Colour: amber = you must act, grey = waiting on others, green = done, red = problem.
Church detail: delivery rate is a headline figure. Change number and Pause sit under More actions on purpose.
WhatsApp health: figures add up (306 + 2 + 4 = 312). Problems first. Failures open on their own page, each with the reason and the fix.
Login sent: full expiry date, resend from here, "Open church" instead of "Done".
Notifications: grouped by day; unread is bold, tinted and dotted. Each item opens its record.

Open: how owner alerts reach you outside the app (in-app only or email).

WhatsApp, 17 Dec: every church sends from the one Church Operations number. Church detail shows who turned alerts on, the daily limit and spend. WhatsApp health shows the number's quality rating, messaging limit and approved wording. The per-church screens are parked on their own page.

## Redesign, 14 Dec

Redesign, 14 Dec

Same screens, links and flows. Changed: bigger, bolder page titles; section headings as small mono capitals with counts; figures and phone numbers in IBM Plex Mono; every status as a tinted pill with icon; amber or grey rails on rows that need attention; delivery rate as its own figure; 5-step progress on Connect; Cancel as a text link; hover and focus states; fixed primary button hover.

Dark mode: every new colour has a dark value. Each artboard has a Theme tweak (Light, Dark, System). The Dark mode page shows every screen in dark.

## Wide monitors

Wide monitors

Below 1600px wide: the desktop screens above, content up to 880px.
From 1600px: screens with a list or table get a panel on the right instead of stretching lines across the screen. Churches shows the selected church. Church detail moves People to the right and adds Recent activity. WhatsApp health shows the failures next to the table. Notifications opens the selected one beside the list.
Page margins go from 64 to 80px. Content stops at 1600px; on wider screens it stays next to the sidebar.
Type sizes don't grow, dialogs stay the same size, and mobile is unchanged.
Recent activity on Church detail is new: the entries here are sample data.

## Before WhatsApp is connected (28 Dec)

Before WhatsApp is connected, 28 Dec

The figures on these screens are sample data. Nothing is connected to WhatsApp yet, so the product must not show them as fact.

Church detail, WhatsApp alerts: keep the section and its rows, and show "Not connected yet" wherever a figure would go — members opted in, daily limit, spend, delivery. The "Sent from" chip reads "Not connected", grey, not a green "Sending". "Own number · Later" is unchanged. Wiring real data later is a value swap, not a redraw.

Send login and Change Secretary: both disabled, with one line underneath — "A login can't be sent until WhatsApp is connected." No invite link is generated, because DEC-18's link lifetime is undecided.

Same rule everywhere else: no invented delivery rate, no "Healthy" chip for a service that isn't connected, no 0% shown as a figure. Absent is the honest rendering.

## Decisions of 28 Dec

Decisions of 28 Dec

Four things settled while building the screens to the note above. Each came out of the code meeting a case the canvas had not drawn.

**Login sent (O6): the message comes from Church Operations.** The preview used to draw the sender as the church's own business account, with its initials and "Business account" under it. There is no per-church WhatsApp identity, so that sender was a claim. The sender now reads "Church Operations"; the body still speaks about the church, matching O4's "worded as us telling members about their church". **This overrides the older O6 note that the message never mentions the platform** — a false sender is worse than a visible one.

**A church set up today reads "Set up today", not "Waiting 0 days".** The row and the wide panel print the days a church has been waiting; every church created today showed "Waiting 0 days", which is the common case right after Add a church. The canvas never met it because its fixture had been waiting four days.

**Church detail has three figures, not four.** The canvas draws "Last activity · Offering saved" as the second stat. It is not built and should not be: DEC-15 says an operator sees metadata only, never what happened inside a church, and a summary of it is still what happened inside a church. The other three stand.

**"Own number · Later" stays.** DEC-28's prose says per-church numbers are not coming back, which reads as a reason to delete the row. It stays, because the canvas draws it and the parked page's own note calls it the slot those screens would plug back into. The row sets an expectation; it does not promise a date.

Also, not a screen: editing a church saves its name, short name and city to the server. A rename does not move the church's slug — the slug is identity, and shifting it under a correction to a spelling would move the church out from under anything holding the old one. City is required when editing, as it is when creating; only the short name can be cleared.
