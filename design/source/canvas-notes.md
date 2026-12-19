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
