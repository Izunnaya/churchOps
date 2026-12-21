# Server tests

Thirteen files, 352 cases. Named by what they hold the server to, not one per route
file — see **DEC-25** in `docs/CONVENTIONS.md` for why, and do not rename them to
match BLUEPRINT section 3's `OfferingRoute.test.ts` pattern.

This table is the mapping that naming would have given you.

## By route file

| Route file | Covered by |
| ---------- | ---------- |
| `routes/OfferingRoute.ts` | `offeringsChurchIsolation` (52), `offeringScopingAndRefusals` (28), `mountedRoutes` (22), `offeringActorNames` (8) |
| `routes/IncomeCategoryRoute.ts` | `incomeCategoryDuplicateNames` (7), and the category cases in `offeringsChurchIsolation` |
| `routes/PlatformAuthRoute.ts` | `ownerAuth` (24) |
| `routes/OwnerChurchRoute.ts` | `ownerChurches` (35) |
| `routes/AuthRoute.ts` | `loginThrottle` (2) covers `/login`'s throttle only. **The rest of this router has no suite** — though `/refresh` and `/logout` now have an owner-side equivalent in `ownerAuth` that the church side could be held to. |
| `app.ts` health route | `health` (4) |

## Not route tests

| File | What it holds | Why it is not named after a route |
| ---- | ------------- | --------------------------------- |
| `errorEnvelope` (27) | Every refusal is the same shape, and leaks nothing | Cuts across all four routers |
| `errorHandlerEnvironments` (5) | A raw error never reaches a user in production | The handler, not a route |
| `trustProxy` (8) | Who `req.ip` is, which decides whose throttle budget is spent | App setting, not a route |
| `loginThrottle` (2) | `middleware/limitLoginAttempts` | Middleware |
| `seedFixtures` (26) | The two-church fixtures are what the isolation tests assume | Test data |
| `testDatabaseSafety` (11) | Fixtures refuse to run against a database not named as a test database | The harness itself |

## Gaps this table makes visible

Writing it out is the point — these were not obvious from the file names.

- **`AuthRoute.ts` is the thin one.** Only `/login`'s throttle is covered. `verify-email`,
  `refresh`, `logout`, `forgot-password`, `reset-password`, `me` and `change-password` have no
  suite of their own beyond whatever `errorEnvelope` touches.
- **`PATCH /income-categories/:id` renaming** had no case at all until it answered 500 on the dev
  server on 17 Dec, because the handler still wrote a column slice T-0 had dropped. 333 tests
  missed it. If you add one test to this suite, add that one.
- **The owner console's screens are not covered here at all.** `ownerAuth` and `ownerChurches`
  test the endpoints; nothing tests that the console is actually gated, because the guard is
  frontend code. `frontend/` has no case for it either — it was verified in a browser. Worth a
  case when the owner screens stop running on data held in the browser.
- **Nothing advances an onboarding step.** `ownerChurches` proves the five steps are written
  with the first one under way, which is all that is true of a church created a second ago.
  There is no endpoint that moves a step, so there is nothing to test — and O1's progress bar
  will sit on step 1 for every church until there is.
- **`GET /api/owner/whatsapp/*` and `/notifications` do not exist.** O5 and O7 still read the
  browser store. Those four endpoints would be serving figures from Meta, which this platform
  is not connected to, so they were left out rather than stubbed with zeroes.

## Running them

```
npm test              # the whole suite
npm test -- health    # one file by substring
```

They need a database whose name marks it as a test database; `testDatabaseSafety` enforces that
and `.env.test` points at it. The hosted database can be slow enough to trip a default timeout,
so `errorHandlerEnvironments`, `offeringsChurchIsolation`, `incomeCategoryDuplicateNames`,
`ownerAuth`, `ownerChurches` and `trustProxy` set their own budget with `vi.setConfig` at the top of the file
rather than per case.

`seedFixtures` raises one case by name instead: it runs eleven sequential bcrypt compares at
cost 12, which is CPU-bound rather than latency-bound, and a file-wide budget there would hide a
real hang behind that one test's cost.
