# Church Ops design handoff

Exported 3 Dec 2026. This replaces any earlier export. Delete the old /design folder before adding this one.

## Read in this order

1. `Project Brief v2.md`: every decision, including accounts, WhatsApp per church and AI help (updated 3 Dec).
2. `Design corrections - offering and approvals.md`: the treasurer's corrections.
3. `screens/`: every screen, mobile 390 and desktop 1280, each labelled with an ID (T2, S19, O3...). Open them in a browser.
   - `1 Access, Getting in, Owner, Treasurer, Shared.html`: A, F, O, T, X, N screens
   - `2 Pastor and Secretary.html`: P and S screens
   - `3 Leader, Usher, Second church.html`: L and U screens, plus second-church variants
4. `Prototype.html`: the mobile screens wired together. Shows which tap leads where.
5. `source/v2-kit.js`: the generator for every screen. Each `D('T','T2',...)` call is one screen. Use it for exact copy, colours, sizes and spacing.

## Design rules to carry into the code

- Type sizes: 12, 14, 16, 18, 20, 24, 28, 32px only.
- Status colours by meaning: amber = you must act, grey = waiting on someone else, green = done, red = problem. Blue is only for things you can tap.
- One primary button per screen.
- AI suggestions always sit in the dashed "Suggested" box. AI never produces a total and never approves anything. Every number is computed by the app.
- No one signs up. Owner adds a church, its WhatsApp, then its first Secretary. The Secretary adds everyone else. Logins are one-time WhatsApp links from the church's own number.

## Outdated

`outdated/Build Spec v1.md` predates v2. Its data model, permissions and notification table are still useful, but these parts are wrong and the brief wins:
- Accounts: it describes self-registration with email codes and Secretary approval. Replaced.
- Scope: it lists multiple churches as out of scope. v2 is multi-church.
- WhatsApp: it doesn't know each church sends from its own number.
- It points at old design files. Use `screens/` instead.

The screens are mockups. Rebuild them as real components; don't copy their inline-styled HTML.
