# Owner screens: implementation plan

Written 14 Dec 2026, reconciled against the 17 Dec export on 17 Dec 2026, for the engineer
(or model) implementing the platform owner screens. **Read this file end to end before
changing any code.**

**What changed on 17 December.** Every church now sends from the one Church Operations
number instead of its own, so six screens that existed only to connect a church's own number
are parked: Phase 3 in full, step 4.5 and step 5.4. Five screens are new and have frames but
no behaviour spec, and are Phases 8 to 12 below. Seven screens gained a 1920px layout, which
is Phase 13. The frames were renamed in the same export, so the filenames in the phases below
are the new ones. Read the five canvas notes dated 16 and 17 Dec in
`design/source/canvas-notes.md` before starting anything: they carry decisions
this plan's older sections predate.

**What changed on 21 December (DEC-28).** The one-number world is final: the per-church
WhatsApp number is not coming back, and nor is the Meta admin contact who existed to approve
one. That resolves a conflict this plan carried from 17 December, where Phase 3 was parked
because "there is no church number to connect, no Meta admin to chase" while Phase 2 still
said the Add a church screen was "unchanged" and still collected both. **Phase 2 was wrong and
is corrected below.** Also gone: the five-step onboarding tracker, four of whose steps were
steps of connecting a church's own number, and with it the `ChurchOnboardingStep` table.

**What changed on 28 December.** Michael settled what these screens show while nothing is
connected to WhatsApp, and it is recorded on the canvas as the note "Before WhatsApp is
connected, 28 Dec". **Honest absences:** keep the canvas's structure, but every figure with no
source reads "Not connected yet" rather than a number, and the "Sent from" chip is a neutral
"Not connected" rather than a green "Sending". No invented delivery rate, no "Healthy" chip for
a service that is not connected, no 0% or 0/0 rendered as a figure. **Send login and Change
Secretary are disabled**, each with the line "A login can't be sent until WhatsApp is
connected"; no invite link is generated, because DEC-18's link lifetime is still undecided.
Phase 4.1 below predates both the 17 December and the 21 December changes and still lists a
Meta admin contact row and a Change WhatsApp number action — **both are gone; take O4 from the
canvas, not from 4.1.**

**The export in `design/screens/owner/` lags the canvas, and on two screens it is now wrong.**
`add-a-church-desktop.html` still shows six sections and a five-step rail. The canvas's O1 has
no onboarding state at all. Check a screen against the canvas before building it — see the
source-of-truth order below, which has changed for this reason.

## What this is

The owner screens O1–O7 already exist in `frontend/src/owner/`. They were built on 4–5 Dec
against the older export, where the O screens lived inside `design/source/v2-kit.js`. On
14 Dec the owner screens were re-exported into their own folder, `design/screens/owner/`,
in a lighter visual treatment with an exact token set, and on 17 Dec that export was replaced
in place. The code is close but not faithful to it.

So this is **not a greenfield build**. It is: bring the existing owner screens to the new
design, one screen at a time, starting with the foundations every screen shares.

## Source of truth, in order

**Changed 21 December.** The local export used to sit at the top of this list for copy and
layout. It is an export, it lags, and following it is how O2 came to be built with two
sections that describe nothing. The canvas now wins, as CLAUDE.md already said it did.

1. **The design canvas**, "Church Ops: all journeys" —
   `https://claude.ai/artifact/4soh9iuNonDTZCZuR8wsid`. Read its artboards with the Artifact
   tool: `list` with `scope: "files"`, then `read` a `project/*.dc.html`. **Where it and the
   export disagree, it wins, and it is read-only to us** — fix the app to match it, not the
   other way round.
2. `design/Owner journey spec.md` — what each screen does, what each button does, what data
   it needs. Behaviour comes from here **where the canvas has not changed it**. It is dated
   4 December and predates both the one-number decision and the import flow.
3. `design/screens/owner/*.html` — the frames, as a convenience for tokens, spacing and
   sizes. Open `design/index.html` through a local web server and click through. That index
   references all 78 live frames; **a frame it does not reference is not a live screen**, and
   `design/screens/owner/parked/` is excluded from it deliberately. **Do not take copy or
   section structure from here without checking the canvas.**
3. `design/source/canvas-notes.md` — the canvas's own notes, including the three written on
   16 and 17 Dec that settle the import flow, the Secretary's form and the message wording.
   Where these and the 4 Dec journey spec disagree, **these are newer and win.**
4. `design/README.md` — the design rules carried into code.
5. `CLAUDE.md` and `docs/CONVENTIONS.md` — how code in this repo must be written.

Where this plan and a design frame disagree, the frame wins — except where this plan says
"deliberate deviation", which marks a point Michael has decided directly.

## Rules that apply to every step

- **The mockups are mockups.** Build real components. Never copy inline styles out of the
  HTML into JSX. Take values from them; take structure from the component you already have.
- **Do not invent.** If a state, a string or a behaviour is not in the spec or a frame, stop
  and ask. Do not fill the gap.
- **One screen is one commit.** Each phase below is a reviewable unit and becomes its own PR.
  Do not batch several phases into one commit. Commit messages are written as Michael, in his
  voice, with **no `Co-Authored-By` trailer and no tool attribution.**
- **Verify in the browser before calling a step done.** Every screen in four combinations:
  light desktop, dark desktop, light mobile (390px), dark mobile. The design ships all four
  as separate files; compare against the matching one.
- **Never surface** the words tenant, JWT, API, transaction or RBAC — or a raw error — to the
  owner. The owner screens are still UI over invented local data. The one exception is
  sign-in: `PlatformOperator`, `/api/owner/auth` and its middleware exist on the server as of
  16 Dec, and no owner account is seeded, so nothing behind the screens answers yet.
- `README.md` keeps pace with the code in the same slice, and claims nothing that doesn't work.

## The Foursquare logo (deliberate deviation — Michael, 14 Dec)

The design frames draw Foursquare TBC with plain "FT" initials, and `O4c` even carries the
line "No logo yet, so the initials are used." **That is wrong for this tenant and must not be
copied.**

Foursquare TBC has a real crest, already in the repo at
`frontend/src/owner/assets/foursquare-crest.png` and already wired into the fixture
(`frontend/src/owner/fixtures.ts`, `logoUrl: foursquareCrest`).

- The churches list (O1) **must** show the crest for Foursquare TBC, not initials. This works
  today — do not regress it while restyling the row.
- `ChurchAvatar` keeps its two states: logo when the church has one, initials when it doesn't.
  Grace Assembly ("GA") and Christ the Good Shepherd ("CG") have no logo and keep initials.
- On O4c, the logo field must reflect reality per church: for a church **with** a logo, show
  the logo and an action to replace it, **not** the mockup's "No logo yet" sentence. For a
  church without one, the mockup's copy is correct.

---

# Phase 0 — Foundations — DONE 20 Dec 2026

Every screen depends on this phase. **Do it first, in full, as one commit.** Restyling a
screen before the tokens are right means doing that screen twice.

**Audited 20 December, and almost all of it had already been built.** 0.1 to 0.6 were in place:
IBM Plex Mono is loaded with a `--font-mono` token, every colour below matches the design hex
in both themes, `SectionHeader` exists and renders mono uppercase, the primary button uses
`--color-owner-button` (and in dark mode `#3b5bdb`, not the accent — the bug 0.5 names), the
progress bar uses `--color-owner-mark-amber`, the `act` chip uses a credit-card icon, the dialog
is 540px at 32px padding and 16px radius, the sidebar is 240px at `28px 16px`, and the mobile
tab bar is a stacked 64px bar with a 3px top indicator.

**One real gap, now fixed.** The desktop content column was capped at 880px where the frame
leaves 912px (1280 artboard − 240 sidebar − 64 padding × 2), so every desktop screen was 32px
narrower than the design.

Verified by measuring the running app rather than reading the code: content 912px, main padding
`48px 64px 64px`, sidebar 240px / `28px 16px`, h1 32px/40px/700 at `-0.8px` tracking on desktop
and 28px/36px/700 on mobile, section headers 12px/600 IBM Plex Mono uppercase at `0.96px`, and
in light mode `--color-owner-mark-amber` `#d97706` distinct from the `#9a4a00` amber text.

**Note for anyone following 0.7:** it names `O1-churches-desktop.html`. The frames were renamed
to lowercase in the 17 Dec export, so the file is `o1-churches-desktop.html`.

Files: `frontend/index.html`, `frontend/src/index.css`, `frontend/src/owner/components/*`,
`frontend/src/owner/OwnerLayout.tsx`.

## 0.1 Load IBM Plex Mono

The new design uses **two** families: IBM Plex Sans for everything, and **IBM Plex Mono** for
section labels and figures. Only Sans is loaded today (`frontend/index.html`).

- Add IBM Plex Mono at weight 600 to the existing Google Fonts link.
- Add a `--font-mono` theme token in `index.css` set to
  `"IBM Plex Mono", ui-monospace, monospace`.

Without this, every section label and figure in Phase 1 onward will render in the wrong face.

## 0.2 Re-sync the owner colour tokens to the exact design values

The current `--color-owner-*` values in `frontend/src/index.css` were eyeballed from the older
export and are systematically off — a warmer, browner palette than the design's. Replace the
values with the design's exact hexes. Keep the existing token *names* where one already maps;
add the four new ones.

| Design var | Light | Dark | Token in `index.css` |
|---|---|---|---|
| `--txt` | `#1B1B19` | `#ECECEA` | `--color-owner-ink` |
| `--txt2` | `#43433F` | `#C9C9C5` | `--color-owner-ink-2` |
| `--mut` | `#5E5E58` | `#A3A39D` | `--color-owner-ink-3` |
| `--faint` | `#767670` | `#8C8C86` | `--color-owner-ink-4` |
| `--bg` | `#FFFFFF` | `#111214` | page background |
| `--raised` | `#FFFFFF` | `#1B1D21` | `--color-owner-surface` |
| `--side` | `#F7F7F5` | `#0C0D0F` | `--color-owner-sidebar` |
| `--fill` | `#F1F1EE` | `#1F2126` | `--color-owner-avatar-bg`, `--color-owner-sunken` |
| `--line` | `#ECECE8` | `#25272C` | `--color-owner-line` |
| `--line2` | `#D9D9D3` | `#3A3D44` | `--color-owner-line-2` |
| `--ac` | `#2547C9` | `#7C9CFF` | `--color-owner-accent-blue` |
| `--ac-h` | `#1A36A0` | `#A5B8FF` | `--color-owner-accent-blue-dark` |
| `--ac-bg` | `#F3F6FE` | `#161A2E` | `--color-owner-tint-blue` |
| `--ok` | `#15803D` | `#4ADE80` | `--color-owner-state-done-ink` |
| `--ok-bg` | `#E8F5EC` | `#10281A` | `--color-owner-state-done-bg` |
| `--warn` | `#9A4A00` | `#FBBF24` | `--color-owner-state-act-ink` |
| `--warn-bg` | `#FFEFC9` | `#3A2A05` | `--color-owner-state-act-bg` |
| `--bad` | `#B91C1C` | `#F87171` | `--color-owner-state-problem-ink`, `--color-owner-accent-red` |
| `--bad-bg` | `#FDE7E4` | `#3A1414` | `--color-owner-state-problem-bg` |
| `--bad-line` | `#F0C4BE` | `#5A2A27` | `--color-owner-line-red` |
| `--scrim` | `rgba(16,18,24,.38)` | `rgba(0,0,0,.62)` | `--color-owner-overlay` |

**New tokens to add — these have no equivalent today and are the cause of visible bugs:**

| Design var | Light | Dark | Why it's needed |
|---|---|---|---|
| `--btn` | `#2547C9` | `#3B5BDB` | The primary button fill. **In dark mode this is not the same as `--ac`.** Today the button reuses the accent, so dark mode renders a washed-out periwinkle instead of the design's deeper blue. |
| `--btn-h` | `#1A36A0` | `#3451C7` | Primary button hover. |
| `--warn-dot` | `#D97706` | `#F59E0B` | The amber *mark* (progress segment, row rail, nav dot), distinct from `--warn`, which is amber *text*. Today the dark-brown text colour is used for marks and reads nearly black. |
| `--hover` | `#F8F8F6` | `#17191D` | Row hover background. |
| `--field` / `--field2` | `#FFFFFF` / `#FFFFFF` | `#1A1C20` / `#26292F` | Input background; `field2` is the input background **inside a dialog**. |
| `--dlg-line` | `transparent` | `#30333A` | Dialog border. |
| `--lift` | `0 1px 2px rgba(16,18,24,.06), 0 1px 1px rgba(16,18,24,.04)` | `0 1px 2px rgba(0,0,0,.4)` | The shadow on secondary buttons and the active nav/theme item. |
| `--dlg-shadow` | `0 24px 60px rgba(16,18,24,.18)` | `0 24px 60px rgba(0,0,0,.5)` | Dialog shadow. |
| `--wa-bg` / `--wa-bubble` | `#EFEAE2` / `#FFFFFF` | `#0B141A` / `#202C33` | WhatsApp message preview (O4b, O6). |

Dark values stay scoped to `html[data-owner-theme="dark"]`, as they are today.

## 0.3 Fix the type scale

| Element | Design (desktop) | Design (mobile) | Today | Action |
|---|---|---|---|---|
| Page title `h1` | `32px / 40px / 700`, ls `-.025em` | `28px / 36px / 700`, ls `-.02em` | 24px mobile, 28px desktop, weight 600 | Correct both sizes **and the weight**. |
| Stat figure | `32px / 40px / 700`, ls `-.025em`, margin-top 8px | `28px / 36px / 700`, ls `-.02em`, margin-top 6px | 24/28px, weight 600 | Same — size and weight both wrong. |
| Stat label | `600 12px/16px` **mono**, ls `.08em`, uppercase, colour `--mut` | same | sentence-case sans | Rewrite as the mono label. |
| Section header (`.h2`) | `600 12px/16px` **mono**, ls `.08em`, uppercase, colour `--mut` | same | 16px sans, sentence case | Rewrite as the mono label. See 0.4. |
| Body / inputs | 16px | 16px | 16px | Already right. |
| Row subtitle (`.mut`) | 14px / 21px, colour `--mut` | 14px | 14px | Already right. |
| Figure block (`.fig b`) | `600 20px/24px` **mono**, ls `-.02em` | same | — | New; see O1 and O5. |
| Numbers (`.num`) | mono, ls `-.02em`, tabular | same | sans tabular | Phone numbers and counts in rows use mono. |

Type sizes stay on the 12/14/16/18/20/24/28/32 scale. Do not add a size.

## 0.4 Add a `SectionHeader` component

Every owner screen groups content under the same header: a mono, uppercase, letter-spaced
12px label in `--mut`, optionally followed by a count in `--faint`, and on some screens a
one-line description under it.

Design markup: `<h2 class="h2">Needs attention<span class="cnt">2</span></h2>`, where `.cnt`
is `--faint` with `margin-left: 8px` and no letter-spacing.

Build it once in `frontend/src/owner/components/` and use it on **O1** (Needs attention, Live),
**O4** (Church WhatsApp, People, Settings), **O5** (By church), **O7** (each day group) and
anywhere else a frame shows that label. The count is optional; the description is optional.

This replaces the current per-page `Section` helper in `ChurchesPage.tsx`, which renders a
16px sentence-case heading.

## 0.5 Fix the shared components

`frontend/src/owner/components/`:

- **`Buttons.tsx`**
  - `PrimaryButton`: fill `--btn` (not the accent), white text, hover `--btn-h`, and the
    design's inset highlight: `inset 0 1px 0 rgba(255,255,255,.16), 0 1px 2px rgba(16,18,24,.22)`.
  - `SecondaryButton`: background `--raised`, 1px `--line2`, `--lift` shadow, hover border
    `--faint`.
  - `DangerButton`: background `--raised`, 1px `--bad-line`, text `--bad`, hover background
    `--bad-bg`.
  - All three: height 44px, radius 8px, padding `0 18px`, `600 16px`, gap 8px — already correct.
  - `LinkButton`: min-height 44px, gap 6px, `600 16px`, colour `--ac`, hover `--ac-h`.
  - Add the 150ms transition the design puts on background, border, shadow and colour.

- **`Chip.tsx`**
  - Keep the four tones. Correct the backgrounds: waiting = `--fill` on `--txt2`; done =
    `--ok-bg` on `--ok`; act = `--warn-bg` on `--warn`; problem = `--bad-bg` on `--bad`.
  - Padding is asymmetric in the design: `0 10px 0 8px`. Gap 6px, height 28px, radius 14px,
    `600 14px`. Icon 13px at stroke-width 2.4.
  - **The `act` tone's default icon is wrong.** It renders a warning triangle; the design's
    "Card expires 31 Dec" chip uses a **credit-card** icon. Either change the default or pass
    the icon at the call site — the component already supports an `icon` override. A warning
    triangle is correct only for the `problem` tone.

- **`ProgressBar.tsx`**
  - Segments: done = `--ok`, current = **`--warn-dot`** (not the act text colour), remaining =
    `--line2`. Width 180px on O1; height 4px, gap 4px, radius 2px. Note O3 uses the same bar at
    **240px** — take the width as a prop rather than hard-coding one.

- **`Dialog.tsx`**
  - Width 540px desktop. Padding **32px** (currently 24px). Radius **16px** (currently 14px).
  - Add `border: 1px solid var(--dlg-line)` and `box-shadow: var(--dlg-shadow)`.
  - Desktop positioning — centred horizontally, 96px from the top — is already correct. Keep it.
  - Bottom sheet on mobile is already correct. Keep it.
  - Inputs inside a dialog use `--field2`, not `--field`.

- **Row rail.** The design marks a row that needs attention with a 3px vertical bar on its
  left edge: `top: 20px; bottom: 20px; width: 3px; border-radius: 2px`, offset `-24px` from
  the row. Colour is per row — `--faint` (grey) when waiting on someone else, `--warn-dot`
  (amber) when the owner must act. There is no equivalent in the code today. Build it as part
  of the row, used by O1.

- **Row hover.** `a.row:hover` takes `--hover` as its background, bled 16px past the row's own
  padding on each side so the hover reads full-bleed.

## 0.6 Fix the shell (`OwnerLayout.tsx`)

- **Sidebar**: 240px wide (correct today), background `--side`, padding **`28px 16px`**
  (currently 16px all round).
- **Desktop theme control**: the design uses a **two-option segmented switch**, not the
  current single round icon button. Container: flex, gap 2px, padding 3px, 1px `--line`
  border, radius 10px, background `--fill`. Each option: flex-1, height 32px, radius 7px,
  gap 6px, `600 14px`, colour `--mut`, with a sun or moon icon and the label "Light" or "Dark".
  The selected option takes background `--raised`, colour `--txt` and the `--lift` shadow.
- **Mobile theme control**: stays an icon-only button, 44×44, radius 10px, colour `--mut`.
- **Mobile bottom tab bar**: the design stacks icon **above** label — flex-column, centred,
  gap 4px, height **64px**, `600 12px`, colour `--mut`, icons **22px**. The active item takes
  colour `--ac`, weight 700, and a **3px indicator bar across the top of the item**
  (`left: 32%; right: 32%; border-radius: 0 0 3px 3px`). Today the items are a 14px row with
  the icon beside the label and no indicator.
- **Main content**: desktop padding `48px 64px 64px`. Note the design's bottom padding is
  64px, not 48px. The design's content column is not capped at the current `max-w-220` (880px);
  at 1280px the frame's content is ~912px wide. Match the frame.
- Keep the "Reset the sample data" control. It is not in the design and is deliberate: these
  screens run on invented local data and need a way back to a known state. It goes when a real
  backend arrives.
- Keep the shell church-less — no church name, crest or accent anywhere in it. The owner
  belongs to no church.

## 0.7 Verify Phase 0

Load `/owner` and confirm against `design/screens/owner/O1-churches-desktop.html` and its
dark, mobile and mobile-dark siblings: the primary button is the design's blue in **both**
themes, section labels are mono uppercase, the sidebar carries a segmented Light/Dark switch,
and the mobile tab bar is a stacked 64px bar with a top indicator on the active item.

---

# Phase 1 — O1 Churches

Route `/owner`. File `frontend/src/owner/pages/ChurchesPage.tsx`.
Canvas artboard: `project/Main.dc.html`. Frames:
`o1-churches-{desktop,mobile,wide}[-dark].html` (the names below said `O1-churches-*`; they
were renamed in the 17 Dec export and this section was not updated with them).

**Corrected 21 December, and NOT yet built.** 1.1 and 1.2 below are the 14 December screen.
The canvas has moved further than DEC-28 alone required, and the rest of this phase — the
layout notes in 1.3 — still stands.

## 1.1 Behaviour

**What the canvas shows now.** There is **no onboarding status at all**: every church is Live,
and the church's row says how long it has been waiting for its Secretary rather than which
onboarding step it is on.

- A search box, then two groups: **Needs attention**, then **Live**.
- Needs attention holds two kinds of thing:
  - a church whose Secretary has not signed in — "Live since Thu 3 Dec · Secretary hasn't
    signed in · login sent Thu 3 Dec", a grey **Waiting N days** chip, action **Resend login**;
  - a church that hit the day's send limit — "Live · reached today's WhatsApp limit of 200 at
    8:30 AM · the rest went in-app and by email", an amber **Limit reached** chip, action
    **Raise limit**.
- Live rows show the user count, how many of them get WhatsApp alerts, and the delivery rate.
- **Add church** opens O2.

**Three fields the server does not have, which is why this is unbuilt:**
`secretaryLoginSentAt`, `secretarySignedInAt`, and whatever records the daily send limit with
the time it was reached. Writing those sentences without them asserts both halves. Until they
exist the row says "Set up · the Secretary has not signed in yet", which is the only true
thing left, and the progress bar is not rendered at all.

**The same question decides `ChurchStatus`.** The canvas implies a church is live from the
moment it is created. The server starts one at `ONBOARDING`, because `ACTIVE` is the one status
a session is admitted to and nothing yet sends a Secretary a login — a church created today
genuinely has nobody who can sign in. Open under DEC-28; settle it in the same slice as those
three fields, not before.

## 1.1a Superseded behaviour (the 14 December screen, for the record)

- Needs attention held churches still onboarding (longest waiting first, with step, progress
  bar, last reminder and a grey "Waiting N days" chip) and live churches with an expiring Meta
  card as an amber chip.
- Row actions: **Remind** opened O3a, **Email contact** opened O5c. The row opened **O3** for
  an onboarding church and **O4** for a live church.
- Live rows showed user count, the church's own WhatsApp number and this month's delivery rate.

None of that survives: O3 and O3a are parked, there is no Meta card and no per-church number,
and the five-step tracker is gone. Both row actions are on screen and unconnected; they say so
rather than writing a sent-email record into the browser.

## 1.2 Exact copy (from the canvas, 21 December)

```
Churches
3 churches · 2 need attention          ← "2 need attention" in --warn, weight 600
[Search]  [+ Add church]

NEEDS ATTENTION  2
GA   Grace Assembly, Enugu
     Live since Thu 3 Dec · Secretary hasn't signed in · login sent Thu 3 Dec
                                        ⏱ Waiting 4 days    [Resend login]  ›
CG   Christ the Good Shepherd Evangelical Fellowship, Ibadan
     Live · reached today's WhatsApp limit of 200 at 8:30 AM · the rest went
     in-app and by email
                                        ▣ Limit reached      [Raise limit]   ›
LIVE  1
FT   Foursquare TBC, Lagos              98%
     14 users · 9 get WhatsApp alerts   delivered     ✓ Live   ›
```

Singular and plural both occur now that the list comes from a database that can hold one of
something: "1 church", "1 **needs** attention", "1 user". The seeded list never had fewer than
two, so the singular was unreachable and read wrong the first time it appeared.

## 1.3 Changes against the current page

1. **Header layout.** The design puts the search box **in the header row, to the left of Add
   church** — a 240px-wide, 44px-tall field with a 17px search icon, 10px from the button. The
   code currently drops search onto its own line below the title. Header block: flex,
   space-between, align-items flex-start, gap 32px, **margin-bottom 48px**.
2. **Subtitle.** `3 churches · 2 need attention` at **16px**, margin-top 6px, with the
   "N need attention" fragment in `--warn` at weight 600. The code renders the whole line in
   one muted colour.
3. **Section headers.** Replace the local `Section` helper with the Phase 0 `SectionHeader`,
   and add the count: "NEEDS ATTENTION 2", "LIVE 1".
4. **Row rail.** Add the 3px left rail to every Needs attention row: `--faint` for the
   onboarding/waiting church, `--warn-dot` for the card-expiry church. Missing today.
5. **Row gap** is 16px in the design; the code uses 14px. Row padding `20px 0` is correct.
6. **Live row delivery figure.** The design moves the delivery rate out of the subtitle into a
   right-aligned figure block before the chip — `98%` in mono `600 20px/24px` over the word
   `delivered` at 12px in `--mut`. The code appends `· 98% delivered` to the subtitle instead.
   The subtitle becomes `14 users · +234 809 114 2200`.
7. **Progress bar** width 180px, current segment `--warn-dot` (Phase 0).
8. **Chips**: "Waiting 4 days" grey with a clock; "Card expires 31 Dec" amber with a **card**
   icon, not a warning triangle; "Live" green with a check.
9. **Phone numbers** render in mono (`--font-mono`, tabular, ls `-.02em`).
10. **Foursquare TBC keeps its crest.** Do not let the restyle swap it back to "FT" initials.

Keep the existing keyboard handling on the row (`role="link"`, Enter/Space) — a row that
contains its own action button can't be a nested `<a>`.

## 1.4 Verify

All four frames. Specifically: the crest renders for Foursquare, the two rails are different
colours, and the delivery figure sits right-aligned above the word "delivered".

---

# Phase 2 — O2 Add a church

Route `/owner/churches/new`. File `pages/AddChurchPage.tsx`.
Canvas artboard: `project/D-O2-Add-church.dc.html`. Frames:
`add-a-church-{desktop,mobile}[-dark].html` — **the exported frames are the 4 December form
and are wrong**; read the artboard.

**Corrected 21 December.** This section used to say the screen was unchanged. It was not: the
canvas has four sections where the export has six, and a two-item rail where the export has
five. Built to the canvas, and done.

## 2.1 Behaviour

- Sections in order: **The church** (name, short name optional, city and state, logo
  optional) · **Sunday services** (optional) · **First Secretary** (name, WhatsApp number) ·
  **AI help** (a checkbox). **Four, not six.** Church WhatsApp and Meta admin contact are gone
  with DEC-28, and with them the display name that auto-filled from the church name.
- Phone fields carry a country prefix, default **NG +234**, and accept any format. The server
  stores the number as typed and does not normalise it: the Secretary reads it back to check
  it is hers, and that is the comparison the field exists for.
- **Create church** posts to `POST /api/owner/churches` and returns to the churches list. The
  spec said it opens O3; O3 is parked and still reads its church out of the browser, so
  sending a church that exists on the server to a screen that cannot see it would be worse.
- **The logo is not uploaded.** The preview is local and `Church.logoFileId` is null on every
  row. There is no upload endpoint.
- **"Import onboarding form" is not decided yet.** It appears in the frame as a link. Do not
  wire it to anything. Do not invent its behaviour.

## 2.2 Exact copy

Section intros, in order:

- The church — "How the church appears on every screen and message"
- Short name — helper "Used where space is tight." · label suffix "Optional"
- Logo — "PNG or JPG, 256 px or larger. Until then, the initials are used." · button
  "Choose file"
- Sunday services — "Optional. The Secretary can change these later." · "+ Add service"
- First Secretary — "Gets a login on WhatsApp straight away, then adds everyone else" (it read
  "once the church's WhatsApp is live" until DEC-28; there is no church WhatsApp to go live)
- AI help — checkbox label "The church agreed to AI help on its onboarding form", helper
  "Drafts and suggestions only, never totals or approvals. Leave unticked if the form says no
  or is blank."
- Buttons: **Create church** (primary) · Cancel

Right-hand "AFTER YOU CREATE IT" rail, numbered 1–2 (it was five until DEC-28; the first four
were steps of connecting a church's own number):

1. **Secretary login** — "Sent on WhatsApp from Church Operations. They add everyone else."
2. **Alerts** — "In-app and email work from day one. Members turn on WhatsApp alerts on their
   own profile."

Neither is wired. Nothing sends a Secretary a login and nothing records that one was sent, so
the rail states what happens next and no screen claims either has happened.

## 2.3 Changes

Restyle to the Phase 0 foundations: mono uppercase section headers, corrected field and
button tokens, 16px inputs on `--field`. Take field widths, section spacing and the rail's
placement from the canvas artboard, **not** from
`design/screens/owner/add-a-church-desktop.html`, which is the 4 December six-section form.
The mobile artboard shows where the rail goes on a narrow screen.

The AI-help checkbox copy is load-bearing: it records what the church agreed to on its
onboarding form. Do not reword it.

---

# Phase 3 — O3 Connect church WhatsApp (+ O3a, O3b, O3c) — **PARKED, do not build**

**Parked on 17 Dec 2026.** Every church now sends from the one Church Operations number, so
there is no church number to connect, no Meta admin to chase and no setup reminder to send.
None of these four screens is reachable from a live screen, and all four frames have moved to
`design/screens/owner/parked/`. The canvas keeps them on a page of its own for the same
reason: if per-church numbers come back, through Meta Tech Provider and Embedded Signup, they
plug into the "Own number: Later" slot on Church detail and the "Church numbers: Later" row on
WhatsApp health — **and the canvas says to expect to redraw them first.**

`ConnectWhatsAppPage.tsx` and its route still exist in the code. Removing them is its own
decision and belongs to Michael, not to this plan; until he makes it, leave them alone and do
not bring them to the 17 Dec design.

Everything below in this phase is kept as the record of what was specified, and is **not a
work instruction.**

---


Route `/owner/churches/:churchId/connect`. File `pages/ConnectWhatsAppPage.tsx`.
Frames, all under `design/screens/owner/parked/`: `O3-connect-church-whatsapp-*`,
`O3a-send-reminder-*`, `O3b-setup-instructions-*`, `O3c-change-meta-admin-contact-*`.

## 3.1 O3 behaviour

- Header: a **grey** chip "Waiting on church · step N of 5", the church WhatsApp number and
  the start date. Actions: **Send reminder** (primary, opens O3a) and **View instructions**
  (opens O3b).
- Finished steps collapse into a single "N steps done" row — native `<details>`/`<summary>`.
- The current step is highlighted (`--ac-bg` panel). It says what is missing and what the
  church has to do, plus reminder history: the last reminder and a count, with the full list
  on expand.
- **Never collapse the problem or its fix.** Only finished or rarely-used sections collapse.
- Meta admin contact block with a **Change contact** link (opens O3c).
- Reminders go by **email**, because the church's WhatsApp cannot send yet.

Exact copy, current step example:

```
3  Payment card on Meta
   Not added yet, so Meta won't deliver messages. Someone with admin access needs to
   add a card in the billing settings of the church's Meta business account.
   Last reminder Thu 3 Dec, 2:30 PM · 2 sent  ⌄
     Tue 1 Dec, 9:10 AM by email
     Thu 3 Dec, 2:30 PM by email
4  Test message      Sent to you from the church's number once the card is added.
5  Send Secretary login   Unlocks after the test message arrives.
```

Meta admin contact block ends with: "Reminders go by email until the church's WhatsApp can
send." · link "Change contact".

The progress bar here is the 240px variant.

## 3.2 O3a Send reminder (dialog)

An **email preview** — To, Subject, and the full body in a grey box, so the owner sees exactly
what is sent — written for the current step, plus a line: "This will be the 3rd reminder. The
last one went Thu 3 Dec."

Body, for the payment-card step:

```
Hello Pastor Uche,
Grace Assembly's WhatsApp is almost ready. Meta needs a payment card on the church's Meta
business account before it will deliver messages.
To add it, open the church's Meta Business settings, go to Billing and payments, and add a
debit or credit card.
Once it's in, we'll send a test message and then the Secretary's login.
```

Under the body: "Edit anything before it goes. Pastor Uche Obi gets exactly this." and a
**Reset text** link. Footer: **Not yet** · **Send reminder**. Sending logs it in the reminder
history and closes.

Note the ordinal: the count is the number of reminders already sent, plus one.

## 3.3 O3b Setup instructions (dialog)

Title "Setup instructions for Pastor Uche". Intro: "Send this to Pastor Uche by any app. It
has no passwords and no links that expire."

Body, plain text in a box:

```
Grace Assembly, Enugu: WhatsApp setup
Where you are: step 3 of 5.
Done: number connected (30 Nov), name and messages approved.
Next: add a payment card on Meta.
1. Open business.facebook.com and choose Grace Assembly's business account.
2. Go to Billing and payments.
3. Add a debit or credit card.
That's all. We'll send a test message once the card is in.
```

Footer: **Close** · **Copy text**. Copy text puts it on the clipboard and shows "Copied".
It must contain no passwords and no expiring links.

## 3.4 O3c Change Meta admin contact (dialog)

Title "Change the Meta admin contact". Intro: "The new person needs admin access to
Grace Assembly's Meta business account."

Fields: Full name · Email · Own phone (Optional, NG +234).
Checkbox **"Email them the setup instructions now", ticked by default.**
Note under it: "Pastor Uche stops getting reminders."
Footer: **Cancel** · **Save contact**.

The same component serves O4's "Meta admin contact → Change" for a live church.

## 3.5 Verify

Both the collapsed and expanded reminder history, and that the current step never collapses.

---

# Phase 4 — O4 Church detail (+ O4a, O4b, O4c, O4d)

Route `/owner/churches/:churchId`. File `pages/ChurchDetailPage.tsx`.
Frames: `O4-church-detail-*`, `send-test-*`, `change-secretary-*`,
`edit-church-details-*`. The last three were renamed on 17 Dec from `O4a-`, `O4b-` and `O4c-`.
`O4d-rename-waiting-for-meta-*` is parked — see 4.5.

**Changed on 17 Dec.** Church detail now shows who turned WhatsApp alerts on, the daily limit
and the spend, in place of anything about the church's own number. Take the section from the
frame, not from 4.1 below, which predates the change.

## 4.1 O4 behaviour and copy

Header: church name, a green **Live** chip, "Lagos · live since 1 Jun 2026", and **Edit
details** (opens O4c) on the right.

Figures — a 4-column grid, **gap 32px, margin-bottom 56px**, each a mono uppercase label over
a 32px/700 figure over a 14px `--mut` line:

| Label | Figure | Under |
|---|---|---|
| USERS | 14 | 12 active, 2 waiting |
| LAST ACTIVITY | Today | Offering saved |
| SENT THIS MONTH | 86 | WhatsApp messages |
| DELIVERED | 98% (in `--ok`) | 84 of 86 |

**CHURCH WHATSAPP** — three label/value rows:
- Number · `+234 809 114 2200` · green **Connected** chip
- Shown as · "Foursquare TBC · 7 of 7 messages approved" · link **Send test** (opens O4a)
- Delivery · "98% this month" · link **View delivery** (opens O5a)

**PEOPLE**:
- Secretary · "Bisi Ade · signed in today" · link **Change** (opens O4b)
- Meta admin contact · "Deacon Femi Adeyemi · femi.adeyemi@foursquaretbc.ng" · link **Change**
  (the O3c component, for this church)

**SETTINGS**:
- AI help · "Drafts and suggestions only. Agreed on the onboarding form." · a switch.
  Turning it off removes every suggestion.

**More actions** — collapsed `<details>`, each row a 180px label, a muted consequence, and a
danger button; both confirm first:
- Change WhatsApp number · "Messages pause until the new number is connected and approved." ·
  **Change number**
- Pause this church · "Nobody can sign in. Records are kept." · **Pause church**

## 4.2 O4a Send test (dialog)

Ask state — title "Send a test message?", body "From Foursquare TBC's number,
+234 809 114 2200, to your WhatsApp ending 0188. It checks the number can still send.", a
WhatsApp bubble preview of the message, and the note "WhatsApp only sends wording Meta has
approved, so this message can't be edited." Footer **Not yet** · **Send test**.

Result state — in the same dialog: Sent and Delivered with times, or Failed with the reason.

The owner's number ending **0188 is invented** (the spec says so). Do not treat it as real.

## 4.3 O4b Change Secretary (dialog)

Title "Change the Secretary". Fields: new Secretary's full name, WhatsApp number (NG +234).

A **"What happens"** box: "The new Secretary gets this on WhatsApp from Foursquare TBC. Meta
has approved the wording, so it can't be edited.", then the WhatsApp bubble:

```
Hello, you've been added as Church Secretary for Foursquare TBC. Tap the link to set up
your account: churchops.app/s/7Q2K
```

Then: "Bisi Ade stops being Secretary and is told on WhatsApp. Her account and any other roles
she has stay as they are."

Footer: **Not yet** · **Send login to new Secretary** → opens **O6** for the new person.

The old Secretary loses only the Secretary role. Her account and other roles survive.

## 4.4 O4c Edit church details (dialog)

Title "Edit church details". Intro: "WhatsApp number, people and AI help are changed on the
church page."

Fields: Church name · Short name (Optional) · City and state · Logo (Optional).

**Logo field — the deliberate deviation.** The frame shows "FT  No logo yet, so the initials
are used." with an **Upload logo** button. For a church that **has** a logo (Foursquare TBC),
show the crest and offer to replace it. Use the mockup's sentence only for a church with no
logo.

**If the church name changes:** show the amber notice that Meta has to approve the new name
and that messages keep the old name until it does. The button then reads **"Save and send to
Meta"** and saving opens **O4d**. Any other change saves straight away. Footer otherwise:
**Cancel** · **Save changes**.

## 4.5 O4d Church detail, rename waiting for Meta — **PARKED, do not build**

**Parked on 17 Dec 2026.** A rename only had to wait on Meta because the church's name was
registered against the church's own WhatsApp number. Nothing is registered per church now, so
there is nothing to wait for. The frame is in `design/screens/owner/parked/`, and the rest of
this step is the record of what was specified, not a work instruction.

O4 with a **second, grey chip** beside Live: "Name change waiting for Meta".

The "Shown as" row becomes: "Foursquare TBC · changing to Foursquare Tabernacle, Lagos" /
"Sent to Meta today. Messages use the old name until it's approved." / **Cancel name change**.

Everything else on the screen is unchanged.

## 4.6 Verify

O4 and O4d side by side; the AI-help switch in both positions; More actions collapsed by
default and both confirms firing.

---

# Phase 5 — O5 WhatsApp health (+ O5a, O5b, O5c)

Routes `/owner/whatsapp`, `/owner/whatsapp/failed`. Files `pages/WhatsAppHealthPage.tsx`,
`pages/FailedMessagesPage.tsx`.
Frames: `O5-whatsapp-health-*`, `whatsapp-health-one-church-*`, `o5-failed-messages-*`.
The last two were renamed on 17 Dec from `O5a-` and `O5b-`.
`O5c-email-about-expiring-card-*` is parked — see 5.4.

**Changed on 17 Dec.** WhatsApp health is now about the one Church Operations number: its
quality rating, its messaging limit, and the approved wording, which opens the new WhatsApp
message wording screen (Phase 12) through a **View wording** link. Take the figures and
sections from the frame, not from 5.1 below.

## 5.1 O5 behaviour and copy

Title "WhatsApp health", subtitle "Each church sends from its own number · 1–4 Dec".

Figures (4-column grid, as O4):

| Label | Figure | Under |
|---|---|---|
| SENT | 312 | 2 live churches |
| DELIVERED | 306 (`--ok`) | 98% |
| RETRYING | 2 (`--mut`) | Within the hour |
| FAILED | 4 (`--bad`) | **See why ›** → O5b |

**Delivered + retrying + failed must equal sent.** This is an invariant, not a coincidence —
compute the figures so it always holds, and do not round a percentage into the count.

**BY CHURCH** / "Problems first" — a table: Church · Number · Sent · Delivered · Retrying ·
Failed. A church with a problem shows its chip and action inline ("Card expires 31 Dec" +
**Email contact** → O5c). A healthy church shows a green **Healthy** chip and collapses to one
line on mobile. Numbers are mono.

Footer line: "1 church isn't live yet. **See onboarding**". Churches not yet live are not
listed in the table.

## 5.2 O5a WhatsApp health, one church

O5 filtered to one church: subtitle becomes the church's number and period, and a removable
filter chip "Church: Foursquare TBC ×" sits above the figures with a **Show all churches**
link. Figures are that church's. Below them, "Failed this month" / "The person still sees it
in the app." and that church's failed rows.

## 5.3 O5b Failed messages

Title "Failed messages", "4 this month", intro "Each person still sees the message in the app.
Fix the reason so the next one arrives."

Each row: when · message type and recipient's **role** · the church · the **masked** number ·
a red reason chip · the fix. Example:

```
Thu 3 Dec, 6:02 PM
Setup link · Usher
Christ the Good Shepherd · +234 816 *** 4410
⊘ Number not on WhatsApp   The Secretary corrects the number, then resends.
```

Reason → fix (extend as new ones appear; do not invent beyond these three):

| Reason | Fix |
|---|---|
| Number not on WhatsApp | The Secretary corrects the number, then resends. |
| Phone off for 24 hours | Nothing to do. It's in their in-app Notifications. |
| Blocked the church's number | Ask the church to have them unblock it. |

Numbers stay masked in the middle. A failed message is still in the person's in-app
Notifications — the copy must keep saying so.

## 5.4 O5c Email about expiring card (dialog) — **PARKED, do not build**

**Parked on 17 Dec 2026.** The card in question was the one on the church's own Meta account.
There is one account now, and whose card it is is not a church-by-church matter. The frame is
in `design/screens/owner/parked/`, and it depends on the O3a email-preview component, which is
parked with it. The rest of this step is the record of what was specified, not a work
instruction.

The **same email-preview component as O3a**. Title "Email Christ the Good Shepherd about the
card?", To the church's Meta admin contact. Body:

```
Hello Pastor Daniel,
The payment card on Christ the Good Shepherd's Meta account expires on 31 Dec. When it does,
Meta stops delivering the church's WhatsApp messages, including offering approvals and reports.
To update it, open the church's Meta Business settings, go to Billing and payments, and add a
new card.
```

Then "Edit anything before it goes. Pastor Daniel Akin gets exactly this." · **Reset text**.
Footer: **Not yet** · **Send email**.

Pastor Daniel Akin is invented placeholder data.

---

# Phase 6 — O6 Secretary login sent

Route `/owner/churches/:churchId/login-sent`. File `pages/LoginSentPage.tsx`.
Frames: `O6-secretary-login-sent-*`.

Header: "Grace Assembly is live", a **grey** chip "Waiting for Secretary", and "Login sent to
Ngozi Eze from the church's WhatsApp". Actions: **Open church** (primary) and **Copy setup
link**.

**The message Ngozi got** — a WhatsApp preview showing the church's own identity (avatar,
church name, "Business account") and the exact message:

```
Hello Ngozi, you've been added as Church Secretary for Grace Assembly, Enugu.
Your username: n.eze
Set your own password with the button below. The link works once and expires in 48 hours.
[Set up my account]
```

**It never mentions the platform.** The message comes from the church, as the church.

**DELIVERY** — a timeline: ✓ Sent from +234 806 902 3315 (Thu 3 Dec, 10:42 AM) · ✓ Delivered
(Thu 3 Dec, 10:42 AM) · ⏱ Not signed in yet ("Link expires Sat 5 Dec, 10:42 AM" — the full
expiry date, not a countdown).

Then: "Resending cancels the old link and starts a new 48 hours. If Ngozi doesn't use WhatsApp
on that number, copy the link and send it another way." · **Resend link**.

Resending cancels the old link and starts a fresh 48 hours.

---

# Phase 7 — O7 Notifications

Route `/owner/notifications`. File `pages/NotificationsPage.tsx`.
Frames: `O7-notifications-*`.

Title "Notifications", "3 unread". Controls: a two-option **All / Unread** filter and
**Mark all read**.

**Grouped by day**, each group under the mono uppercase header: "TODAY", "YESTERDAY",
"TUE 1 DEC", "MON 30 NOV". Unread items take bold text, a tint (`--ac-bg`), a dot, and a 3px
accent bar on the left edge. Each item opens its record.

Types, triggers and destinations:

| Type | When | Opens |
|---|---|---|
| Church stuck in onboarding | Same step for 3+ days, then daily | O3 |
| Card expiring | 30 days before expiry | O4 |
| Message failed | Any failure that isn't a retry | O5b |
| Reminder sent | When the owner sends one | O3 |
| Meta approval | Name and templates approved | O3 |
| Monthly delivery summary | 1st of the month | O5 |

Exact copy of the six seeded items:

```
Grace Assembly has waited 4 days on step 3   No payment card on Meta yet. Last reminder went Thu 3 Dec.   9:00 AM
Card expires 31 Dec at Christ the Good Shepherd   The church's messages stop if it runs out.   8:30 AM
A setup link didn't arrive at Christ the Good Shepherd   The Usher's number isn't on WhatsApp.   6:02 PM
Reminder emailed to Pastor Uche   Grace Assembly, Enugu · payment card on Meta   2:30 PM
November delivery: 97% across 2 churches   Monthly summary. No church below 95%.   7:00 AM
Meta approved Grace Assembly's name and messages   7 of 7 approved. Next: payment card.   4:15 PM
```

Each type carries its own icon, tinted by meaning — amber for something the owner must act on,
red for a failure, green for an approval, grey for a record of something already done.

---

# The five screens added on 16 and 17 December

These have frames in the 17 Dec export and **no entry in `design/Owner journey spec.md`**,
which is still the 4 Dec file and still says "'Import onboarding form' is not decided yet".
What behaviour exists for them is in the canvas notes, reproduced in
`design/source/canvas-notes.md`, and those notes are explicit that part of it is a proposal.

So the rule from `CLAUDE.md` applies directly: **open questions get asked, never invented.**
Each phase below says what the notes settle and what they do not. Do not start one whose
blocker is still open.

---

# Phase 8 — Secretary's onboarding form

Frames: `secretarys-onboarding-form-{desktop,mobile,wide}[-dark].html`.
Canvas note: "Secretary's form, 16 Dec, updated 17 Dec".

**Not an owner screen.** The Secretary opens it from the one-time invite, so it sits outside
the owner shell and outside `ProtectedRoute` — nobody is signed in when it is filled in.
Decide its route with Michael before building; this plan does not name one.

What the note settles:

- Church name and the Secretary's name arrive filled in from the invite.
- Three required parts: the church, Sunday services, the Secretary's details.
- AI help is a choice, not a requirement.
- **Send for review** stays disabled until all three parts are done.
- After sending, it appears under **Ready to review** in Import a church (Phase 9).
- There is no church WhatsApp part and no Meta approval part. Both were removed on 17 Dec.

**Decided 18 Dec, DEC-22.** Answers are saved on the server against the invite as a draft and
deleted when the link expires, so a closed laptop or a move to a phone loses nothing. The draft
is not a `Church` row and holds no account. The form lives at **`/setup/:token`, outside
`ProtectedRoute`** — no session, no church context, no navigation, the token in the URL is the
whole authorisation. A bad, expired or already-used token gets one sentence, and it must not
say which of the three it was.

---

# Phase 9 — Import a church

Frames: `import-a-church-{desktop,mobile,wide}[-dark].html`.
Canvas note: "Import a church, 16 Dec". Opens from **Import onboarding form** on O2 (Phase 2).

What the note settles:

- There is **no public link**. The owner invites a named Secretary, by WhatsApp or email.
- Submitted forms appear under **Ready to review**.
- Nothing goes live until the owner presses **Create church**.
- The Secretary's login is created when the church is created, not before.
- Wide (1920px): the list shows the selected form in a right-hand panel.

**Decided 18 Dec, DEC-22.** The link is **reusable until the form is sent** and expires 14 days
after it is issued. The canvas said "works once" here and "Save and finish later" on the
Secretary's form, which cannot both hold; coming back to a three-part form is the ordinary case,
so returning wins. Sending consumes the link; 14 days unsent kills it and the owner re-invites.

---

# Phase 10 — Review an imported church

Frames: `review-an-imported-church-{desktop,mobile,wide}[-dark].html`.

The canvas note called this "a proposal, not yet agreed". **Michael agreed it as drawn on 18
December (DEC-22)**, so build the frame as it stands:

- Fields that came from the Secretary's form carry a tag saying so.
- Missing or doubtful fields are amber and hold **Create church** disabled until they are
  fixed, or the owner sends the form back with a note.
- Wide (1920px): what needs the owner, **Create church** and **Send back** stay in a
  right-hand panel while the fields scroll.

**Create church is disabled, not merely warning,** while any field is amber. A church record
going live incomplete is worse than a dead end the owner can clear in a second. The two routes
out are fixing the field in place or sending the form back with a note.

---

# Phase 11 — Invite a church

Frames: `invite-a-church-{desktop,mobile}[-dark].html`. No wide layout.

The screen that sends the one-time invite to a named Secretary, on WhatsApp or email. It is
the entry point to Phases 8 to 10, so it shares their open questions: the link's lifetime, and
what happens when an invite is sent twice to the same person.

**Decided 18 Dec, DEC-22**, with Phase 9: reusable until sent, 14 days to live.

**An invite sent twice is decided too, DEC-24: it is blocked.** While an invite is open this
screen does not offer a second one. It states that one is already open, when it was sent and
when it expires, and gives **Resend** (same token, same draft, nothing lost) and **Cancel and
re-invite** (one confirmation naming the discarded answers, then a fresh token). Build both
buttons; do not add a path that issues a second live token.

---

# Phase 12 — WhatsApp message wording

Frames: `whatsapp-message-wording-{desktop,mobile}[-dark].html`.
Canvas note: "Message wording, 17 Dec". Opens from **View wording** on O5 (Phase 5).

What the note settles:

- One set of utility templates for every church. The person, the church and the details fill in.
- Each bubble shows the Meta-approved wording, the opt-out line, and one **Open in app**
  button that opens that record, after sign-in if needed.
- **No wide version, deliberately.** It is a reading page with nothing beside it, so it stays
  920px on big monitors. Do not add a panel.

**Not blocked, but note:** the canvas says the wording itself is **sample text
until Meta approves it**. Build the screen; do not treat the strings as final, and do not put
them anywhere a church user would read them as a promise.

---

# Phase 13 — Wide monitors (1920px)

Frames: `o1-churches-wide[-dark].html`, `o4-church-detail-wide[-dark].html`,
`o5-whatsapp-health-wide[-dark].html`, `o7-notifications-wide[-dark].html`, plus the wide
frames named in Phases 8, 9 and 10. Canvas note: "Wide monitors".

Most of this is already built — the wide panels landed in commits `700ac72` through `2e8a738`
in early December. This phase is the audit against the 17 Dec frames, not a fresh build.

The rules, from the note:

- Below 1600px: the desktop screens, content up to 880px.
- From 1600px: a screen with a list or a table gets a **right-hand panel** instead of
  stretching its lines across the monitor. Churches shows the selected church; Church detail
  moves People right and adds Recent activity; WhatsApp health shows the failures beside the
  table; Notifications opens the selected one beside the list.
- Page margins go from 64 to 80px. Content stops at 1600px and stays beside the sidebar
  past that.
- **Type sizes do not grow, dialogs do not change size, and mobile is untouched.**
- Recent activity on Church detail is new, and its entries in the frame are sample data.

---

# After every phase

1. `npm run lint` and the type build in `frontend/`.
2. Load the screen at 1280px and 390px, in light and dark, against the matching design frame,
   and at 1920px as well for the seven screens that have a wide frame.
3. Check nothing in `docs/REVIEW-FINDINGS.md` covers the area you touched; if it does, fix it
   in the same change or leave the entry open.
4. Update `README.md` in the same commit if the status of a screen changed.
5. Commit as one reviewable unit, in Michael's voice, with no attribution trailer.

# Open questions — ask, never invent

*(The four that used to block Phases 8 to 12 were answered on 18 December and are recorded as
DEC-22 in `CONVENTIONS.md` section 6: the link is reusable until sent with a 14-day life, the
Secretary's answers are saved server-side as a draft against the invite, the form lives at
`/setup/:token` outside `ProtectedRoute`, and the Review screen is agreed as drawn. Nothing in
Phases 8 to 13 is blocked now.)*

Standing, not blocking:

- **Cross-church data on O5.** O5 shows the platform owner per-church message counts across
  every church. `CLAUDE.md` is explicit that platform administration is a separate concern from
  church-facing permissions and that a platform operator must not be assumed to have any right
  to read member or financial data. Delivery counts are neither, but this is still a
  cross-church aggregate and Michael has not signed it off. Build the screen; flag the question.
- **How owner alerts reach the owner outside the app** — in-app only, or email. Open on the
  canvas's own decisions note, and it decides what O7 is a view of.
- **Owner authentication, on the screens.** The server side landed on 16 Dec: `PlatformOperator`,
  `/api/owner/auth`, its own signing secret and its own throttle. The shell still sits outside
  `ProtectedRoute` on invented local data, and no operator account is seeded, so how the owner
  actually signs in on screen is still a later slice.
- **Whether the parked screens come back.** Still Michael's call.
- **`ConnectWhatsAppPage.tsx` is to be deleted, but not on its own.** Michael decided on 18 Dec
  to remove it. It cannot go yet: the claim once made here that nothing links to it was wrong.
  Five live call sites route to `churches/:churchId/connect` — `ChurchesPage`,
  `SelectedChurchPanel`, `AddChurchPage` (immediately after a church is created),
  `ChurchDetailPage` (which bounces every `onboarding` church there) and the notification links
  in `store.ts`. Deleting the page today leaves a church with no screen between being created
  and going live. It goes in the commit that gives onboarding churches their replacement screen,
  which is Phases 8 to 12. See DEC-26.
- The names Pastor Daniel Akin, Deacon Femi Adeyemi and the owner's number ending 0188 are
  invented placeholders in the mockups, as are every name and figure in the import, invite and
  Secretary's form frames. The message wording in Phase 12 is sample text until Meta approves it.
