Work: selective-formal-verification
Status: complete
Related: docs/architecture/system-model.md, docs/direction/reserve.md, docs/briefs/reserve.md, docs/plans/reserve-mvp.md, docs/closeouts/reserve-mvp.md, docs/closeouts/vip-booking.md
Supersedes: none

## Question

How can a small formal model complement Reserve’s existing PostgreSQL allocation tests, which tool fits that model, and what must a human accept before any of it is introduced?

## Evidence

Prior docs were treated as hypotheses and checked against the current tree. `docs/direction/reserve.md` lists selective formal verification as a candidate opportunity and states that it does not authorise implementation. The living system model states allocation invariants and does not mention a formal model. No `verification/`, `formal/`, or `specs/` directory exists. No model checker is installed. `java` is not available on this machine. Node.js v22.13.1 is available. Local PostgreSQL remains the Docker Compose `db` service.

There is no model/code drift to resolve. The gap is an unimplemented candidate, not a contradicted invariant.

### 1. Current allocation mechanism

Authoritative allocation is `allocateReservation` → `withTransaction` → `allocateWithClient` in `server/domain/allocation.ts`. Callers are the reservation route (`server/routes/reservations.ts`), experiment orchestration (`server/domain/experiments.ts`), and the allocation tests. No other application path inserts into `reservations`.

The transaction boundary is `server/db/pool.ts`: `BEGIN`, then the callback, then `COMMIT`, or `ROLLBACK` if the callback throws. Isolation is never set. PostgreSQL’s default for this session is therefore READ COMMITTED. That default is an environmental fact, not a line of Reserve code.

Inside the transaction the allocator:

1. `SELECT capacity FROM events WHERE id = $1 FOR UPDATE`
2. `SELECT COALESCE(SUM(quantity), 0) … FROM reservations WHERE event_id = $1`
3. If `quantity > capacity - allocated`, returns `rejected` / `insufficient_inventory` and inserts nothing
4. Otherwise inserts one reservation row for the full quantity and returns `allocated`

Invalid quantities (`validateQuantity`: integer and `> 0`) return `rejected` / `invalid_quantity` before any lock or insert. On that path the reported `available` is the constant `0`, which is not a read of inventory.

`withTransaction` commits a normal return, including an availability rejection. The rejection transaction has performed no insert. A throw, including `Event not found`, rolls back.

Coordination is the event-row lock. Every application allocator takes `FOR UPDATE` on the same `events` row before reading the reservation sum or inserting. Later allocators for that event wait, then read committed rows. The reservation sum itself is not a locked aggregate, and there is no second lock.

Schema protection in `server/db/migrate.ts` is narrower than the inventory invariant:

- `events.capacity >= 0`
- `reservations.quantity > 0`
- requester kind constrained to `interactive` | `generated`
- foreign keys from reservations to events and optional experiment runs

There is no constraint, exclusion, or trigger that `SUM(reservations.quantity) <= events.capacity`. Oversell protection is the application check, made atomic with the insert by the row lock and the transaction. A writer that inserts a reservation without taking that lock is outside the mechanism. Nothing in the current application does so. The database would accept it.

Outcomes:

| Result | Representation | Inventory effect |
|---|---|---|
| Success | `status: 'allocated'` plus one reservation row for the full quantity | committed insert |
| Availability refusal | `status: 'rejected'`, `reason: 'insufficient_inventory'`, `available` at decision time | no insert; transaction commits |
| Invalid quantity | `status: 'rejected'`, `reason: 'invalid_quantity'` | no lock, no insert |
| Missing event or thrown failure | exception; experiment orchestration maps it to `status: 'error'` | rollback of that transaction |

Booking policy does not enter the allocator. `requester_kind` is stored and does not affect eligibility or lock order. `server/domain/experiments.ts` chooses admission order only:

- **Standard:** Fisher–Yates shuffle of the interactive job and one-ticket generated jobs, then `mapPool` at the configured concurrency. Each job calls `allocateReservation`.
- **VIP:** the interactive `allocateReservation` runs to completion, including its commit or refusal; generated jobs are then admitted through the same pool.

`mapPool` bounds how many calls are in flight. It does not take a lock of its own. Under either policy the event-row lock still serialises the critical sections that do run concurrently.

Startup `seedDemoEvent` (`server/index.ts`) upserts the demo event capacity and does not delete reservations. `resetDemoEvent` deletes reservations for the demo event before that upsert. Capacity during an ordinary experiment is the constant `100` from `server/db/seed.ts`. Available inventory is derived (`capacity - SUM(quantity)`), not stored.

Guarantee split:

| Guarantee | Where it lives |
|---|---|
| Check `quantity <= available` before insert | application |
| One row for the full quantity, or no row | application |
| Invalid quantity never starts a write | application |
| Refusal performs no insert | application |
| Check and insert commit or disappear together | PostgreSQL transaction |
| Concurrent allocators cannot interleave that check and insert | PostgreSQL row lock, provided every writer takes it |
| `SUM(quantity) <= capacity` as a declarative rule | neither |
| Standard shuffle and VIP-first ordering | application orchestration, outside the allocator |
| Client-visible success or failure | HTTP response after commit; a lost response is not an allocation result (`docs/architecture/system-model.md`) |

### 2. Existing verification coverage

`server/domain/allocation.test.ts` runs against the Compose PostgreSQL database. The suite currently establishes, on the executions it happens to run:

- A successful multi-ticket call inserts one reservation for the full quantity and reduces available tickets by that quantity.
- Quantities `0`, `-2`, and `1.5` leave allocated tickets and reservation count at `0`.
- Filling capacity, then requesting one more ticket, yields `insufficient_inventory` and does not change the allocated total.
- Forty in-flight `allocateReservation` calls for 5 tickets each satisfy `allocated <= 100`, reservation-count × 5 equals allocated tickets, and reconciliation balances.
- A standard experiment and an oversubscribed standard experiment report `noOversell` and `balances`.
- A VIP experiment with enough inventory allocates the interactive quantity of 10 before competitors consume the rest, persists `booking_policy = 'vip'`, and still balances.
- A VIP request for 10 tickets when only 5 remain is an availability rejection; the five generated one-ticket competitors still allocate.

`npm test` and `npm run typecheck` are the recorded proof commands (README, MVP closeout, VIP closeout). They are implementation tests, not a model check.

Outside that coverage:

- Interleavings are sampled. A passing concurrent test does not record which schedules ran. The suite does not assert that `FOR UPDATE` was taken, and it does not set or assert isolation level.
- The standard-policy test requires a personal outcome and intact inventory. It does not measure shuffle fairness or “no preferential treatment” as a statistical property.
- All-or-nothing is checked for a successful quantity and for a full refusal. There is no seat-level partial allocation in this design; the test does not explore a crash between insert and commit.
- Uncertain outcomes (commit succeeded, caller never saw the response) are a documented invariant and are not exercised.
- Reconciliation checks the database against reported outcomes after the run. It does not define the allocation rule.
- No test shows the failing schedule that appears if the row lock is absent. That schedule may be rare or common depending on timing; the suite is not an exhaustive search.

### 3. Candidate properties

Safety properties are claims that a finite execution prefix is already bad. They are the right first target.

| Candidate | Kind | Fit for a first model |
|---|---|---|
| Allocated quantity never exceeds capacity | safety | Primary. This is the property concurrent interleaving can break. |
| Available inventory never goes negative | safety | Same fact when available is `capacity - allocated` and allocated is a sum of positive committed quantities. One invariant covers both. |
| A request commits its full quantity or none | safety | Worth stating. In this design it is a property of a single transition. It can hold in an uncoordinated model that still oversells. |
| A refusal adds zero | safety | Same. Distinct from the inventory bound. |
| Concurrent attempts preserve the bound | safety | Not a separate invariant. It is the bound, checked over interleaved transitions. |
| Standard and VIP orchestration preserve the bound | safety, if the model only reorders calls to the same allocator | Follows from the protected allocator if every policy only chooses which request runs next. VIP-first precedence is a separate ordering claim. |
| Standard shuffle is fair | probability / fairness | Out. `Math.random` is not a safety property, and the implementation does not promise a measured distribution. |
| Every request eventually finishes | liveness / progress | Out. Needs a fairness assumption about lock holders. The current single-lock critical section is the reason to expect progress; it is not the interesting check. |
| Lost HTTP responses match the database | safety of the client contract | Out. Different boundary (outcome authority). Already stated in the system model and left unverified as a recovery protocol. |

### 4. Modelling boundary and assumptions

The useful boundary is the allocation step for one event: a small set of pending requests against one capacity, interleaved by a scheduler that picks which request takes the next transition.

Two models of that step are worth checking with the same invariant.

**Uncoordinated model (contrast, not a model of Reserve).** A request may observe `capacity - allocated` and remember that snapshot, then later commit the full quantity if the snapshot allowed it, even when `allocated` has since changed. Requests interleave between observe and commit. This is the lost-update shape of two transactions that both read the sum and both insert, which is what the event-row lock is there to prevent.

**Protected model (abstraction of Reserve).** A request’s check and insert are one transition. It reads the current `allocated`, adds its full quantity only when `allocated + quantity <= capacity`, and otherwise records a refusal and leaves `allocated` unchanged. Waiting for the lock is not a separate state. Mutual exclusion is represented by the atomicity of that transition.

The invariant for both: committed quantity is at most capacity; each request’s committed quantity is either `0` or its requested quantity.

Deliberate abstractions:

- One event, constant capacity, quantities in a tiny finite set. Demo capacity `100`, experiment limits, UUIDs, names, and `experiment_runs` are irrelevant to the invariant.
- No HTTP, no `mapPool` width, no Fisher–Yates distribution. Nondeterministic choice of the next request already includes every admission order, which is the safety-relevant content of both booking policies.
- No crash, rollback, or “commit succeeded but the caller timed out”.
- No second writer and no capacity upsert racing an allocator.
- PostgreSQL is not executed. The protected transition assumes the lock and the transaction, as follows.

Assumptions the protected model would rely on, and that a later change can invalidate:

1. Every availability decision and every reservation insert for an event run in one transaction that holds `FOR UPDATE` on that event row from the capacity read through the insert or the decision not to insert.
2. No other session inserts into `reservations` for that event without the same lock. The schema does not enforce this.
3. The lock is held until commit or rollback, and the next locker observes committed reservation rows (READ COMMITTED plus that lock).
4. A throw inside the callback rolls back; a refusal inserts nothing.
5. Capacity does not change during the modelled run.
6. “Holds” means every reachable state of the configured finite instance. A check at capacity 2 with three requests is not a machine proof for every capacity, including 100. The transition is uniform in those parameters; that generalisation is an argument to write beside the result, not a result the checker produced.

An implementation change that removes `FOR UPDATE`, splits the read and the insert across transactions, adds a reservation write that skips `allocateWithClient`, or stops rolling back on throw, falsifies assumption 1, 2, or 4. The model can still check. It no longer corresponds to the program.

VIP precedence (“interactive attempt completes before any generated attempt starts”) is an orchestration trace property. The integration test already sets a situation where that sequencing is visible (interactive quantity 10, then competitors, inventory ends at capacity). It does not belong in the first allocation model.

### 5. Tool comparison

The state space of the boundary above is small and finite if capacity, request count, and quantities are fixed constants. The property is an invariant over interleaved transitions. Counterexamples need to be readable sequences of observations and commits.

This machine cannot run a Java model checker today. `java` reports that no runtime is installed. That cost is shared by the serious checkers below.

| Criterion | TLA+ with TLC | Quint 0.35.0 (`@informalsystems/quint`, Apache-2.0) | Considered and set aside |
|---|---|---|---|
| Concurrent transitions | Native. Actions, `Next`, invariant. | Same logic (TLA). Spec is typechecked and simulated by Quint itself. | Alloy is relational; temporal logic exists and is a weaker fit for this step trace. SPIN/Promela models processes well and can be installed without Java; the claim here is a shared-state invariant, which is TLC’s usual object. |
| Checking the invariant | Exhaustive explicit-state search for a finite instance, any trace length, when the search finishes. | `quint run` samples executions and can miss a violation. `quint verify` is a separate checker. Default backend is Apalache: bounded model checking, default `--max-steps` 10. An ok result at a short bound can miss a longer counterexample. `--backend tlc` is exhaustive, and current Quint docs/implementation notes describe that path as transpiling via Apalache, then running TLC. | Coq, Lean, Isabelle, Dafny: manual proof effort disproportionate to a small invariant. A hand-written TypeScript enumerator would be a new checker. |
| Counterexamples | TLC error trace: state per step. Verbose and standard. | Simulator and Apalache traces; Apalache can emit Informal Trace Format. Interpretable for a model this small. | |
| Local reproducibility | One pinned `tla2tools.jar` (MIT, TLA+ tools) plus a JDK. Official CLI is `java -jar tla2tools.jar` / `java tlc2.TLC`. Java 11+ per current TLA+ tools docs; a current Temurin or Zulu 21 build is a conservative choice. | `quint run` needs Node, which is already present. `quint verify` needs a JDK (Quint docs: JDK ≥ 21) and, by default, obtains Apalache at verify time (Apache-2.0, JVM, Z3). | |
| Environment fit | New local JDK. No cloud, account, or credential. Docker remains the database dependency and is not required to check the model. | Same JDK requirement for a real verify. Extra moving parts: Quint, downloaded Apalache, and TLC if that backend is selected. | |
| Learning | Steeper syntax. This model is a few actions, which is the usual teaching size for TLC. Transferable to the standard literature on this problem. | Faster to read. The project’s own bank tutorial is this lost-update pattern. Syntax similarity to TypeScript is real and is not a sufficient reason to choose it. | |
| Integration with current tests | A npm script can shell out to `java -jar` beside `npm test`. The tests stay the implementation evidence. | Same, with a harder-to-pin verify chain. Quint Connect (generating tests from the spec) is a later bridge, not a first step. | |
| Maintenance | Stable language and checker. The spec is the artefact. | Younger toolchain (Quint 0.35.0). Default verify semantics differ from TLC exhaustiveness and must be written into the command or the claim will overstate itself. | |
| Trust and licence | MIT jar, explicit version, no verify-time fetch required. JDK build should be named (Temurin or Zulu), not an unpinned vendor JRE. | Apache-2.0 CLI. Default verify downloads Apalache. That is a supply-chain and reproducibility event on a command that should be local and repeatable. Acceptable only if the fetched version is pinned and documented, or Apalache is installed explicitly. | |

Quint remains a coherent alternative when typed specs, `quint test`, and fast simulation are valued enough to accept the extra chain. The checker that can actually exhaust this finite model is still TLC, or Apalache within a stated step bound. Quint does not remove that fact.

### 6. Recommended initial scope

Adopt a local, finite-instance TLA+ model of one-event allocation, checked by a pinned TLC, in two specifications that share one invariant:

1. Uncoordinated observe-then-commit, expected to produce a counterexample in which two requests observe the same availability and both commit.
2. Protected atomic check-and-commit, expected to produce no invariant violation for the configured constants.

Starting constants, small enough that a trace is readable: capacity `2`; three requests with quantities `1`, `1`, and `2`. Demo capacity 100 stays an implementation parameter.

Place them under something like `verification/allocation/`, with the assumptions and the claim boundary in a short note beside the specs. A single local command should run both checks and fail with a clear message when `java` is missing. Do not add a CI job in the first slice. Do not change the allocator, the schema, the booking UI, or the existing tests except to leave them green.

Use the uncoordinated result as a control: a checker that cannot find that race is not evidence for the protected spec.

### 7. Feasibility, limitations, risks, dependencies

Feasible. The protocol abstraction is smaller than the TypeScript that implements it, and TLC is built for this shape. Nothing in the current allocator looks like an oversell once assumptions 1–4 hold. The likely outcome of the protected check is confirmation of that abstraction, plus a written list of assumptions. That is still engineering value: the race the lock prevents becomes an artefact, and a later edit that breaks the correspondence has a stated place to show up. It is weak value if the note then calls the TypeScript “formally verified”.

Limitations:

- Finite constants only, unless a later inductive argument is itself checked.
- The protected model assumes mutual exclusion. It does not prove that PostgreSQL implements `FOR UPDATE`.
- Correspondence to `allocation.ts` is a reviewed argument, not a mechanical refinement proof.
- The uncoordinated spec is a contrast. It must not be presented as a defect in the current program.
- Installing a JDK is a new local prerequisite. This machine does not have one.

Risks:

- Vacuous success: an invariant that cannot fail, or a protected action that encodes the invariant so directly that the checker never had a chance. The uncoordinated twin is the mitigation.
- Over-claiming in README or portfolio language.
- Toolchain weight: Apalache-by-default, unpinned downloads, or a global `npm i -g` as the only install path.
- Modelling VIP fairness or liveness next, and drowning the safety result.

Dependency judgement: a pinned MIT `tla2tools.jar` plus an explicitly named OpenJDK is a trust-shifting dev toolchain and a human decision. It is not a live service, credential, or paid API. It does not belong on the application runtime path. Ordinary `npm test` must keep working without Java so the allocation tests and the model check stay independent.

### 8. Relationship to implementation-level testing

The two kinds of evidence answer different questions.

| Question | Evidence |
|---|---|
| For these constants, does every interleaving of the abstract protected step keep `allocated <= capacity`? | TLC on the protected spec |
| Can the checker find the uncoordinated race at all? | TLC counterexample on the contrast spec |
| Does this TypeScript, on this PostgreSQL, on the schedules these tests reached, avoid oversell and reconcile? | `npm test` |
| Does the source still match assumptions 1–4? | Review when `allocation.ts`, `pool.ts`, or the schema changes. A failing protected model means the model or the assumption list is wrong until that review says otherwise. It is not, by itself, a reason to redesign the allocator. |

A preserved uncoordinated trace can inspire a regression note. It should not require an unlocked production allocator. The existing forty-way concurrent test remains the implementation probe. It samples; the model enumerates an abstraction.

Behaviour that stays unverified either way: PostgreSQL’s lock implementation, writers that skip the allocator, HTTP outcome authority, shuffle fairness, VIP precedence as a formal trace, crash durability, and capacities other than the configured constants.

### 9. Proposed evidence of success

A later implementation would be done when all of the following are true:

- The uncoordinated spec yields a TLC trace: two observations of the same availability, then two commits, allocated above capacity.
- The protected spec yields a completed TLC run with no invariant violation, naming the constants, the TLC version, and the JDK major version.
- The note beside the specs states the assumptions, the finite-instance bound, and the split between model, PostgreSQL tests, and unchecked behaviour.
- `npm test` and `npm run typecheck` still pass. The booking flow is unchanged.
- The local command does not fetch an unpinned checker on each run.

## Classification

Likely depth: **Contractual**

This introduces an assurance capability and a new dev toolchain. It does not change runtime allocation. It is not Assured work: no production deploy, secrets, or continuous advisory loop. The direction document does not authorise it, and the living model does not yet describe a formal-verification boundary.

## Options

1. **TLA+ and pinned TLC, two finite specs, local command only (recommended).** Smallest checker chain that can both find the uncoordinated race and exhaust the protected instance. JDK 21 (Temurin or Zulu) becomes an explicit local prerequisite. Java stays off the application runtime path.
2. **Quint as the authoring language, same two models and the same claim boundary.** Reasonable if typed specs and `quint run` are wanted as part of the learning loop. The accepted verify command must name the backend and, for Apalache, the step bound. Apalache must be a pinned install, not an implicit download. This still requires a JDK for verification. Syntax familiarity is a benefit and is not the selection criterion.
3. **Defer.** Leave allocation assurance on `npm test` until a JDK-based checker is worth adding. Valid if the toolchain cost is refused. It does not meet the request to demonstrate formal verification.

SPIN is the plausible no-Java alternative and is a worse fit for a shared-state invariant than TLC. Proof assistants and a homegrown checker are disproportionate. A database constraint on the reservation sum would be a different enforcement mechanism, not a formal model.

## Non-decisions

This investigation does not lock:

- Final module names, constant values, or the npm script name
- Whether the TLC jar is vendored or fetched once at a pinned URL during setup
- CI
- Any change to `docs/architecture/system-model.md` (that belongs to a later architectural update)
- VIP, fairness, or liveness models
- Quint Connect or other model-based testing against the live database
- A schema constraint on total allocated quantity
- An educational module
- Implementation itself

## Conclusion

**Decide**

Evidence supports one recommended path and does not authorise it. Human acceptance is required before `architect` or `plan` because this would add a governing assurance boundary and a trust-shifting local toolchain, and because Quint remains a real alternative.

Decisions, with recommended defaults:

1. **Introduce the capability** as a complementary model of allocation safety. Default: yes, at the boundary in section 6.
2. **Tool.** Default: option 1, TLA+ with pinned TLC. Option 2 only with an explicit backend, bound, and pinned Apalache.
3. **Claim language.** The checked statement is about the finite model under the assumptions in section 4. Implementation evidence remains `npm test` against PostgreSQL. Portfolio wording has to keep those apart.
4. **First-slice edges.** Local command only. No CI, no UI, no allocator change, no schema change, no educational module.

Next: `architect` after that decision, to record the assurance boundary on the living system model. Then a plan for the two specs, the assumption note, and the local command. Do not implement from this document.
