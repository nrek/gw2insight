# AI Disclosures

GW2 Insight is human-directed software built with AI-assisted development tools. The human
maintainer owns the product decisions, domain interpretation, architecture, security boundaries,
and final release judgment. AI assistance is used to reduce the time spent on routine execution,
not to replace human responsibility for the parts of the application that require Guild Wars 2
knowledge, systems reasoning, or risk judgment.

This document describes responsibility and decision ownership. It is not a line-by-line authorship
ledger: AI tools may generate, transform, or suggest code inside a human-owned area, but the human
maintainer defines the behavior, reviews the result, and remains accountable for accepting it.

## Human responsibility

The human maintainer is responsible for the following parts of the project.

### Product direction and domain interpretation

- Choosing which player problems GW2 Insight should solve and which features belong in a local,
  self-hosted companion.
- Translating Guild Wars 2 mechanics into product rules, including crafting progression,
  inventory ownership, recipe dependencies, account permissions, mastery progress, event timing,
  Mystic Forge inputs, and Wizard's Vault state.
- Deciding what the app may infer from ArenaNet data and when missing, stale, partial, or malformed
  data must remain explicitly unavailable.
- Selecting, checking, and maintaining source-backed catalog entries rather than treating generated
  content as verified game data.

### Complex functional libraries

The human maintainer owns the design, invariants, acceptance criteria, and final review for the
functional core, including:

- `lib/insight/batch.ts`: crafting plans, shared stock allocation, protected inventory, recipe
  traversal, discipline switching, vendor and Trading Post costs, blockers, and ordered actions.
- `lib/ingredient-tree.ts`, `lib/recipes.ts`, and related workshop modules: recipe graphs,
  ingredient expansion, refinements, discoveries, craftable quantities, and cycle-safe planning.
- `lib/recommendations.ts`, `lib/goals.ts`, and `lib/hit-goal.ts`: recommendation eligibility,
  goal state, prioritization, progress, and the connection between Hit List and detailed plans.
- `lib/character-sheet.ts`, `lib/character-stats.ts`, and `lib/character-context.ts`: character,
  equipment, profession, attribute, comparison, and selected-character semantics.
- `lib/sync.ts`, `lib/gw2.ts`, and `lib/snapshots.ts`: ArenaNet requests, permission-aware sync,
  stale-response protection, partial-failure behavior, last-good snapshots, and early UI updates.
- `lib/profiles.ts` and `lib/db.ts`: local profile ownership, API-key handling, schema design,
  migrations, foreign-key behavior, and durable SQLite storage.
- `lib/insight/catalog.ts`, `lib/insight/mastery-catalog.ts`, `lib/insight/forge.ts`, and
  `lib/insight/events.ts`: source-backed game catalogs and the rules that prevent catalog data from
  being mistaken for live account state.
- Hall of Monuments, collections, holdings, event timers, mastery, Vault, and related parsers where
  game-specific meaning and incomplete API responses require deliberate handling.

AI tools may assist with implementation inside these files, but they do not independently define
the rules above. The human maintainer decides the intended behavior, resolves ambiguity, evaluates
tradeoffs, and accepts or rejects the implementation.

### Privacy, security, and architecture

- Establishing the local-first privacy model: no hosted account is required, the SQLite database
  remains on the user's machine, and an ArenaNet API key is used only for official API requests.
- Defining validation, permission, profile-isolation, and failure-handling requirements around API
  keys and account snapshots.
- Deciding to separate the public self-hosted application from the private hosted SaaS application.
  The human chose the trust boundary, distribution model, and requirement that SaaS credentials,
  tenancy code, and private operations stay out of the open-source repository.
- Reviewing the separation for functional parity and ensuring the open-source application remains a
  complete, independently usable project rather than a leftover subset of the hosted product.

### User experience, quality bar, and release approval

- Defining routes, workflows, labels, empty states, error behavior, and what a recommendation must
  explain before it is useful to a player.
- Setting the testable invariants for account data, planning results, partial failures, catalogs,
  and database behavior.
- Investigating failures that require product or domain judgment and deciding whether a result is a
  defect, an API limitation, or an intentional constraint.
- Reviewing builds and tests, deciding when the application is ready, and approving releases.

## AI-assisted execution

AI assistance is used primarily for repeatable, mechanical, or high-volume work performed within
human-defined constraints.

### Routine implementation

- Scaffolding routes, components, request handlers, types, and repetitive data-access code from an
  established pattern.
- Applying mechanical refactors, import updates, naming changes, and formatting across files.
- Producing first-pass adapters and parsers after the expected input, output, and failure rules have
  been specified by the human maintainer.
- Drafting routine UI states and connective plumbing around already-decided product behavior.

### Testing and QA support

- Expanding test matrices, fixtures, and regression cases from human-defined invariants.
- Running automated tests and production builds, collecting failures, and narrowing likely causes.
- Checking repeated edge cases such as missing permissions, malformed payloads, stale responses,
  empty resources, database isolation, and recipe-graph limits.
- Suggesting additional assertions or validation paths for human review.

Passing automation is evidence, not final authority. The human maintainer decides whether the test
models the intended behavior and whether the behavior is correct for the product.

### Repository and application separation

AI assistance handled much of the routine execution involved in separating the hosted web app from
the open-source codebase: moving or adapting repeated structure, updating imports, adding bridge
plumbing, expanding regression coverage, and reducing duplicated deployment overhead. The human
maintainer defined what could be shared, what had to remain private, the security boundaries, and
the acceptance criteria for both deliverables.

### Documentation and maintenance

- Drafting and restructuring documentation from confirmed project behavior.
- Producing checklists, release notes, test summaries, and other repetitive maintenance material.
- Assisting with targeted debugging, code review, and consistency checks under human direction.

## Execution layers

Work follows a human-controlled sequence:

1. **Human intent:** the maintainer defines the player problem, constraints, data boundaries, and
   expected outcome.
2. **Human functional design:** complex rules, invariants, sources, risks, and acceptance criteria
   are established before routine implementation is delegated.
3. **AI-assisted execution:** AI tools may scaffold, implement repetitive code, perform mechanical
   changes, draft tests, or propose a solution inside those boundaries.
4. **Automated verification:** tests, builds, type checks, and focused diagnostics exercise the
   implementation.
5. **Human review:** the maintainer evaluates behavior, security, domain correctness, usability,
   and any failed or ambiguous result.
6. **Human release decision:** only the maintainer accepts the change and decides whether it ships.

When a task moves from routine execution into game interpretation, planning correctness, privacy,
security, or architecture, responsibility returns to the human decision layer. AI output is treated
as a proposal until it has been reviewed and accepted.

## Runtime boundary

AI assistance is part of the development process, not a runtime feature of the open-source app.
GW2 Insight's planning and recommendations are produced by deterministic application code and
source-backed catalogs. The app does not send a user's ArenaNet API key, local SQLite data, or live
account snapshots to an AI service in order to operate.

