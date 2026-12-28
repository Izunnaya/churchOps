# Project docs

What each document in this folder is for, and which one wins when two disagree.
Set 17 December 2026, at Michael's request.

## Which document wins

1. `BLUEPRINT.md`
2. `Build Spec v1.md`
3. `Church-Platform-Designer-Brief-Final.md` (v1.3)
4. Everything else in this folder

When two documents disagree, the higher one wins. Fix the lower one, and log the conflict and
how it was settled in `CONFLICTS-RESOLVED.md`. A decision Michael makes himself beats every
document until the documents are updated to match it.

## Rules: what to build and how

- `BLUEPRINT.md`: the one document to read before building a slice. Data model, endpoints,
  screens, tests and the order of work.
- `Build Spec v1.md`: the product spec. Entities, computations, state machines, notifications,
  and section 16 on keeping churches apart.
- `Church-Platform-Designer-Brief-Final.md` (v1.3): the design brief. Isolation rules, state
  table and the DEC register of decisions.
- `CONVENTIONS.md`: how code is written, and section 6, the log of decisions as they are made.
- `domain.md`: what a church does on a Sunday, and the rules the code is held to.
- `architecture.md`: how the two packages fit together and why.

## Live work lists

- `BUILD-PLAN.md`: the slices, in order, with what each waits on.
- `REVIEW-FINDINGS.md`: every review finding not yet fixed, with its owner and blocker.
- `OWNER-SCREENS-IMPLEMENTATION-PLAN.md`: how to build the platform owner screens from the
  design export.

## Records

- `CONFLICTS-RESOLVED.md`: every conflict found between documents and how it was settled.
- `Project Brief v2.md`: why the product exists, who uses it and how it should feel. Written for
  Foursquare TBC, whose positions are now the locked structure.

## Archived

- `archive/V2-IMPORT.md`: the log of how the v2 design was read in on 2 December 2026. Nothing
  builds from it now; `BLUEPRINT.md` points at the design itself.
