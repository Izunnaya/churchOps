# Server tests

Fifteen files, 429 cases. Named by what they hold the server to, not one per route
file — see **DEC-25** in `docs/CONVENTIONS.md` for why, and do not rename them to
match BLUEPRINT section 3's `OfferingRoute.test.ts` pattern.

This table is the mapping that naming would have given you.

## By route file

| Route file | Covered by |
| ---------- | ---------- |
| `routes/OfferingRoute.ts` | `offeringsChurchIsolation` (52), `offeringScopingAndRefusals` (28), `mountedRoutes` (22), `offeringActorNames` (8) |
| `routes/IncomeCategoryRoute.ts` | `incomeCategoryDuplicateNames` (7), and the category cases in `offeringsChurchIsolation` |
| `routes/PlatformAuthRoute.ts` | `ownerAuth` (24), and the sign-out half of `sessionRevocation` |
| `routes/OwnerChurchRoute.ts` | `ownerChurches` (31), and `sessionRevocation`'s operator cases |
| `routes/AuthRoute.ts` | `loginThrottle` (2) covers `/login`'s throttle only. **The rest of this router has no suite** — though `/refresh` and `/logout` now have an owner-side equivalent in `ownerAuth` that the church side could be held to. |
| `app.ts` health route | `health` (4) |

## Not route tests

| File | What it holds | Why it is not named after a route |
| ---- | ------------- | --------------------------------- |
| `sessionRevocation` (29) | Signing out ends a held access token, and a disabled account or a church off ACTIVE is refused the same way, on both surfaces (CONVENTIONS section 6) | One property over two middlewares and two routers; the cases only mean anything side by side |
| `errorEnvelope` (27) | Every refusal is the same shape, and leaks nothing | Cuts across all four routers |
| `errorHandlerEnvironments` (5) | A raw error never reaches a user in production | The handler, not a route |
| `trustProxy` (8) | Who `req.ip` is, which decides whose throttle budget is spent | App setting, not a route |
| `loginThrottle` (2) | `middleware/limitLoginAttempts` | Middleware |
| `seedFixtures` (26) | The two-church fixtures are what the isolation tests assume | Test data |
| `testDatabaseSafety` (11) | Fixtures refuse to run against a database not named as a test database | The harness itself |

`tests/sessionFixtures.ts` is not a suite and holds no cases. It is the one place a test
creates the `Session` or `PlatformOperatorSession` row an access token names, because both
tokens carry a required `sessionId` and both verifiers refuse one without it (CONVENTIONS section 6). It has
no option that skips the session check and must never grow one.

`tests/sessionRowDouble.ts` is the other half of that, for the two suites that run with no
database and stand a recorder in prisma's place — `mountedRoutes` and
`offeringScopingAndRefusals`. It is the one place the shape of `authenticate`'s
`session.findUnique` is written down for a fake: the session, the account's status and the
church's status. It had been written down in both fakes, which is why widening that one
`select` by a line on 2026-12-28 failed 93 cases in two files while changing nothing in the
application. It returns a live session for a live account in a live church and nothing else;
like `sessionFixtures.ts` it has no option that skips the check, and every refusal it could
have faked is proved against real rows in `sessionRevocation` and `offeringsChurchIsolation`.

## Gaps this table makes visible

Writing it out is the point — these were not obvious from the file names.

- **`AuthRoute.ts` is the thin one.** Only `/login`'s throttle is covered. `verify-email`,
  `refresh`, `logout`, `forgot-password`, `reset-password`, `me` and `change-password` have no
  suite of their own beyond whatever `errorEnvelope` touches. `logout` and `me` are now
  partly covered: `sessionRevocation` signs in, signs out and re-presents the access token
  against both of them. Nothing still tests `verify-email`, `forgot-password`,
  `reset-password` or `change-password`.
- **`PATCH /income-categories/:id` renaming** had no case at all until it answered 500 on the dev
  server on 17 Dec, because the handler still wrote a column slice T-0 had dropped. 333 tests
  missed it. If you add one test to this suite, add that one.
- **The owner console's screens are not covered here at all.** `ownerAuth` and `ownerChurches`
  test the endpoints; nothing tests that the console is actually gated, because the guard is
  frontend code. `frontend/` has no case for it either — it was verified in a browser. Worth a
  case when the owner screens stop running on data held in the browser.
- **The five-step tracker is gone and nothing replaced it** (DEC-28, 21 Dec). Four of its five
  steps were per-church-number steps. The canvas's O1 now computes "needs attention" from
  whether the Secretary's login was sent and whether she has signed in — neither of which the
  server records, so neither is tested, because there is nothing there to test.
- **`ownerChurches` pins `ChurchStatus.ONBOARDING` as the created state**, which is the
  conservative answer and not a settled one. The canvas shows every church as live from
  creation. That case exists so flipping it has to be deliberate.
- **`GET /api/owner/whatsapp/*` and `/notifications` do not exist.** O5 and O7 still read the
  browser store. Those endpoints would be serving figures from WhatsApp, which this platform is
  not connected to, so they were left out rather than stubbed with zeroes.

## Running them

```
npm test              # the whole suite
npm test -- health    # one file by substring
```

They need a database whose name marks it as a test database; `testDatabaseSafety` enforces that
and `.env.test` points at it. The hosted database can be slow enough to trip a default timeout,
so `errorHandlerEnvironments`, `offeringsChurchIsolation`, `incomeCategoryDuplicateNames`,
`ownerAuth`, `ownerChurches`, `sessionRevocation` and `trustProxy` set their own budget with `vi.setConfig` at the top of the file
rather than per case.

`seedFixtures` raises one case by name instead: it runs eleven sequential bcrypt compares at
cost 12, which is CPU-bound rather than latency-bound, and a file-wide budget there would hide a
real hang behind that one test's cost.
