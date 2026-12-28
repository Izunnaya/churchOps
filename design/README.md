# Owner screens: design rules

Exported 17 Dec 2026 from the canvas "Church Ops: all journeys". This replaces the 14 Dec export. It adds the motion rules, the wide-screen (1920px) rules and screens, and the fixes listed at the end.

## What's in this folder

- `index.html`: every owner screen, by screen and by size. Open it in a browser; the fonts load from Google Fonts.
- `screens/owner/*.html`: one static frame per screen, size and theme. Each shows the screen in its default state. 78 files, and `index.html` references every one: a frame it does not reference is not a live screen.
- `screens/owner/parked/`: the six per-church WhatsApp number screens, kept but not built from. The README in that folder says why.
- `tokens.css`: every colour, shadow and motion value, light and dark.
- `source/*.dc.html`: the canvas files the frames were made from, with each screen's interactive states. `source/canvas-notes.md` holds the design notes from the canvas.
- `source/support.js`: the canvas runtime, which every `source/*.dc.html` file loads. It fetches React, ReactDOM and Babel from jsdelivr as it starts, so serve the folder over a local server and have a network connection; opening the files from disk will not work.
- `_blob/`: images the canvas files reference by hash. They ask for `/_blob/...` from the **root of `design/`**, not from `source/`, so serve `design/` rather than `design/source/` or the crest on O1 will 404.

Where a frame and this file disagree, the frame wins for copy, colour, size and spacing. Behaviour comes from the spec, as before.

## Sizes

| Size | Frame width | Layout |
|---|---|---|
| Mobile | 390px | Top bar, content, bottom tab bar (64px, icon above label) |
| Desktop | 1280px | 240px sidebar, content padding 48px 64px 64px, content up to 880px |
| Wide | 1920px | See "Wide monitors" below |

## Type

Only these sizes: **12, 14, 16, 18, 20, 24, 28, 32px**. Do not add one.

- Body text and inputs: 16px.
- Page title: 32px/40px, weight 700, letter-spacing -.025em on desktop and wide; 28px/36px, -.02em on mobile.
- Section label (`.h2`): IBM Plex Mono 600 12px/16px, letter-spacing .08em, uppercase, colour `--mut`. A count after it uses `--faint`.
- Figures, phone numbers and counts: IBM Plex Mono, tabular, letter-spacing -.02em.
- Row subtitle: 14px/21px, `--mut`.
- WhatsApp preview bubble: 16px/24px (was 15px). Its button: 16px (was 15px).
- Light/Dark switch in the sidebar: 14px (was 13px).

Fonts: IBM Plex Sans 400/600/700 for everything, IBM Plex Mono 600 for labels and figures.

## Colour by meaning

| Meaning | Colour | Tokens |
|---|---|---|
| It worked | Green | `--ok` on `--ok-bg` |
| It broke | Red | `--bad` on `--bad-bg`, border `--bad-line` |
| The owner must act | Amber | `--warn` text on `--warn-bg`; marks (rails, dots, progress) use `--warn-dot` |
| Waiting on someone else | Grey | `--txt2` on `--fill` |
| Tappable | Blue | `--ac`, hover `--ac-h` |
| A number with no status | Plain | `--txt` |

- A zero stays plain, never red or green.
- One solid blue primary button per screen (`--btn`, hover `--btn-h`). In dark mode `--btn` is deeper than `--ac`; don't reuse the accent for the button.
- Status chips always have an icon and a label.
- Required fields get a red asterisk (`--bad`). It's the one place red doesn't mean "broke".

### Tokens

| Token | Light | Dark |
|---|---|---|
| `--btn-h` | `#1A36A0` | `#3451C7` |
| `--ok-bg` | `#E8F5EC` | `#10281A` |
| `--hover` | `#F8F8F6` | `#17191D` |
| `--mono` | `'IBM Plex Mono',ui-monospace,monospace` | `'IBM Plex Mono',ui-monospace,monospace` |
| `--lift` | `0 1px 2px rgba(16,18,24,.06),0 1px 1px rgba(16,18,24,.04)` | `0 1px 2px rgba(0,0,0,.4)` |
| `--field` | `#FFFFFF` | `#1A1C20` |
| `--field2` | `#FFFFFF` | `#26292F` |
| `--dlg-line` | `transparent` | `#30333A` |
| `--dlg-shadow` | `0 24px 60px rgba(16,18,24,.18)` | `0 24px 60px rgba(0,0,0,.5)` |
| `--btn` | `#2547C9` | `#3B5BDB` |
| `--bg` | `#FFFFFF` | `#111214` |
| `--raised` | `#FFFFFF` | `#1B1D21` |
| `--side` | `#F7F7F5` | `#0C0D0F` |
| `--fill` | `#F1F1EE` | `#1F2126` |
| `--line` | `#ECECE8` | `#25272C` |
| `--line2` | `#D9D9D3` | `#3A3D44` |
| `--txt` | `#1B1B19` | `#ECECEA` |
| `--txt2` | `#43433F` | `#C9C9C5` |
| `--mut` | `#5E5E58` | `#A3A39D` |
| `--faint` | `#767670` | `#8C8C86` |
| `--ac` | `#2547C9` | `#7C9CFF` |
| `--ac-h` | `#1A36A0` | `#A5B8FF` |
| `--ac-bg` | `#F3F6FE` | `#161A2E` |
| `--on-ac` | `#FFFFFF` | `#FFFFFF` |
| `--ok` | `#15803D` | `#4ADE80` |
| `--warn` | `#9A4A00` | `#FBBF24` |
| `--warn-bg` | `#FFEFC9` | `#3A2A05` |
| `--warn-dot` | `#D97706` | `#F59E0B` |
| `--bad` | `#B91C1C` | `#F87171` |
| `--bad-bg` | `#FDE7E4` | `#3A1414` |
| `--bad-line` | `#F0C4BE` | `#5A2A27` |
| `--wa-bg` | `#EFEAE2` | `#0B141A` |
| `--wa-bubble` | `#FFFFFF` | `#202C33` |
| `--scrim` | `rgba(16,18,24,.38)` | `rgba(0,0,0,.62)` |

## Church logo

A church with a logo shows it; a church without one shows its initials in a grey circle. Foursquare TBC shows its crest everywhere it appears (`screens/owner/assets/foursquare-crest.png` is a 256px copy; use the full-size crest from the repo). The crest sits on a white circle with a 1px `--line2` ring, in both themes, because the crest image has a white background.

Edit church details shows the logo with **Replace** and **Remove**, and the note "Square PNG or JPG, up to 2 MB." The "No logo yet" sentence is only for a church without a logo.

## Motion

Short, ease-out, and never in the way. Values are in `tokens.css`.

- Curves: `--ease-out: cubic-bezier(.23,1,.32,1)` for most things; `--ease-drawer: cubic-bezier(.32,.72,0,1)` for the mobile sheet.
- Page content: each top-level block rises in, `translateY(6px)` to 0 with a fade, 240ms ease-out, staggered 30ms per block, capped at 120ms from the fifth block on.
- Dialog (desktop): scales from .96 and fades in, 240ms ease-out, from the top centre.
- Sheet (mobile): slides up from below, 320ms `--ease-drawer`.
- Scrim behind a dialog or sheet: fades in over 200ms.
- Buttons and the theme switch: scale to .97 while pressed, 160ms ease-out.
- Hover and focus colour changes: 150ms on background, border, shadow and colour (buttons, nav items, rows, tab bar items, inputs).
- Progress bar: segments grow from the left, 450ms ease-out, 50ms apart.
- Swapping content in place (for example Send test turning into its result): fade, scale from .97 and un-blur 2px, 200ms ease-out.
- Reduced motion: under `prefers-reduced-motion: reduce`, every entrance becomes a plain fade, the progress bar doesn't animate and buttons don't shrink when pressed. Nothing starts hidden; each element has its finished look without the animation.

## Wide monitors

Four screens have a wide version, light and dark: Churches, Church detail, WhatsApp health and Notifications. Import a church, Review an imported church and the Secretary's onboarding form have one too.

- Below 1600px wide: use the desktop layout, content up to 880px.
- From 1600px: screens with a list or table get a panel on the right instead of stretching lines across the screen.
  - Churches: the selected church, panel 440px.
  - Church detail: People moves to the panel and Recent activity is added, panel 400px. The activity entries are sample data.
  - WhatsApp health: the failed messages sit next to the table, panel 400px.
  - Notifications: the selected notification opens beside the list, panel 480px.
- Panel: 56px gap from the main column, a 1px `--line` rule on its left, 40px inner padding, sticky 48px from the top.
- Page padding goes from 64px to 80px on the sides (48px 80px 64px). Content stops at 1600px; on wider screens it stays next to the sidebar rather than centring.
- Type sizes don't grow. Dialogs stay the same size. Mobile is unchanged.

## What changed since the 14 Dec export

- Foursquare TBC shows its crest instead of "FT" on Churches (desktop, mobile and wide, light and dark) and in Edit church details.
- Edit church details: new copy, a 60-character limit on the church name and 20 on the short name, error text for an empty name or city, and Replace/Remove for the logo. Change Meta contact is no longer an owner screen.
- WhatsApp now sends from one Church Operations number for every church. The per-church Meta screens (Connect church WhatsApp and its dialogs) are parked and not in this export. New: WhatsApp message wording.
- New owner screens since 14 Dec: Invite a church, Import a church, Review an imported church, and the Secretary's onboarding form.
- The two off-scale sizes are gone: 13px became 14px, 15px became 16px.
- Mobile Notifications: "Grace Assembly's Secretary hasn't signed in" now uses the grey waiting icon, matching desktop and the grey "Waiting 4 days" chip.
- Notifications: "Meta approved new message wording" opens WhatsApp message wording, and "Meta raised our messaging limit" opens WhatsApp health, at every size in light and dark. Wide opens the desktop wording screen, since wording has no wide layout.

## Not settled yet

- Invite a church, Import a church and Review an imported church are waiting for Michael's check.
- The Secretary's onboarding form may still change.
- Whether IBM Plex Mono is for owner screens only or the whole app.
- How owner alerts reach the owner outside the app.
