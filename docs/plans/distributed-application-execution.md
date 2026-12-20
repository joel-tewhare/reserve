Work: distributed-application-execution
Status: accepted
Related: docs/briefs/distributed-application-execution.md, docs/architecture/system-model.md, docs/investigations/distributed-application-execution.md
Supersedes: none

The UI four-pass split does not apply as the primary decomposition. This work is a distributed execution, coordination and infrastructure capability. The booking journey stays in place; evidence presentation is a bounded addition after the server contracts exist.

## Objective

Implement the accepted distributed application execution architecture: two API instances, independent HTTP reservation requests, nginx passive distribution on the Compose path, single-instance HTTP execution on the host path, atomic PostgreSQL admission, per-admission orchestration authority, and honest process-lifetime evidence.

Do not describe this plan as already implemented. Do not change the accepted allocator protocol.

## Governing capabilities

From `docs/architecture/system-model.md`:

- Distributed application execution
- Event inventory, reservation allocation, concurrent demand experience, outcome inspection
- Reproducible application infrastructure
- Selective formal verification, with the existing claim boundary

## Current repository behaviour

Inspected for this plan:

- One Compose `api` service. nginx proxies `/api/` to `http://api:3000`.
- Booking confirm posts `POST /api/v1/experiments/runs`. Generated and personal allocations are in-process `allocateReservation` calls.
- `allocateReservation` opens its own transaction. `allocateWithClient` takes `SELECT … FOR UPDATE` on the event row, reads `SUM(reservations.quantity)`, then inserts or refuses.
- `POST /api/v1/reservations` allocates as `interactive` with no experiment association and no admission check.
- `resetDemoEvent()` deletes demo reservations and experiment runs, then upserts the event. It is not transactional and does not consult admission.
- Experiment start resets by default, then creates a run, then allocates in process.
- Readiness checks database reachability, demo event, `experiment_runs` and `reservations`.
- Initialisation migrates and upserts the demo event. It does not reset.
- Tests call `resetDemoEvent()` and `allocateReservation()` directly against `reserve_test`.
- Host path: Vite proxies `/api` to `http://localhost:3000`. `DATABASE_URL` and `PORT` are required.
- Formal verification remains a one-shot TLC container independent of the application databases.

## Scope

In:

- Two identical Compose API instances, `api-1` and `api-2`, sharing the existing PostgreSQL service
- nginx upstream distribution of `/api` with passive failure detection and no `non_idempotent` POST replay
- Independent HTTP reservation requests for personal and generated experiment demand
- Compose-path orchestrator requests traversing nginx
- Host-path orchestrator requests to the single host API
- Durable admission schema and atomic coordination
- Bounded experiment-reservation endpoint and per-admission capability
- Ordinary reset distinct from exceptional restoration
- Process-lifetime identity and concise engineering evidence
- Readiness, initialisation, README and operational procedure updates
- Tests and correspondence reassessment named below

Out:

- AWS, emulation, queues, workers, retries, idempotency, durable recovery
- Leases, automatic crash detection, production authentication
- Holds, payments, lifecycle expansion, multi-tenant events
- AI travel insights, organiser information, educational work
- New formal verification model
- Unrelated dependency upgrades
- Changing standard or VIP meaning

## Preserve

- PostgreSQL inventory authority
- Existing allocator protocol: one transaction, event-row `FOR UPDATE`, all-or-nothing insert or refusal, rollback on throw
- Allocator remains the sole application reservation writer
- Policy-agnostic allocation
- Standard non-preference and VIP-first sequencing, including the VIP uncertainty barrier
- Uncertain outcomes are not authoritative failures
- No automatic reservation POST replay
- Ordinary startup, restart and initialisation do not reset demonstration data or silently clear admission
- Test database isolation
- Existing image provenance, Node 24, PostgreSQL 16, nginx stable
- Formal verification independence and claim boundary

## External seams not crossed

No live AWS, credentials, paid services, or external providers.

Local demonstration capability material is server-generated and is not a production secret system. It must not appear in browser responses, engineering evidence or ordinary logs.

## Transaction and coordination approach

This coordination can be achieved without changing the accepted allocator contract. HTTP mutation paths own one transaction that validates admission and then calls `allocateWithClient` on that same client. `allocateWithClient` continues to take the event-row lock and perform the availability decision and insert or refusal.

`allocateReservation` may remain for allocator tests. Production experiment demand and production HTTP reservation writes must not bypass admission by calling `allocateReservation` as a separate transaction.

### Admission record

Add one durable admission row for the demonstration event:

- `state`: `idle` | `admitted` | `blocked`
- `experiment_run_id`: nullable until run creation succeeds
- `capability_hash`: nullable; store a hash of the capability, not the bearer value
- timestamps as needed for operational honesty, not as a lease

Initialisation inserts the idle row only if it is absent. Repeated initialisation must not overwrite `admitted` or `blocked` state, run association or capability hash.

### Lock order

Always:

1. Demonstration admission row
2. Event row, when allocation occurs
3. Reservation insert or refusal, inside the existing allocator protocol

Never lock the event row first and then the admission row.

Admission coordination uses short transactions. It does not hold the event-row lock, or the admission lock, across the whole experiment.

### Lock modes

- Admission acquisition, reset-at-start, ordinary reset, admission release, block transition and exceptional restoration take `FOR UPDATE` on the admission row.
- Direct reservation allocation and experiment reservation allocation take `FOR SHARE` on the admission row, re-read state, then call `allocateWithClient`.

`FOR SHARE` lets concurrent admitted allocations proceed together at the admission row. They still serialise on the event-row lock, as today. `FOR UPDATE` transitions wait for in-flight `FOR SHARE` allocation transactions to finish. That keeps admission held through outstanding allocation transactions without blocking the admitted experiment’s own allocations from progressing.

### Operation semantics

**Experiment admission acquisition**

One transaction: `FOR UPDATE` admission, require `idle`, generate capability, store hash, set `admitted`, leave `experiment_run_id` null, commit. Concurrent starters cannot both succeed.

**Reset-at-start and run creation**

After acquisition has committed, one further transaction: `FOR UPDATE` admission, require this admission still `admitted` with the matching capability hash, reset demonstration reservations and experiment runs, insert the new run, store `experiment_run_id`, commit.

If this transaction fails, roll it back. Admission remains `admitted`. Do not return to `idle`. Do not issue reservation requests. Report the failure honestly. Exceptional restoration is then required.

Current `resetDemoEvent()` is not transactional. The coordinated reset path must perform the deletes and event upsert in the owning transaction.

**Ordinary reset**

One transaction: `FOR UPDATE` admission, require `idle`, reset demonstration records, leave admission `idle`, commit. A stale idle observation cannot authorise reset, because the idle check and the mutation share the exclusive admission lock.

UI “Start another experience”, CLI reset and Compose reset use this ordinary path. They refuse `admitted` and `blocked`.

**Direct reservation allocation**

One transaction: `FOR SHARE` admission, require `idle`, then `allocateWithClient` with no experiment association. If admission is not idle, refuse without allocating. The share lock is held through the insert or refusal, so a direct reservation cannot commit after an experiment has acquired admission.

**Experiment reservation allocation**

One transaction: `FOR SHARE` admission, require `admitted`, matching capability hash, and matching current `experiment_run_id`, then `allocateWithClient` with server-determined event, run association and requester kind. Missing, invalid, stale or superseded capability is refused. A request for a no-longer-admitted run is refused.

**Admission release**

Only after request issuance has stopped, every issued request has an authoritative outcome, outstanding allocation work has completed, and authoritative reconciliation has succeeded. One transaction: `FOR UPDATE` admission, clear capability hash and run association, set `idle`.

If any issued request is uncertain, or reconciliation fails, do not release to `idle`. Set `blocked`, invalidate the capability hash, and do not present the experiment as successfully completed and reconciled.

**VIP uncertainty**

If the personal VIP request outcome is uncertain, do not issue generated competitors. Move admission to `blocked` as above. The personal outcome remains uncertain.

**Exceptional restoration**

Distinct operator command. Not ordinary reset, not initialisation, not API startup.

1. Operator stops every allocating API process: Compose `api-1` and `api-2`, or the host API.
2. Stopping processes is not by itself evidence that database transactions have settled. The restoration command connects to PostgreSQL and refuses to proceed while any other session remains connected to the target database.
3. One transaction: `FOR UPDATE` admission, require `admitted` or `blocked`, reset demonstration records, clear capability hash and run association, set `idle`, commit.
4. If restoration fails or is interrupted, the transaction rolls back. Admission remains non-idle. The failure is reported honestly. The operator may retry.
5. Restart the API processes.

Restoration resets demonstration rows. It does not delete the PostgreSQL volume.

## Orchestration authority

- Generate the capability with a cryptographically strong server random value at admission acquisition.
- Store only a hash on the admission row.
- Keep the bearer capability in orchestrator memory for that run.
- Transmit it only on orchestrator-issued experiment-reservation requests, in a dedicated request header.
- Validate by hashing the presented value and comparing it with the stored hash inside the allocation transaction.
- Invalidate by clearing the stored hash on release to `idle`, transition to `blocked`, or exceptional restoration.
- Reject missing, invalid, stale and superseded capabilities.
- Do not return the capability to the browser, include it in engineering evidence, or write it to ordinary logs. The existing error logger must not dump request headers.
- Do not claim protection against duplicate valid requests during the same admission. Idempotency remains deferred.

The handler, not the caller, determines event identity, run association and process-lifetime identity. Requester kind is accepted only after capability validation, and only as `interactive` or `generated`.

## Experiment completion

Admission remains `admitted` through issuance, outcome collection, completion of outstanding work and reconciliation.

The experiment response is a successful completed run only when every issued request has an authoritative outcome and reconciliation succeeds.

Uncertain outcomes, partial completion and failed reconciliation are reported honestly and leave admission `blocked`. They are not presented as a successfully completed and reconciled experiment.

## Implementation sequence

1. **Schema and admission persistence.** Add the admission table. Initialise the idle row only when absent. Extend readiness to require the admission relation. Preserve existing demonstration reservations and experiment runs.
2. **Coordinated mutation paths.** Implement admission locking, ordinary reset, direct reservation coordination, experiment-reservation coordination, release and block transitions. Keep `allocateWithClient` as the allocation protocol.
3. **HTTP experiment execution.** Add the bounded experiment-reservation endpoint. Change experiment orchestration to issue independent HTTP reservation requests. Preserve standard and VIP sequencing, including the VIP uncertainty barrier. Hold admission through reconciliation.
4. **Identity, evidence and booking presentation.** Generate process-lifetime identity at process start. Return it from reservation handlers. Extend optional engineering evidence with honest request, outcome, uncertainty, participation and reconciliation measurements. Keep the booking journey.
5. **Infrastructure and operations.** Compose `api-1` and `api-2`, nginx upstream, host and Compose reservation base URLs, readiness and startup gating, ordinary reset commands, exceptional restoration command, README.
6. **Verification and correspondence.** Add the named tests, reassess allocator correspondence, run existing proof commands.

Do not start later sequence items by bypassing admission or by allocating experiment demand in process.

## Expected affected files and responsibilities

- `server/db/migrate.ts`: admission schema, non-destructive evolution
- `server/db/seed.ts` and reset helpers: transactional demonstration reset used only inside an authorised admission transaction
- `server/db/readiness.ts`: require admission schema
- new admission coordination module: lock order, state transitions, capability hash
- `server/domain/allocation.ts`: preserve `allocateWithClient`; do not add policy or admission into the allocator decision
- `server/domain/experiments.ts`: HTTP issuance, sequencing, completion, evidence assembly
- `server/routes/reservations.ts`: coordinated direct reservation path
- new experiment-reservation route
- `server/routes/experiments.ts` and `server/routes/events.ts`: admission-aware experiment start and ordinary reset
- `server/server.ts`: mount the new route; keep liveness and readiness distinct
- `scripts/init-db.ts`: create admission row only if absent
- `scripts/reset-db.ts`: ordinary reset only
- new restoration script and package/Compose invocation
- `docker-compose.yml`, `nginx.conf`, Dockerfiles as needed for two API services and orchestrator routing configuration
- `.env.example` and host configuration names
- `client/types.ts`, `client/components/BookingExperience.tsx`: evidence only
- tests under `server/` and `shared/` as needed
- `README.md`
- `verification/allocation/ASSUMPTIONS.md`: correspondence reassessment after implementation, not a model change

Exact filenames may vary. Responsibilities may not.

## Schema evolution and persistence

- Additive migration only. Do not drop or rewrite existing reservation or experiment-run rows.
- Existing demonstration data remains across initialisation.
- Admission row creation is insert-if-absent.
- Readiness fails if the admission relation is missing.
- Test database receives the same schema. Tests may reset only `reserve_test`.
- Formal verification remains independent of both databases.

## Configuration and operational procedures

Required configuration names, with no silent fallback:

- Existing `DATABASE_URL`, `TEST_DATABASE_URL`, `PORT`
- `RESERVATION_HTTP_BASE`: Compose `http://web/api/v1`; host `http://127.0.0.1:3000/api/v1`
- `SERVICE_IDENTITY`: `api-1`, `api-2`, or host identity
- Process-lifetime identity generated at process start from service identity plus an unpredictable process token

Compose:

- Replace the single `api` service with `api-1` and `api-2` from the existing API image
- Both depend on successful `db-init`
- `web` depends on both API readiness checks at start
- nginx remains the Compose HTTP entry on `127.0.0.1:8080`
- Do not publish both API instances on host port 3000
- Raise nginx proxy read timeout enough for a full experiment POST to complete

nginx:

- `upstream` of `api-1:3000` and `api-2:3000`
- passive distribution
- do not enable `proxy_next_upstream non_idempotent`
- do not claim active readiness-aware routing

Host:

- retain `npm run db:up`, `db:init`, `dev`, `db:reset`
- orchestrator issues HTTP reservation requests to the single host API
- evidence reports one participating process

Ordinary Compose reset remains an explicit command and must refuse non-idle admission.

Exceptional restoration is a separately named command. Document that the operator must stop allocating API processes first, and that the command still refuses to proceed while other database sessions remain.

## Evidence and presentation

Retain the three-stage booking journey.

Optional engineering evidence may add:

- issued request count
- known authoritative outcomes
- uncertain outcomes
- process-lifetime identities actually returned
- configured service identity as context only
- whether more than one process handled authoritative outcomes in this run
- reconciliation and recorded policy

Do not attribute an uncertain request to a process. Do not claim simultaneous multi-instance execution solely because multiple process-lifetime identities appear. Do not simulate identities or distribution. Do not show the orchestration capability.

## Verification approach and expected evidence

Implementation tests, formal model evidence and correspondence review remain distinct.

Existing commands to retain:

- `npm test`
- `npm run typecheck`
- `npm run verify:allocation`

New or extended implementation evidence must cover:

- concurrent admission attempts, with only one success
- reset racing with admission acquisition
- direct reservation activity racing with experiment admission
- invalid, missing, stale and delayed experiment requests
- admission remaining held through reconciliation
- standard and VIP behaviour over HTTP
- VIP uncertainty not releasing competitors and not releasing admission to idle
- actual independent HTTP execution
- genuine participation by both configured API instances on the Compose path, using returned process identities
- shared inventory under oversubscribed demand
- orchestrator interruption leaving admission held
- admission persistence across restart and initialisation
- exceptional restoration from `admitted` and `blocked`
- restoration failure and interruption remaining honest
- no automatic reservation POST replay
- host-path preservation
- existing demonstration data preservation across initialisation
- test database isolation
- liveness and readiness, including the admission schema

Allocator unit tests may continue to call the allocator directly. Production-path tests must use the coordinated HTTP and admission contracts.

Compose proof must observe both configured instances handling reservation requests. That observation is participation evidence, not a claim of simultaneous execution.

Human use of the booking experience on the Compose path and the host path remains expected after closeout.

## Dependency trust

No new direct dependency is required. Use Node `crypto` and the existing `pg` and HTTP stack. Prefer Node `fetch` for orchestrator reservation requests, with no retry. Do not upgrade unrelated packages. Preserve `package-lock.json`. Continue `npm ci`.

If implementation discovers that a new dependency is required, stop and explain before adding it.

## Formal verification correspondence

Retain `npm run verify:allocation` and the existing claim boundary.

After implementation, reassess correspondence:

- transaction boundaries now include admission locking before the existing event-row lock
- every production reservation insert must still go through `allocateWithClient`
- rollback and refusal semantics must remain
- reset remains an inventory mutation and is refused while admission is not idle, supporting constant capacity during an admitted run
- HTTP entry, nginx, orchestration, admission and VIP remain outside the model

Do not change the TLA+ model. Do not treat TLC success as proof of distributed implementation, admission, nginx routing or restoration. If correspondence cannot be maintained without changing allocator transaction or lock behaviour, stop and return to architecture review.

## Risks and assumptions

- Current `resetDemoEvent()` is non-transactional. Coordinated reset must become transactional or restoration and ordinary reset cannot honestly restore idle admission.
- Current `allocateReservation()` opens its own transaction. Production HTTP paths must not use that wrapper if admission is validated in a different transaction.
- nginx round-robin does not guarantee that a short run will hit both instances. Verification of both configured instances needs enough requests or an otherwise controlled observation, without fabricating identities.
- A long experiment POST through nginx can exceed default proxy timeouts. Timeout configuration is required for honest completion, not for retries.
- Test `beforeEach` reset currently bypasses any future admission rule if it keeps calling an unrestricted reset helper. Test setup may restore the isolated test database, but production ordinary reset must not gain a bypass flag.
- Stopping API processes can leave PostgreSQL sessions briefly alive. Restoration must check remaining sessions.
- Duplicate valid experiment requests during one admission remain possible. That is accepted deferred idempotency, not a silent new guarantee.

## Remaining decisions

None that change accepted architecture. Ordinary implementation choices remain inside this plan: exact header name, hash algorithm from Node `crypto`, restoration command name, and evidence field names, provided the accepted contracts hold.

## Acceptance

The capability is complete when:

- Compose runs two API instances and nginx passively distributes `/api`
- Experiment personal and generated demand execute as independent HTTP reservation requests
- Compose reservation requests traverse nginx; host requests go to the single host API
- Every production reservation write uses the existing allocator protocol and atomic admission validation
- Capability validation rejects missing, invalid, stale and superseded authority
- Ordinary reset and exceptional restoration behave as specified
- VIP uncertainty does not release competitors or present a successful reconciled run
- Evidence is honest and secondary to the booking journey
- Host path, test isolation, persistence and formal verification independence remain
- Named proof has been run and correspondence reassessed

## Proof

- `npm test` against `reserve_test`, including the coordination and race cases above
- `npm run typecheck`
- `npm run verify:allocation`
- Compose start of the two-instance topology, booking run, both-instance participation evidence, ordinary reset refusal while non-idle, and exceptional restoration procedure
- Host-path booking run
- Demonstration data preserved across initialisation and ordinary restart
- Correspondence review recorded against `verification/allocation/ASSUMPTIONS.md`

Do not claim implementation correctness from TLC success. Do not claim AWS deployment.

## Stop / return

Stop and return to `investigate` or `architect` if:

- admission coordination cannot be made atomic without changing the accepted allocator contract
- production reservation writes would bypass `allocateWithClient`
- reset or restoration would need to clear admission without exclusive coordination
- Compose reservation requests would bypass nginx
- the capability would need to be exposed to the browser or evidence
- nginx would need `non_idempotent` POST replay or a new load balancer
- schema evolution would destroy existing demonstration data
- a new dependency, AWS seam, retry, idempotency or recovery workflow appears necessary
- formal correspondence would require a new model or a changed claim boundary

Do not implement from this draft until it is accepted. Eventual implementation must occur on `feat/distributed-application-execution` created from synchronised `main`.
