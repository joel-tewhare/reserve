# Allocation model assumptions

`npm run verify:allocation` checks two TLA+ specifications of one event. Capacity is 2. The requests are `r1` and `r2` with quantity 1, and `r3` with quantity 2. This note is the correspondence between those specifications and Reserve. It is not a proof of `server/domain/allocation.ts` or of PostgreSQL.

## What the command establishes

TLC stops at the first violated invariant, so the checks are separate.

1. **Uncoordinated capacity discovery.** `UncoordinatedCapacity.cfg` checks only `InvCapacity`. TLC is expected to print a trace in which that invariant fails. The trace is evidence that the checker can find the uncoordinated race. It is not evidence that any other invariant holds on the states TLC did not finish exploring.
2. **Uncoordinated exhaustive check.** `UncoordinatedOthers.cfg` omits `InvCapacity` and checks the remaining safety invariants on every reachable state, including states whose committed total exceeds 2. Success is TLC finishing with no error.
3. **Protected exhaustive check.** `ProtectedSafety.cfg` checks every safety invariant, including `InvCapacity`, on every reachable state. Success is TLC finishing with no error.
4. **Witness searches.** Three further protected runs ask TLC to find a state. Each run still checks the safety invariants. Success is TLC reporting that the named `NotWitness…` predicate is violated, which means the state was reached. A trace written by hand does not count.

The other safety invariants are:

- `InvNonnegative` — committed total is at least 0
- `InvPositiveQuantities` — each request quantity is a positive integer
- `InvAtMostOnce` — each request is settled at most once, and a settled request is committed or refused
- `InvFullQuantity` — a request contributes either 0 or its full quantity, and a committed request contributes that full quantity
- `InvRefusalContributesZero` — a refused request contributes 0
- `InvReconcile` — the committed total equals the sum of the per-request contributions

Request quantities are the constants above. A transition adds nothing, or adds one still-pending or already-observed request’s full quantity. No transition adds a prefix of a quantity or subtracts.

The reachable states the protected model must have are:

- `r3` committed
- `r1` and `r2` both committed
- `r3` refused while `r1` and `r2` are committed

## What each specification represents

**Uncoordinated.** A pending request may record `capacity - committedTotal` and later commit or refuse using that recorded snapshot. Two requests can observe the same availability and both commit. This is the lost update that the event-row lock is there to prevent. It is not a model of the current program, and a counterexample from it is not a defect report against Reserve.

**Protected.** Observing availability and committing or refusing are one transition. The transition commits the full quantity when `committedTotal + quantity <= capacity`, and otherwise refuses without changing the total. Waiting for a lock is not a separate state. Mutual exclusion is the atomicity of that transition.

The committed total is a variable. It is not defined as the sum of contributions. `InvReconcile` checks that the two agree.

## Assumptions connecting the protected specification to the implementation

These are assumptions about the current program. The model does not prove them.

1. Every availability decision and every reservation insert for an event run in one transaction that holds `SELECT … FOR UPDATE` on that event row from the capacity read through the insert or the decision not to insert. See `allocateWithClient` in `server/domain/allocation.ts` and `withTransaction` in `server/db/pool.ts`. Production HTTP reservation paths first take a demonstration-admission lock on that same client, then call `allocateWithClient`. Admission locking is outside this model.
2. Every application insert into `reservations` goes through that function. The schema does not forbid another writer. `server/db/migrate.ts` checks `capacity >= 0` and `quantity > 0`. It does not check that the sum of reservation quantities stays within capacity.
3. The row lock is held until commit or rollback, and the next locker observes committed reservation rows. The code never sets the isolation level. PostgreSQL’s default for this session is READ COMMITTED.
4. A throw inside the transaction callback rolls back. A refusal inserts no row and then commits that read-only transaction. An invalid quantity returns before the lock.
5. Capacity stays constant during a modelled run. The demo capacity in `server/db/seed.ts` is 100. Ordinary reset and initialisation do not change capacity while demonstration admission is `admitted` or `blocked`. The model’s capacity is 2. The result is for this configuration, not for every capacity, including 100.

Booking policy does not enter the allocator. Standard shuffle and VIP-first sequencing only choose which HTTP reservation request is issued next. Those policies are already covered, for the safety properties, by nondeterministic choice of the next request. VIP precedence, shuffle fairness, liveness, HTTP entry, nginx routing, demonstration admission and lost HTTP responses are not in the model.

Reassess this correspondence before treating a previous TLC success as evidence about the program if transaction boundaries, locking, reservation writers, rollback behaviour, or capacity assumptions change.

## How to read a result

`npm run verify:allocation` exits 0 only when all four kinds of check match. The uncoordinated capacity run must violate `InvCapacity` and print the trace. The uncoordinated exhaustive run and the protected safety run must finish with no error. Each witness run must be TLC finding that state.

TLC runs with one worker. Deadlock checking is off, because a state in which every request has been committed or refused has no next transition, and that terminal state is expected. TLC still explores the reachable graph. It is not given a depth bound, and `-continue` is not used.

A parse error, a bad configuration, a violation of a different invariant, a protected-model violation, a witness TLC does not find, or a Docker failure is a failed command. Docker’s own statuses 125, 126, and 127 are infrastructure failures. Exit 0 is not used for them.

An uncoordinated run in which the capacity bound holds is a failed command.

## Three statements that stay distinct

1. **Model.** For this finite configuration, under the assumptions above, TLC finds the uncoordinated capacity violation, shows the other uncoordinated safety invariants on every reachable state, shows the protected safety invariants on every reachable state, and finds the three protected states.
2. **Implementation tests.** `npm test` against PostgreSQL covers the implementation behaviours those tests actually run. It does not start this container.
3. **Correspondence review.** A person checks the assumptions above after a relevant code or schema change. Until that review, an older TLC success is not evidence about the changed program.

A protected-model success does not prove `allocation.ts` or PostgreSQL.

## Platforms

Supported container platforms are `linux/arm64` and `linux/amd64`, from the pinned Temurin index in `PROVENANCE.md`. Other architectures, including other platforms present in that index, are unsupported. The check does not use a JDK installed on the host.
