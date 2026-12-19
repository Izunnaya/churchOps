# Doc changes, 17 December 2026

Every change made to the project docs on 17 December 2026, and the decision behind it. The
decisions are Michael's, from 16 December 2026:

1. **Sign-in stays as the original docs have it.** DEC-01 neutral sign-in page, DEC-02 one
   account in one church, username or email plus password.
2. **Each church chooses its own hierarchy at onboarding.** Positions, what each can see and do,
   who approves what. Foursquare TBC's is settled and locked; only the platform owner changes it.
   The elder or trustee fallback is dropped. Recorded as new **DEC-21**.
3. **Nobody approves their own submission, in any church, even if the church asks.** A church
   with only one person can mark a document "No approval needed", and it then says it was not
   independently approved. **DEC-03 decided.** Michael then chose single-account churches only:
   the setting switches off by itself once a second account exists.
4. **The invited person, usually the Secretary, sets up a new church.** Their account gets
   "manage structure and accounts", which replaces the separate `CHURCH_ADMIN` role. At least one
   position always holds it.
5. **DEC-15 stands.** The owner sees metadata only; no break-glass access.

## New file

- `README.md`: which document wins (BLUEPRINT, then Build Spec, then Designer Brief v1.3, then
  the rest), what each document is for, and `V2-IMPORT.md` filed under `archive/`. Michael said
  "Add the README" on 16 December.

## BLUEPRINT.md

| Where | Change | Decision |
|---|---|---|
| Top | "Updated 17 December 2026" note; a paragraph saying the README now sets which document wins | 1 to 5, README |
| Vocabulary | Church user, Position, Permission, Approver, Structure, Church administrator rows replace Role and `CHURCH_ADMIN` | 2, 4 |
| After vocabulary | "Role names in this document" mean Foursquare's positions, or whichever position holds the same permissions | 2 |
| §1 operator note | DEC-15 still stands; the operator's one church-side write is a locked structure, never who holds a position | 2, 5 |
| §2 rules | A2 now names permissions; new rules AP1 to AP5 (no self-approval, approver from the church's choice, "No approval needed" ends `RECORDED`, at least one manager, locked structure refuses changes) | 2, 3, 4 |
| §3 layout | `StructureRoute.ts`, `PlatformStructureRoute.ts`; `authorize(...permissions)`; `ProtectedRoute` takes permissions | 2 |
| §4 token | Church token carries `kind`, `sub`, `churchId` only; permissions read per request; switcher lists positions | 2 |
| §5 schema | `Role` enum and `UserRole` removed; seed gives Living Spring Foursquare's locked structure and Everlasting Vine a different one | 2 |
| New §5a | Permission list, Foursquare's locked structure as positions, models `Position`, `PositionPermission`, `UserPosition`, `ApprovalRoute`, `Church.structureLocked`, new `RECORDED` status | 2, 3 |
| §6 lifecycle | Approve creates the invited person, placed in a position holding manage structure and accounts; structure must be saved before other accounts | 4 |
| §7.2 | Approve body takes `invitedPerson`; operator structure endpoints added | 4, 5 |
| §7.4 | Gated by `MANAGE_STRUCTURE_AND_ACCOUNTS`; accounts take positions; `LAST_ADMIN` becomes `LAST_MANAGER` | 4 |
| New §7.4a | Church structure endpoints | 2 |
| §7.8 | Self-approval line now decided (AP1, AP2, AP3) | 3 |
| §8 tests | Structure and approval tests; operator structure view never returns a person | 2, 3, 5 |
| §9 screens | C1 to C3 gated by permission; new C4 Church structure and PL8 Locked structure, both undesigned | 2, 4 |
| §12 slices | 3, 5, 6, 9, P-1 updated; new slice 6a for structure | 2, 3, 4 |
| §13 | D4 and D5 struck through and replaced; D6 and D14 reworded; new D15 to D20; new §13a lists the five decisions | 1 to 5 |
| §13 still open | DEC-01 and DEC-03 taken off the open list | 1, 3 |

## Build Spec v1.md

| Where | Change | Decision |
|---|---|---|
| Top | "Updated 17 December 2026" note | all |
| §2 | Each church chooses its positions; the table is Foursquare's locked structure; accounts row no longer an assumption; two rows added (place people, change structure); rules for self-approval, "No approval needed", at least one manager | 2, 3, 4 |
| §3 | `User.roles[]` becomes `positions[]`; short entry for positions, capabilities and approval routes | 2 |
| §5 | Report and department report machines: approver is never the submitter; "No approval needed" goes to `recorded` | 3 |
| §7 | Note that recipient names are Foursquare's positions | 2 |
| §16.5 | Positions per church; DEC-02 decided and confirmed | 1, 2 |
| §17 | Update note; DEC-14, DEC-15, DEC-18 marked; DEC-21 row added | 2, 4, 5 |

## CONVENTIONS.md

| Where | Change | Decision |
|---|---|---|
| §1 | Which position approves is church data; the rules stay in code | 2, 3 |
| §2 | `requireRole("TREASURER")` becomes `requirePermission("RECORD_OFFERINGS")`; permissions come from the database per request; new rule "Nobody approves their own submission" | 2, 3 |
| §6 | New entries at the top: DEC-03 decided, DEC-21, DEC-14 church side, DEC-01 and DEC-02 confirmed. The 2026-12-02 DEC-03 interim is marked superseded and its open question answered | 1 to 4 |

## BUILD-PLAN.md

| Where | Change | Decision |
|---|---|---|
| Top | "Updated 17 December 2026" note | all |
| Rules | Role names in slices mean Foursquare's positions | 2 |
| DEC table | DEC-01 and DEC-03 decided; DEC-14, DEC-15, DEC-18 status noted; DEC-21 added | 1 to 5 |
| 1.2 | Positions per church; the two churches seed different structures | 2 |
| New 1.2b | Church structure backend | 2, 4 |
| 1.3 | `requirePermission`, permissions loaded per request | 2 |
| 1.4a | DEC-01 no longer blocks; sign-in confirmed neutral | 1 |
| 1.4b | Position switcher; nav by permission | 2 |
| New 1.4c | Church structure screen, needs design | 2, 4 |
| 3.5, 7.2 | No self-approval; approver is the church's chosen position; "No approval needed" path | 3 |

## CONFLICTS-RESOLVED.md

| Where | Change | Decision |
|---|---|---|
| Intro | Five new conflicts noted | all |
| Authority | Dated note: the README's order now governs; the old order stays as the record for C1 to C19 | README |
| C9 | Note that it still holds with positions | 2 |
| New section | C20 structure per church, C21 first church account, C22 self-approval, C23 sign-in, C24 owner access | 1 to 5 |

## Choices this update made, for Michael to check

These carry the decisions into the design. They are BLUEPRINT §13 rows D15 to D20.

- **D15.** The list of permissions is fixed by the product. A church chooses which positions hold
  each one but cannot invent a new one.
- **D16.** Permissions are read from the database on every request, so a change applies at once.
- **D17.** "No approval needed" is set per kind of document, and such documents end in a new
  `RECORDED` status. Michael has since settled the open part: single-account churches only. The
  request that creates or enables a second account must name approvers and switches the setting
  off in the same transaction. Documents already `RECORDED` stay `RECORDED` (this update's choice).
- **D18.** "Own submission" includes having finalized an offering the weekly report carries.
- **D19.** A new church's invited person starts with only manage structure and accounts, and must
  save a structure before any other account can exist.
- **D20.** The platform owner changes a locked structure through an endpoint that returns no
  person, which keeps DEC-15 whole.

## Second pass, 17 December 2026: "No approval needed" is for single-account churches only

Michael answered D17 on 16 December: "Single-account only".

| File | Change |
|---|---|
| `BLUEPRINT.md` | AP3 rewritten; 5a notes `RECORDED` is final; 7.4 create and enable take `approvals` and refuse with `409 APPROVERS_REQUIRED`; 7.4a refuses "No approval needed" with more than one account; two tests added; D17 and 13a updated |
| `CONVENTIONS.md` | DEC-03 entry: the open question replaced by the decision |
| `CONFLICTS-RESOLVED.md` | C22 names the single-account rule |
| `Build Spec v1.md` | §2 rule names the single-account rule |
| `CHANGELOG-2026-12-17.md` | Decision 3, D17 and this section |

## Left alone on purpose

- The WhatsApp model (platform number or per-church Meta sign-in): not decided.
- Q2 and Q8, and REVIEW-FINDINGS F-02 (the money path): decided in the third pass below.
- How the invited person's details reach the owner (the invite link screens): belongs to the owner
  screens plan, still being drawn. BLUEPRINT §7.1 and D3 (the public application form) are
  unchanged.
- Build Spec §1 scope, §5 user account machine, §16.10 sessions; the Designer Brief, Project Brief
  v2, domain, architecture, REVIEW-FINDINGS, V2-IMPORT and the owner screens plan.

## Third pass, 17 December 2026: Q2 and Q8 decided

Michael said "Yes to both" on 17 December, confirming the Build Spec v1 answer to Q2 and Q8
(BLUEPRINT D8). A category is a reference to the Treasurer-maintained `OfferingCategoryType` list,
never free text. A rate change is a new dated `BucketRate` row, never an edit, and each offering
category keeps the rate it was finalized at. This unblocks F-02 (slice T-0) and BUILD-PLAN 3.1 and 3.7.

| File | Change |
|---|---|
| `CONVENTIONS.md` | Q2 and Q8 marked decided; section 6 entry added; section 5 note updated |
| `BLUEPRINT.md` | Money path note, T-0 row and D8 now say decided |
| `BUILD-PLAN.md` | Phase 3 note: 3.1 and 3.7 no longer wait on Q2 and Q8 |
| `CHANGELOG-2026-12-17.md` | "Left alone" line and this section |
