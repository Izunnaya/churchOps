# Church Operations Platform

An operations platform for independent churches: which categories the offering
came in under, what each one counted to note by note, what was set aside to the
bucket account, who was present, which departments have reported, and what the
pastor has approved.

Multiple churches share one application and one database, each with its own
records, accounts, roles and configuration. A church user cannot discover or
reach another church through the app. Foursquare TBC in Lagos is the first
church using it, and is not the parent of the others.

**Live:** not deployed yet.

## Where it stands

The domain model is finished and the design is still moving. The server starts,
connects to a PostgreSQL database, and now answers on four mounted routers:
authentication, offerings, income categories and the platform operator's
sign-in. Both migrations have been applied and the seed creates two complete
churches, so the schema is real rather than described. The Prisma schema covers
every entity.

Mounting is what turned written code into the platform's live answer, so the
refusals got the same attention as the features. A record in another church, a
record that does not exist and a route that was never written all return one
fixed sentence with one status, byte for byte, so no response confirms that
something exists; every read and write is scoped to the church on the session
and never to anything a client sends; `helmet` sets the response headers;
nothing may be cached or served to a second caller on the strength of its URL;
and the session's church, account status and roles are re-read from the
database on every request rather than trusted from a token up to fifteen
minutes old.

The frontend is scaffolded: a Vite + React + TypeScript PWA carrying the theme
tokens, a module that owns the transport, and typed hooks for every offering and
income-category endpoint the server has written. One screen is built on top of
them, Offering Entry — adding a category, counting it note by note, and
finalizing — with every total coming from the server and none typed.

**Signing in works; the offering hooks still have not met a live endpoint.**
There is a sign-in screen, neutral by design — no crest, no church name, no
church picker, because one account belongs to one church and the username
resolves to it. Everything behind it is gated on the server's answer to `/me`
rather than on a token being present, since a token is a fifteen-minute
snapshot and the server re-reads the account on every request. Signing out
clears the whole query cache, not just the session, so a second person signing
in on the same device cannot be shown the first one's figures.

The offering and income-category hooks are a different matter: their request
and response types are still transcribed from the server's source rather than
confirmed against traffic, and the Offering Entry screen has never shown a real
figure. The screen that lists offerings does not exist, so nothing links to it
yet.

**The offering money path now matches the specification.** Four coupled
defects stood here until 17 December 2026 and all four are fixed, in one piece
of work, because they were one defect wearing four faces.

An offering's category is a reference to the church's own list, not text typed
on the day: a Treasurer writing "Tithes" where the table says "Tithe" used to
attract no set-aside at all, with nothing on screen showing the 10% had been
skipped. Bucket rates are dated rows that are appended and never edited, so
setting a new quarter's rate on Tuesday no longer rewrites what Sunday's
uncounted draft is set aside at — finalize resolves the rate in force on the
service's date and freezes it. A correction carries the category it belongs to
and whether it arrived as cash or a transfer, so the cash figure reconciled
against the bank deposit self-corrects. And set-aside and usable income are
computed from the revised figure, so a late ₦5,000 is rated like every other
naira instead of moving the total and attracting nothing.

What has not changed is the design's own worked example: ₦134,000 counted,
₦11,820 set aside, ₦122,180 usable. `server/src/domain/offering.check.ts`
asserts that and the four reproductions, and runs on its own.

On the server, `npx tsc --noEmit` reports no errors in the application code. The
account models carry a church, signing in reads it from the account row and
signs it into the session token, and everything downstream — the scoping
middleware and every scoped query — now runs on every request. `npm run dev`
answers `/health` without a database and the four routers with one.

**Signing out ends the token, not just the session row.** Disabling an account
was always immediate — both middlewares re-read the account on every request,
so a revoked Pastor's held token cannot approve an offering. Signing out was
not: neither access token named the session that issued it, so nothing could
ask whether that session had been revoked, and an operator who signed out from
a stolen laptop left a working token behind for a quarter of an hour. The
Treasurer who signs out on the shared vestry tablet was in the same position.

Both tokens now carry the id of the session that minted them. A token without
one is refused by the two verify functions rather than by a middleware, so no
later query can read an absent id, find nothing and let the request through.
The church check sits on the gate every authenticated route passes, not on the
scoping middleware, because two routes skip scoping and were the hole; the same
query reads the account and its church, so a disabled account and a suspended
church are caught there too. A revoked session is refused exactly as a forged
one is, so neither tells you about the other.

**Sign-in is throttled now; the rest of the auth surface is not.** Two keyed
buckets over a fifteen-minute sliding window stand in front of
`POST /api/auth/login` and turn a failure away before any bcrypt work happens:
twenty attempts per address, eight per username. The platform operator's
sign-in carries the same limiter, keyed on email. **Verification codes and
password reset still have no per-address limit**, so those two can be guessed
at as fast as the network allows; codes are capped only at five attempts each.
That is what now keeps this off the internet.

| Built                                                                      | Not yet built                                                               |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| The domain model, and an offering money path that matches it: category as a reference, dated rate history, corrections that carry their category and are rated | A screen for the bucket rates behind it — the endpoints append and read them, nothing renders them |
| The isolation rules the platform has to meet, written as a specification    | Every church-facing screen except Offering Entry and sign-in, starting with the one that lists offerings |
| A PostgreSQL database, every migration, a seed that creates two complete churches and one platform operator, and a green server run: 15 files, 436 tests | An endpoint that creates an operator: the seed is the only thing that writes one |
| A server test harness, a test database it may empty, two-church isolation suites that run against it, and a frontend suite that runs against the live process | A second church's worth of proof: the isolation suites cover the offering routes and the operator's sign-in, and nothing else |
| A `Church` model, a two-church seed, and a required church column on all 22 church-owned models | Any way to create an account: nothing writes a user but the seed             |
| Church scoping on every query, one middleware that resolves the church, the account's status and its roles from the database on every request, and a sign-in throttle in front of bcrypt | A throttle on verification codes and password reset, which sign-in now has and they do not        |
| The church column on the account models, and sign-in reading that church from the account and refusing a church that is not active | Any way to retire an account, which is disabling it rather than deleting it |
| The design: every role's journey, mobile and desktop, on one canvas               | Approval and revision screens: the endpoints answer and nothing calls them  |
| A fixed visual language: palette, type scale, status chips, touch metrics   | The single-account church path: "No approval needed" and the `RECORDED` status it ends in are decided and unbuilt |
| Prisma schema, 29 models and 17 enums, covering every entity               | Any WhatsApp integration at all: the screens are honest that there is none, and nothing sends a message |
| A frontend skeleton: Vite, React, the theme tokens, a PWA shell, the routing | The move from roles to positions: the docs now specify a permission per church, and the schema still carries `Role` and `UserRole` |
| The Offering Entry screen: categories, note-by-note counting, server-owned totals, finalize | Offering History, the screen that lists offerings and links into entry |
| Typed offering and income-category hooks, one module that owns the transport, and a sign-in screen gated on the server's own answer | Any proof that the offering hooks and their endpoints agree at run time |
| One refusal for a missing row, a row in another church and a row the caller may not have — identical to the byte | A screen that lists anything the mounted endpoints return                    |
| The money, error and HTTP helpers those files import                       | PDF export, notifications, offline attendance sync                          |
| An Express server with helmet, an origin allow-list, uncacheable responses and five mounted routers | Deployment, and the hosting decision it waits on                            |
| The platform owner screens, down to the wide-monitor layout, behind an operator sign-in, showing "Not connected yet" wherever a WhatsApp figure has no source | Any record of who changed a church, or what it was before: the edit saves, and nothing says whose it was |
| Three church endpoints for the operator — list, read one, create one | Anything that changes a church or invites its Secretary: the form creates one and nothing else acts on it |
| The churches list, the Add a church form and Edit details reading and writing the server: a church added or renamed in the console is a row in the database | Any way to change a church's Secretary, upload its logo or pause it — all three are still screens over a browser store |

**The owner console no longer shows figures it does not have.** The owner
screens — the church list, adding a church, the church detail, WhatsApp health,
the Secretary login and notifications — are built and navigable, including the
panel layout wide monitors get. Until 28 December they filled the WhatsApp
figures with invented ones: a 97% delivery rate on a notification screen, a
green "Connected" chip on a number that does not exist, "Healthy" on churches
with no connection at all. Nothing is connected to WhatsApp, so every one of
those now reads **"Not connected yet"**, and the chip is a neutral "Not
connected". A delivery rate of 0% is a claim; "we have not been told" is the
truth. Sending a Secretary her login is disabled, with the reason on screen,
rather than a button that appears to work.

Gone with them: the per-church WhatsApp number, the Meta admin contact who
existed to approve one, and the five-step onboarding tracker — all three
settled as never returning, and all three still being drawn until this slice.

They now sit behind an operator sign-in, which is the one part of that journey
with a server behind it. `/owner` redirects to `/owner/sign-in` until the server
answers who the operator is, and the gate is that answer rather than the
presence of a token, because an operator can be disabled inside the life of a
token they already hold. The sign-in form itself is not from a design frame —
the canvas has no artboard for it, and it is built from the owner kit's own
tokens so a real frame can replace it without undoing anything.

A platform operator can now sign in, and that is the only part of the journey
with a server behind it. `PlatformOperator` is its own table carrying no church
at all; its token is signed with its own secret, so a church session cannot
verify as an operator and an operator cannot pass a church route — the refusal
happens at the signature check, before any claim is read. `/api/owner/auth`
answers sign-in, refresh, sign-out and `me`.

**The operator can now read and create churches on the server.**
`/api/owner/churches` lists them, reads one, and creates one from the "Add a
church" form: the church, the state it starts in and its five onboarding steps
are written in one transaction, so a church can never render as an empty
progress bar that reads like one which has stalled. A church created this way
starts at `ONBOARDING`, not `ACTIVE`, which is what stops anyone signing in to
it — a church goes live only once its own WhatsApp is connected.

What an operator is shown is deliberately narrow: who the church is, how to
reach whoever administers its WhatsApp, how far onboarding has got, and two
account *counts*. Never a member, never a figure, never a record. The suite
asserts the exact set of fields the response carries, because a leak is an
extra key and only an exact comparison catches one.

Message counts and delivery rates still have no server behind them. Both come
from WhatsApp, which this platform is not connected to, so they are absent from
the response rather than defaulted to zero: a delivery rate of 0% is a claim,
and "we have not been told" is the truth. **The churches list and the Add a church form now read and write that
server.** A church added in the console is a row in the database, and it appears
in the list because the list asked the server. The seeded sample churches are
gone with it: WhatsApp health and the church detail screen now show the real
churches, and the real churches have no message history, so those screens read
as empty. That is the first time they have been honest.

**Every church sends from one number.** A per-church WhatsApp number, a display
name for Meta to approve, a Meta admin contact to chase about it and a
five-step onboarding tracker were all built, and all removed a few hours later
when Michael settled it: the product has one Church Operations number and four
of the tracker's five steps were steps of connecting a church's own. The Add a
church form is four sections where it was six, and the rail beside it is two
items where it was five. What replaces the tracker — whether the Secretary's
login was sent, whether she has signed in — is designed and not yet built, so
the screens say what is true instead of guessing at it.

**Editing a church now reaches the database.** `PATCH
/api/owner/churches/:id` saves its name, short name and city. Until this slice
the dialog wrote only to the browser: the screen said "saved", the value
survived a reload, and the server never heard about it — which reads as
permanently saved to that one operator on that one machine while no other
device shows it. A rename deliberately does not move the church's slug, because
the slug is identity and shifting it would move the church out from under
anything keyed on it.

Changing the Secretary, uploading a logo and pausing a church are still screens
over the browser store, and the logo field now says so rather than implying a
save.

The written routes predate the move to multiple churches, so scoping every
query and making every refusal identical came before mounting them rather than
after — retro-fitting that to endpoints already in use is how a leak ships.
The proof is no longer outstanding for the routes that have it. The two-church
suites run against a real database now, and they cover the offering routes and
the operator's sign-in; every router written after them will need its own. The
owner's church routes are the one set that is not church-scoped, and that is
not an exemption — an operator has no church to be scoped to, and the suite
proves a church user's own, correctly signed access token is refused there,
indistinguishably from no token at all.

## Running it locally

Needs Node 22 or later. The server answers a health check without a database,
and the authentication, offering, income-category, owner sign-in and owner
church routers with one. The frontend runs and builds, and shows a theme-check page at `/`.

```sh
cd server
npm install
npm run dev             # http://localhost:4000
curl localhost:4000/health   # {"status":"ok"}
```

| Command (in `server/`) | What it does                                       |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | nodemon + ts-node against `src/index.ts`            |
| `npm test`             | vitest + supertest against the app, against a test database |
| `npm run db:migrate`   | `prisma migrate dev`                                |
| `npm run db:seed`      | Loads the two fictional churches                    |
| `npx prisma generate`  | Regenerates the client into `src/generated/prisma`  |

There is still no `build`, no `lint` and no `format` on the server. **`DATABASE_URL`
is now required to start it**: the server connects before it binds the port and
exits if it cannot, because a server that accepts requests and then fails every
query is harder to diagnose than one that never came up. Copy `.env.example` to
`.env` and fill it in. `PORT` defaults to 4000. `JWT_SECRET` is read lazily and
matters only once tokens are signed, but it has no default — a shared fallback
signing secret is worse than a refusal to sign. `OWNER_JWT_SECRET` is the
same, and must not be set to the same value: a platform operator's token is
refused on a church route, and a church token on an operator route, at the
signature check, and that only holds while the two secrets differ. `CORS_ORIGIN` is the browser
origin allowed to call the server, comma-separated for more than one; left
empty it falls back to the Vite dev server at `http://localhost:5173`, so local
work needs nothing set.

`npm test` needs a database now. Some suites still go through supertest alone
and `/health` deliberately runs no query, but the isolation, seed and
owner-auth suites all read and write. A run loads `server/.env.test` and never
`.env`, and throws on startup if it is missing, because the fallback is what
would let a database-backed suite empty the development database without saying
so. Copy `.env.test.example` to `.env.test` and point `DATABASE_URL` at a
database the suite is allowed to truncate; the fixtures refuse to be written
unless the connected database is named as a test database.

A full run reports **15 files, 436 tests, all passing**, and takes between
five and six minutes, because the database is hosted and every authenticated
request makes at least two round trips to it. Two of the suites set their own
30-second per-test budget for that reason, stated at the top of each file:
vitest's 5-second default is shorter than a case that issues five or six
requests while working perfectly, and which cases overran moved between runs as
the link's latency changed.

```sh
cd frontend
npm install
npm run dev             # http://localhost:5173
```

| Command (in `frontend/`) | What it does                                                     |
| ------------------------ | ---------------------------------------------------------------- |
| `npm run dev`            | Vite dev server                                                   |
| `npm run build`          | Type-checks the app and the tests, then builds, service worker included |
| `npm run typecheck`      | The app, then the tests and the server types they assert against  |
| `npm run lint`           | oxlint, with warnings failing the run                             |
| `npm test`               | vitest                                                            |

`frontend/tests/` holds the Naira formatting rules, the transport's behaviour
against malformed and hostile failure bodies, the wire shape the real
`presentOffering` produces, the request shapes the client's types promise, the
Offering Entry screen driven through a real DOM, one test that runs against a
live server, and a compile-time contract comparing the client's offering type
with the type the server's own code produces. That last one is checked by
`npm run typecheck` and `npm run build` rather than run by vitest.

Most suites run in Node. A test that needs a browser opts in with
`// @vitest-environment jsdom` as a docblock on its first line, so only the
files that render pay for a DOM.

`npm test` on its own reports **11 files, 332 tests, all passing**: the
live-server test is excluded, because a machine with nothing listening would
otherwise report an absence as a failure. Start the server and pass its address
on the command line — `frontend/.env` is not enough, because the test config
reads the variable from the environment rather than from that file — and the
run becomes **12 files, 345 tests**, also all passing:

```sh
VITE_API_BASE_URL=http://localhost:4000 npm test
```

In `frontend/`, `npm run typecheck`, `npm run lint`, `npm run build` and
`npm test` are green. The contract assertions hold: the published offering type
says what the endpoint sends, because the presenter takes a category's id from
the saved row it is already reading, while the shared total calculation still
leaves that id optional so it can serve the provisional total the device shows
while counting. In `server/`, `npx tsc --noEmit` reports no errors.

## Repository layout

```
├── server/              Express + TypeScript API over PostgreSQL with Prisma
│   ├── prisma/
│   │   ├── schema.prisma    Every model, relation and constraint
│   │   ├── migrations/     The applied schema history
│   │   └── seed.ts          Fictional data only: two complete churches
│   └── src/
│       ├── index.ts         Connect to the database, then listen. Nothing else
│       ├── app.ts           Headers, origins, caching, the routers, the error envelope
│       ├── domain/          Offering rules and their checks
│       ├── lib/             Env, the Prisma client, money, errors, HTTP and auth helpers
│       ├── middleware/      authenticate, scopeToChurch, authorize, validate, headers, errors, the sign-in throttles
│       └── modules/         Route files for auth, offerings, income categories, the operator's sign-in and the operator's churches
├── frontend/            The React PWA: skeleton, theme, typed hooks, one screen
│   ├── src/
│   │   ├── api/             One file per resource, exporting its hooks
│   │   ├── components/      Props in, markup out: status chip, money, counting
│   │   ├── config/          Static option lists, such as the notes counted
│   │   ├── forms/           Each form owns its schema and calls back on save
│   │   ├── pages/           One per screen; composes hooks, never fetches
│   │   ├── lib/             The transport, Naira formatting, class merging
│   │   └── types.ts         The shapes the server returns and accepts
│   └── tests/               Naira formatting, the transport, the wire shape, the entry screen under a DOM, two contracts
├── design/              The frames, the tokens, and the canvas they came from
│   ├── README.md            Start here: what the frames are and how to read them
│   ├── index.html           Click through the frames in a browser
│   ├── screens/owner/       Static frames for the platform owner screens
│   ├── source/              The canvas files the frames were exported from, and its notes
│   ├── tokens.css           Colours, shadows and motion
│   └── DESIGN-SPEC.md       Tokens, states, component inventory, screen list
└── docs/
    ├── README.md            Which document wins, and what each one is for
    ├── domain.md            What the entities are and the rules on money
    └── architecture.md      How it is put together, and why Postgres
```

## Documentation

| Document                                           | Read it for                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| [docs/domain.md](docs/domain.md)                   | The Sunday being digitized, the entities, and every rule on money         |
| [docs/architecture.md](docs/architecture.md)       | How the packages fit, where authority lives, why PostgreSQL over MongoDB  |
| [design/README.md](design/README.md)               | The frames, the sizes, the type scale, the tokens, and how to read them    |
| [docs/OWNER-SCREENS-IMPLEMENTATION-PLAN.md](docs/OWNER-SCREENS-IMPLEMENTATION-PLAN.md) | The ordered plan for building the platform owner screens from the frames |

The blueprint, the build spec, the designer brief, the project brief, the
project handbook, the coding conventions, the build plan and the conflict
resolutions all live outside this repository, because they quote the church's
own figures and internal decisions. Where those documents disagree the
blueprint wins, then the build spec, then the designer brief, then the rest —
an order set on 17 December 2026, replacing the one that put the designer brief
first.

Design and domain decisions are tracked as a numbered register that started at
`DEC-01` to `DEC-12` and has since grown past it. Several are settled: one
account belongs to exactly one church; the sign-in page names no church; nobody
approves their own submission, in any church, even if the church asks for it;
and each church chooses its own structure of positions, permissions and
approvals at onboarding, with Foursquare TBC's locked. A revision to an approved
offering returns it for approval again, on an interim basis, pending the
alternative the brief still asks for. The rest are open, and each blocks named
work, which is why some things here are specified in detail and deliberately
not built. An older `Q`-numbered register in the conventions document is kept as
history where the two overlap.

## Design

The frames live in `design/`. Start with `design/README.md`, then open
`design/index.html` in a browser to click through them. `design/tokens.css`
carries the colours, shadows and motion, and `design/source/` holds the canvas
files the frames were exported from, along with the canvas's own notes.

**The frames are mockups.** Take values from them and build real components;
do not lift their markup. Each one shows its screen in a default state, and the
dialogs that change after a press — sending a test message, editing a church's
details — keep their other states in `design/source/`.

`design/screens/owner/` holds **78 frames for 16 screens**: each at 390px and
1280px, seven of them also at 1920px, every one in light and dark. The index
references all 78, and a frame it does not reference is not a live screen.

**That export lags the design canvas, and on at least two screens it is now
wrong.** The canvas is the source of truth. Its Add a church has four sections
and a two-item rail; the exported frame still has the six sections and five
steps of 4 December. Its churches list has no onboarding state at all — every
church is live, and "needs attention" means the Secretary has not signed in or
the day's message limit was reached. Check a screen against the canvas before
building it, not against the file in this folder.

Six further screens sit in `design/screens/owner/parked/`. They were drawn for
each church sending from its own WhatsApp number — connecting it, the Meta
admin, the reminders, the card, a rename waiting on Meta — and every church now
sends from one shared number, so nothing reaches them. They are kept rather
than deleted, because the design keeps them, and they are a version behind the
live frames. Nothing should be built from them.

Three older decks under `design/screens/` cover the church-facing journeys
instead, and four of the five were truncated in transfer at 256 KiB, so a deck
that stops mid-frame is missing content rather than showing all there is.

`design/source/` holds the canvas files those frames were exported from, with
each screen's interactive states. They load `design/source/support.js`, which
pulls React and Babel from a CDN as it starts, so serve `design/` over http and
have a network connection rather than opening them off disk. `design/_blob/`
carries the images they reference by hash.

## Deployment

Not deployed. The hosting decision has not been made, and it is the last task in
the build plan rather than an early one.

**It must not face the internet in this state**, and the reason is no longer that
there is nothing to reach. Four routers answer. Sign-in is throttled now;
verification codes and password reset are not, and that is set out above.
Whatever hosting is chosen, a throttle across the rest of the auth surface
comes before anything is exposed — and `trust proxy` has to be set for the
throttle to see real callers rather than one proxy.

## Stack

Express 5, TypeScript 5.9 (strict), Prisma 6.19 over PostgreSQL, `helmet` for
the response headers, `cors` for the origin allow-list, `jsonwebtoken` for
session tokens, `bcryptjs` for password hashing, `zod` for validation,
`nodemon` and `ts-node` in development.

The frontend is Vite 8, React 19, TypeScript (strict), Tailwind 4, TanStack
Query, react-hook-form with zod, sonner, lucide-react and `vite-plugin-pwa`,
with shadcn/ui configured and no primitive pulled in yet. Tests run on vitest.

Linting is oxlint rather than the eslint the Vite template ships, and it is the
one dependency outside the agreed list. The reason is that it covers TypeScript
and the rules of hooks without a plugin stack to keep in step, and it lints the
whole project in well under a second — which is what makes a lint step survive
being run on every slice rather than quietly skipped. Going back to eslint is a
config change, not a code change.

## Known gaps

Tracked here rather than quietly:

- Tenancy is modelled and partly enforced. Twenty-two models carry a required
  `churchId`, including the account; names that were globally unique —
  department, income category, the expense week — are unique per church
  instead; every relation between two church-owned rows is a composite foreign
  key on `[churchId, parentId]`, so the database itself refuses a row whose
  church differs from its parent's. That now covers the people a record names,
  so another church's pastor cannot be stored as the approver of this church's
  offering. The offering and income-category queries are scoped to the
  session's church. What is missing is proof: see the test gap below.
- An account belongs to one church and to one member of it. `User` carries a
  required `churchId` and a required, unique link to a `Member`, so someone who
  is not a member of the church cannot hold the office of Treasurer, and the
  person's name has one spelling in one place. Email and username stay unique
  across the whole platform, so a person serving two churches needs two
  addresses. Signing in puts that church into the session token, and nothing in
  `server/` fails to type-check any more.
- **There is no way to create an account.** Self-service registration is gone —
  an account is created by the Secretary from a member record — and the
  endpoint that does that has not been built. Today the only accounts that
  exist are the ones `prisma/seed.ts` writes, and the seed takes its password
  from the environment so that none is ever committed. Email verification is
  written and reachable but nothing issues a code any more.
- Cross-church *reads* are still controller discipline, not a database
  guarantee. A query that forgets its church filter compiles and returns another
  church's rows. Child-against-parent divergence is now enforced in the schema,
  but nothing stops an unscoped `findMany`. The two-church suites that turn the
  convention into a guarantee are written and run against a real database; they
  cover the offering routes and both operator surfaces, and every router written
  after them needs its own.
- An account that is named on a record cannot be deleted; it is disabled
  instead. A composite foreign key cannot also set itself to null on delete —
  Postgres would null the church column too, and that column is required — so
  the relations that record who recorded, finalized, approved or commented
  refuse the delete rather than blanking the name. That is the right direction
  for an audit trail, but there is no screen for disabling an account yet.
- `prisma/seed.ts` is outside `tsconfig.json`'s `include`, so the project's own
  `tsc --noEmit` does not check it. Widening that means moving `rootDir`, which
  belongs with the build and test setup rather than here.
- A bearer token in the `Authorization` header is the decided session scheme, so
  this is a risk accepted rather than a requirement still unmet. Both tokens are
  returned in the sign-in response body and the client sends the header back.
  **The exposure stands and is not mitigated:** a bearer token is reachable by
  script by definition, so one cross-site scripting bug would hand over a whole
  church's finances, and an httpOnly cookie is the thing that removes that. In
  exchange there is no cookie, so there is no CSRF surface to defend. The client
  holds the token in memory only, never in `localStorage`, and the whole scheme
  sits in one file, so the decision can be reversed without touching a hook.
- The offering hooks have still not been run against a working endpoint. The
  auth hooks have — signing in and `/me` are what the gate is built on — but the
  hooks for offerings and income categories are typed from the server's source
  and structured against its routers without ever having been pointed at one,
  so not one of them has had a reply. What is proven either way is the failure
  path: the transport is tested against the live process, and an error page
  that is not the server's own envelope arrives as a sentence rather than as a
  crash.
- The bucket rates have endpoints and no screen. `POST /api/income-categories/:id/rates`
  appends a rate and the list returns the one in force today, but nothing renders
  the history, so a Treasurer cannot yet see that a rate changed in March or
  what the rate was before it. The figures are right; the explanation of them is
  not built.
- A session survives a reload but not a closed tab. The access token is still
  held in a module variable and never in storage, so nothing on the page can
  read one out. The refresh token is kept in `sessionStorage`, which is what a
  reload spends to get a new access token: it is single-use, the server rotates
  it on every use, signing out revokes it, and it buys an access token and
  nothing else. `sessionStorage` rather than `localStorage` so a shared device
  does not hand the next person the previous one's session. A 401 renews once
  before the session is called over, because the access token is fifteen
  minutes and a person's reading is not.
- Sign-in is rate-limited and the rest of the auth surface is not. Both
  sign-ins, the church one and the operator's, turn a failure away before
  bcrypt runs, at twenty attempts per address and eight per account over a
  fifteen-minute window — written here rather than pulled from a library the
  project has not agreed to add. **Verification codes and password reset still
  have no per-address limit.** Codes are capped at five attempts each, and every
  failure there answers with one sentence, so the endpoint cannot be used to
  discover who holds an account. Two things about the limiter are worth knowing
  before it is trusted: the buckets are plain maps in one process, capped at ten
  thousand keys, so a second instance would start its own count; and Express's
  `trust proxy` is set from `TRUST_PROXY_HOPS`, which defaults to 0 — correct
  for a server reached directly, and the number of proxies has to be given
  before deploying behind one.

- The only platform operator is the one the seed writes, and it is a fixture.
  `prisma/seed.ts` creates `owner@churchops.test` with `SEED_USER_PASSWORD`, on
  a domain RFC 2606 reserves so it can never collide with a real mailbox. The
  seed refuses to run against `NODE_ENV=production` and refuses to run at all
  until it is told which database it may rewrite, so this cannot create an
  operator anywhere real. There is still no endpoint that creates one, which is
  deliberate: a real deployment's first operator is inserted by hand.

- `frontend/tests/liveTransport.test.ts` only runs when `VITE_API_BASE_URL`
  is set and a server is up, so a default `npm test` says nothing about it. It
  spent the time between the routers being mounted and 17 Dec asserting that the
  offering router was *not* mounted, and nobody saw it, because nobody had run
  it. It is correct now and it is still the one suite whose silence means
  "not run" rather than "passed".
- A Church Secretary can work out the bucket rate for a category even though the
  rate is not sent to her. She sees each category's amount and the offering's
  total set-aside, and the rate is one division: on the project's own worked
  example, 1,182,000 over 11,820,000 is exactly 10%. Three per-category fields
  are withheld from her, but that is tidiness rather than a boundary — do not
  mistake it for one. Keeping the aggregate visible is deliberate: she is granted
  the weekly financial report, and that report carries the set-aside and usable
  income. The real fix, if the rate ever needs to be confidential from her, is to
  serve those figures from the weekly report endpoint under its own
  authorization, not to withhold more fields here.
- Two findings from the review pass are recorded and not yet fixed: approval
  lives in three mutable columns, so a revision followed by a re-approval
  overwrites who approved the original figure and when; and category-name
  uniqueness is case-insensitive in the controller but case-sensitive in the
  database, while the rate lookup has no deterministic order, so two
  differently-cased categories of the same name can return different deductions
  on consecutive reads.
- `AttendanceSummary` stores the Men/Women/Children split as typed numbers, and
  `Member` has no date of birth, so the split is a headcount rather than derived
  from age as the specification requires. Changing the child-age threshold later
  cannot correct past summaries.
- `Church.enabledModules` is stored and never read, so it looks like access
  control and is not.
- Installed packages drift from the conventions in three places: `zod` where
  `express-validator` is specified, `bcryptjs` where `bcrypt` is, and oxlint
  where the conventions name no linter at all. The first two are the server's
  and predate this; the third is recorded in the stack section above with its
  reason.
- The church crest asset is missing; screens use the documented four-square
  fallback until it is exported from the design project.
- `server/src/modules/` and `server/src/domain/` do not match the documented
  `routes/` and `controllers/` layout, and will be moved.

## A note on data

This repository is public and contains **no real church data**. No member names,
no real figures, no credentials, no `.env` files. Seed data and everything
appearing in the design frames is fabricated.
