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

The domain model and the design are finished. The server starts, connects to a
PostgreSQL database, and now answers on three mounted routers: authentication,
offerings and income categories. Both migrations have been applied and the seed
creates two complete churches, so the schema is real rather than described. The
Prisma schema covers every entity.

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

**None of those hooks has ever reached a live endpoint.** The endpoints answer
now, but nothing on the frontend has been run against them: the request and
response types are still transcribed from the server's source rather than
confirmed against traffic. The screen renders and builds; it has never shown a
real figure, and nothing links to it yet, because the screen that lists
offerings does not exist.

**The offering money path is reachable and still does not match the
specification.** Four coupled defects are known and recorded, and mounting the
router published them rather than fixing them: the income category on an
offering is free text matched to the rate table by lowercased string, so a
"Tithes" typed where the table says "Tithe" silently attracts no set-aside;
there is no rate history, so finalizing a draft after a rate change sets money
aside at today's rate against a week that had another one; a revision carries
no category and no cash-or-transfer marker; and the set-aside and usable-income
figures ignore revision deltas entirely. They are one piece of work and they
wait on two open domain questions, so **the figures this path produces are not
yet trustworthy for a real church.** Nothing in the interface claims otherwise,
and nobody should deploy it believing otherwise.

On the server, `npx tsc --noEmit` reports no errors in the application code. The
account models carry a church, signing in reads it from the account row and
signs it into the session token, and everything downstream — the scoping
middleware and every scoped query — now runs on every request. `npm run dev`
answers `/health` without a database and the three routers with one.

**Signing in is live, and nothing throttles it.** There is no per-address or
per-IP limit on sign-in, on verification codes or on password reset, so an open
sign-in endpoint can be guessed at as fast as the network allows. A limiter is
its own piece of work and is not in yet; until it is, this should not face the
internet. Verification codes are at least capped at five attempts per code.

| Built                                                                      | Not yet built                                                               |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| The domain model: entities, computations, state machines, validation rules  | **An offering money path that matches the specification** — reachable now, and four known defects stand |
| The isolation rules the platform has to meet, written as a specification    | Every church-facing screen except Offering Entry, and the sign-in the protected ones wait on |
| A PostgreSQL database, both migrations, and a seed that creates two complete churches | A database the suites can reach: the database-backed tests need one `server/.env.test` may empty |
| A server test harness: vitest, supertest, and the app split from the listener | Proof at run time that the isolation holds — the two-church suites are written and have not run |
| A `Church` model, a two-church seed, and a required church column on all 22 church-owned models | Any way to create an account: nothing writes a user but the seed             |
| Church scoping on every query, and one middleware that resolves the church, the account's status and its roles from the database on every request | A throttle in front of sign-in, verification codes and password reset        |
| The church column on the account models, and sign-in reading that church from the account and refusing a church that is not active | Any way to retire an account, which is disabling it rather than deleting it |
| The design: 88 screens across five roles, mobile and desktop               | Approval and revision screens: the endpoints answer and nothing calls them  |
| A fixed visual language: palette, type scale, status chips, touch metrics   | A path for a church where one person holds both offices, now that no account may approve its own count |
| Prisma schema, 26 models and 15 enums, covering every entity               | A backend for the platform owner screens, and any way for an owner to sign in |
| A frontend skeleton: Vite, React, the theme tokens, a PWA shell, the routing | Any proof that a hook and its endpoint agree at run time        |
| The Offering Entry screen: categories, note-by-note counting, server-owned totals, finalize | Offering History, the screen that lists offerings and links into entry |
| Typed offering and income-category hooks, and one module that owns the transport | Auth hooks — eight endpoints written on the server, called by nothing  |
| One refusal for a missing row, a row in another church and a row the caller may not have — identical to the byte | A screen that lists anything the mounted endpoints return                    |
| The money, error and HTTP helpers those files import                       | PDF export, notifications, offline attendance sync                          |
| An Express server with helmet, an origin allow-list, uncacheable responses and three mounted routers | Deployment, and the hosting decision it waits on                            |
| The seven platform owner screens, down to the wide-monitor layout — on invented sample data in the browser | Anything behind those screens: they read and write a local store, not a server |

**The platform owner screens run on sample data only.** The seven owner
screens — the church list, adding a church, connecting its WhatsApp, the
church detail, WhatsApp health, the Secretary login and notifications — are
built and navigable, including the panel layout wide monitors get. Every
figure, name and number in them is invented and lives in the browser, and
there is no owner account, no owner sign-in and no endpoint behind any of it.
They demonstrate the journey; they do not administer anything.

The written routes predate the move to multiple churches, so scoping every
query and making every refusal identical came before mounting them rather than
after — retro-fitting that to endpoints already in use is how a leak ships.
What is still outstanding is the proof: the two-church suites are written and
need a database they are allowed to empty before they can run.

## Running it locally

Needs Node 22 or later. The server answers a health check without a database,
and the authentication, offering and income-category routers with one. The
frontend runs and builds, and shows a theme-check page at `/`.

```sh
cd server
npm install
npm run dev             # http://localhost:4000
curl localhost:4000/health   # {"status":"ok"}
```

| Command (in `server/`) | What it does                                       |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | nodemon + ts-node against `src/index.ts`            |
| `npm test`             | vitest + supertest against the app, no port bound   |
| `npm run db:migrate`   | `prisma migrate dev`                                |
| `npm run db:seed`      | Loads the two fictional churches                    |
| `npx prisma generate`  | Regenerates the client into `src/generated/prisma`  |

There is still no `build`, no `lint` and no `format` on the server. **`DATABASE_URL`
is now required to start it**: the server connects before it binds the port and
exits if it cannot, because a server that accepts requests and then fails every
query is harder to diagnose than one that never came up. Copy `.env.example` to
`.env` and fill it in. `PORT` defaults to 4000. `JWT_SECRET` is read lazily and
matters only once tokens are signed, but it has no default — a shared fallback
signing secret is worse than a refusal to sign. `CORS_ORIGIN` is the browser
origin allowed to call the server, comma-separated for more than one; left
empty it falls back to the Vite dev server at `http://localhost:5173`, so local
work needs nothing set.

`npm test` needs no database today — the suites exercise the app through
supertest and `/health` deliberately runs no query — but it does need
`server/.env.test` to exist. A test run loads that file and never `.env`, and
throws on startup if it is missing, because the fallback is what would let the
first database-backed suite empty the development database without saying so.
Copy `.env.test.example` to `.env.test` and point `DATABASE_URL` at a database
the suite is allowed to truncate.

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

`npm test` on its own reports **7 files, 262 tests**: the live-server test is
skipped, because a machine with nothing listening would otherwise report an
absence as a failure. Copy `frontend/.env.example` to `.env`, set
`VITE_API_BASE_URL` to the server's address and start the server, and the run
becomes **8 files, 274 tests**:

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
│       ├── middleware/      authenticate, scopeToChurch, authorize, validate, headers, errors
│       └── modules/         Route files for auth, offerings and income categories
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
├── design/              Design frames, and the consolidated design spec
│   └── DESIGN-SPEC.md       Tokens, states, component inventory, screen list
└── docs/
    ├── domain.md            What the entities are and the rules on money
    └── architecture.md      How it is put together, and why Postgres
```

## Documentation

| Document                                           | Read it for                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| [docs/domain.md](docs/domain.md)                   | The Sunday being digitized, the entities, and every rule on money         |
| [docs/architecture.md](docs/architecture.md)       | How the packages fit, where authority lives, why PostgreSQL over MongoDB  |
| [design/DESIGN-SPEC.md](design/DESIGN-SPEC.md)     | Palette, type scale, status chips, metrics, and all 88 screens            |

The designer brief, the build spec, the project brief, the project handbook, the
coding conventions, the build plan and the conflict resolutions all live outside
this repository, because they quote the church's own figures and internal
decisions. Where those documents disagree the designer brief wins, then the build
spec, then the project brief, then the handbook.

Design and domain decisions are tracked in that brief as a numbered register,
`DEC-01` to `DEC-12`. Two have since been settled: one account belongs to
exactly one church, and a revision to an approved offering returns it for
approval again — the second on an interim basis, pending the alternative the
brief still asks for. The other ten are open, and each blocks named work, which
is why some things here are specified in detail and deliberately not built. An older `Q`-numbered register in the conventions document is kept as
history where the two overlap.

Four of the five design frame files were truncated in transfer at 256 KiB, and
`design/DESIGN-SPEC.md` records which file recovers each missing section.

## Deployment

Not deployed. The hosting decision has not been made, and it is the last task in
the build plan rather than an early one.

**It must not face the internet in this state**, and the reason is no longer that
there is nothing to reach. Three routers answer: signing in is live and nothing
throttles it, and the offering money path is reachable while four known defects
in it stand. Both are set out above. Whatever hosting is chosen, a throttle in
front of sign-in and a conforming money path come before anything is exposed.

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
  but nothing stops an unscoped `findMany`. The two-church test suite is what
  turns the convention into a guarantee, and it is not written yet.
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
- Nothing on the frontend has been run against a working endpoint. The hooks
  for offerings and income categories are typed from the server's source and
  structured against its routers; the routers answer now, but no hook has been
  pointed at one, so not one of them has ever had a reply. What is proven is the
  failure path: the transport is tested against the live process, and an error
  page that is not the server's own envelope arrives as a sentence rather than
  as a crash.
- The offering money path is live and still does not conform to the
  specification. Four coupled defects stand — a free-text category matched to
  the rate table by lowercased string, no rate history behind a finalize, a
  revision with no category and no cash-or-transfer marker, and a set-aside
  that ignores revision deltas. Mounting the router made them reachable
  instead of theoretical; they are one piece of work, they wait on two open
  domain questions, and until they are settled **no figure this path reports
  should be relied on.**
- No sign-in screen and no auth hooks. Eight auth endpoints are written on the
  server and nothing calls them, so there is no way into the app yet and no
  protected route to come back to.
- Nothing is rate-limited — not sign-in, not verification codes, not password
  reset — and **sign-in is now reachable**, which is the combination that
  matters: an open endpoint with no throttle can be guessed at as fast as the
  network allows. Verification codes are at least capped at five attempts per
  code, and every failure there answers with one sentence so the endpoint
  cannot be used to discover who holds an account. Per-address and per-IP
  limits need a library this project has not agreed to add yet, and this should
  not face the internet until they are in.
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
