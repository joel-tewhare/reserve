Status: living
Related: docs/briefs/reserve.md, docs/briefs/booking-experience.md, docs/briefs/reproducible-application-infrastructure.md, docs/briefs/distributed-application-execution.md, docs/investigations/vip-booking-priority.md, docs/investigations/selective-formal-verification.md, docs/investigations/reproducible-application-infrastructure.md, docs/investigations/distributed-application-execution.md

Implemented sections below describe the running system, including distributed application execution.

## Intent

Reserve demonstrates reliable concurrent allocation of finite ticket inventory through a staged ticket booking experience that feels approachable first, then optionally reveals engineering evidence.

Visitors may optionally select a VIP booking policy to experience how orchestration priority affects outcomes under competing demand, without changing the transactional allocator or inventory authority.

Success: a visitor can choose the demonstration event, set competing booking conditions (including optional VIP), confirm a genuine reservation experiment under the selected policy, receive an authoritative personal outcome, inspect wider booking results, and optionally open engineering evidence that records the applied policy and reconciles with authoritative database state without overselling.

Application technology direction: TypeScript, React, and Node.js.

Persistence technology direction: PostgreSQL is required. Practical familiarity with concurrent connections, transactions, locking, and database-enforced integrity is a primary educational objective—not an interchangeable persistence detail.

Longer direction: local-first execution with AWS-oriented architecture so genuine application behaviour can later run against infrastructure that corresponds to AWS services. v1 does not require AWS services. Local containerised PostgreSQL may be used where it aids reproducibility and future infrastructure correspondence.

Implemented infrastructure: a reproducible local environment with separate frontend, API and PostgreSQL services, plus a retained host engineering path. See Reproducible application infrastructure below.

Engineering assurance has two complementary parts: automated tests of the implementation against PostgreSQL, and a finite formal model of allocation safety. The model is not a visitor-facing control, and a successful model check is not a proof of the implementation.

## Capabilities

### Event inventory

Present a demonstration event with finite ticket capacity and authoritative availability.

### Reservation allocation

Accept reservation requests for a user-selected ticket quantity. Allocate all-or-nothing. Successful allocation is immediately final. Reject when inventory cannot satisfy the full quantity. Authoritative rejection or rolled-back work consumes no inventory. Allocation is policy-agnostic: booking priority is not implemented inside the allocator.

### Concurrent demand experience

Surround a user’s reservation with constrained, repeatable competing demand as genuine reservation requests against the same inventory.

Booking policy modes:

- **Standard** (default): the interactive request competes alongside generated requests without preferential treatment (shuffle + concurrent admission).
- **VIP** (optional demonstration policy): the interactive request receives first access by completing its allocation attempt before generated competing requests are admitted for processing (orchestrated VIP-first sequencing). Competitors then proceed as genuine concurrent reservation requests against remaining inventory.

VIP is an orchestration sequencing policy, not a reserved inventory pool, alternative allocator, concurrent priority queue, or guaranteed allocation.

### Outcome inspection

Reveal personal outcome and wider booking results in approachable language, with optional expandable engineering evidence. Communicate when VIP priority was applied. Distinguish expected availability rejections from unexpected errors and uncertain outcomes. Reconcile reservation counts, allocated ticket quantities, and remaining inventory against authoritative state. Outcome views and evidence remain associated with the experiment that produced them, including the recorded booking policy; ordinary navigation does not silently reset inventory.

### Selective formal verification

Check a finite TLA+ model of one-event allocation with pinned TLC, as a local engineering check beside the PostgreSQL tests.

One configuration: capacity 2, and three distinct requests with quantities 1, 1, and 2. Further configurations are outside this boundary.

Two specifications:

- **Uncoordinated.** A request may observe current availability and later commit its full quantity from that snapshot after another request has committed.
- **Protected.** Observing availability and committing or refusing are one transition. That transition is the abstraction of the current allocator: the event-row lock and the surrounding transaction. It can commit a request that fits and refuse a request that does not.

The model keeps two distinct pieces of state: a committed total, and an outcome for each request. The total is updated by transitions. It is not defined as the sum of committed requests, so agreement between them is a real property.

Request quantities are the fixed positive integers 1, 1, and 2. A transition adds either nothing or exactly one still-pending request’s full quantity. No transition adds a prefix of a quantity, subtracts from the total, or changes a request’s quantity. All-or-nothing allocation is that commit rule. Positive quantities are that fixed configuration.

Safety properties, in every reachable state of this finite instance:

- The committed total is at most capacity.
- The committed total is at least 0.
- Every request quantity is a positive integer.
- Each request commits or refuses at most once, and does not do both.
- A refused request contributes nothing to the committed total.
- A committed request contributes exactly its full quantity.
- The committed total equals the sum of the quantities of committed requests.

The capacity bound is the property the uncoordinated specification is expected to violate. The other safety properties hold for both specifications.

The protected specification must reach a committed quantity-2 request, a state in which both quantity-1 requests are committed, and a refusal of a request that does not fit. TLC finding those states is the check. A hand-written example trace is not. A check that never allocates or never refuses does not pass.

The protected specification assumes: one transaction holds the event-row lock from the capacity read through the insert or the decision not to insert; every reservation insert for that event takes that lock; a throw inside the transaction rolls back; a refusal inserts no reservation; capacity stays constant during the run. Those assumptions are recorded with the specifications. The model does not prove PostgreSQL’s lock implementation. A result for this configuration is not a result for every capacity.

Reassess the correspondence before treating the model as current when transaction boundaries, locking, reservation writers, rollback behaviour, or capacity assumptions change.

VIP precedence, shuffle fairness, and liveness are outside this model. The allocator, the schema, and the booking experience stay as they are.

### Reproducible application infrastructure

Implemented capability.

Provide a local, self-contained application environment that another developer can start, operate and verify without live cloud services or external credentials.

- Separate frontend, API and PostgreSQL services, orchestrated locally with Docker Compose.
- Production-oriented application images for that reproducible path. Development watch processes are not the reproducible runtime.
- Host-based development remains a first-class engineering path beside the containerised environment.
- Official nginx stable serves the built frontend and reverse-proxies `/api`. Distributed execution extends that proxy to passively distribute `/api` across two API instances.
- Node 24 LTS is the host and application runtime. Official PostgreSQL 16 continues; this capability does not upgrade the database major version.
- Dedicated one-shot database initialisation, separate from PostgreSQL readiness, API runtime execution and explicit demonstration reset.
- Isolated implementation-test database ownership on the same PostgreSQL service.
- The existing `/api/v1/health` endpoint remains a liveness signal. Readiness is a separate responsibility and reflects database availability and successful initialisation.
- Runtime versions are explicit. Dependency installation uses `npm ci`. Images are official, digest-pinned, and support `linux/arm64` and `linux/amd64`.
- Host access to PostgreSQL remains available for the engineering workflow, published only on the host loopback interface.
- Documented configuration mechanisms actually configure the relevant processes. Missing required configuration fails honestly. Silent fallback is not an accepted configuration path.
- The unused Express production static-serving path is not retained. nginx is the production UI runtime. The host development UI remains Vite.

PostgreSQL remains operational truth. Application containers do not become reservation authorities.

Current implemented behaviour: Compose `web`, `api-1`, `api-2`, `db` and one-shot `db-init`; host Vite and API development against loopback PostgreSQL; Node `--env-file` configuration with no silent database fallback; separate liveness and readiness; isolated `reserve_test` implementation database; nginx as the production UI runtime and Compose `/api` distributor. Image provenance is recorded in `docs/architecture/runtime-provenance.md`.

### Distributed application execution

Implemented capability.

Demonstrate genuine distributed reservation execution across application-instance boundaries.

- Two identical API instances run independently against the existing shared PostgreSQL service.
- Personal and generated experiment allocations execute as independent HTTP reservation requests.
- Existing nginx infrastructure passively distributes `/api` requests across the configured API instances. It does not claim readiness-aware routing.
- Scaling API containers without distributing experiment reservation requests is insufficient.
- Experiment orchestration remains in the API instance that accepts the experiment request.
- The existing transactional allocator remains the sole application reservation writer.
- PostgreSQL remains inventory authority. Instances do not keep application-memory or instance-specific inventory.
- Exclusive demonstration admission uses durable PostgreSQL state: `idle`, `admitted`, `blocked`.
- Optional engineering evidence reports actual independent requests and actual participating process identities.
- The host development path remains a first-class single-instance workflow. Host-path experiments issue independent HTTP reservation requests to the single host API and use the same reservation, allocation and admission contracts.

## Boundaries

- **Client:** expresses reservation intent, experiment conditions, and selected booking policy; presents progressive context, outcomes, and evidence projections.
- **Server / source of truth:** validates requests and policy; performs allocation; orchestrates competing reservation work according to the validated policy; returns authoritative outcomes when available; exposes inspection data derived from real execution and persisted run metadata.
- **Never on the client:** inventory truth; reservation success/failure authority; booking-policy claims for a completed run that are not backed by server-validated, persisted experiment metadata; experiment “success” claims that are not backed by real request outcomes and database reconciliation.
- **Persistent authority:** inventory and reservation records live in PostgreSQL. Experiment booking policy is server-validated and persisted with the experiment run. Application memory and UI toggle state are not authoritative for completed runs.
- **External seams not crossed (v1):** live AWS APIs/accounts, real payment processors, commercial third-party ticketing APIs, permanent cloud hosting, VIP membership/auth entitlement systems.
- **AWS-oriented intent (not v1 delivery):** application behaviour and boundaries should remain substitutable toward corresponding AWS-backed infrastructure later; local infrastructure substitutes infrastructure, not application behaviour. Emulation, simulation, and genuine cloud deployment must remain distinguishable in documentation and claims.
- **Out of scope for VIP:** reserved VIP inventory pools, customer authentication/membership, priority-queue infrastructure, temporary holds, payments, messaging, AWS integration.
- **Formal verification:** a local batch check of the finite allocation model. Pinned TLC runs in a dedicated one-shot container, then the container is removed. It is not part of the client, not a host Java install, not a CI job, and not a runtime service beside PostgreSQL.
- **Local runtime boundary:** the reproducible environment is Compose `web`, `api-1`, `api-2`, `db`, and a one-shot initialisation responsibility. The host engineering path may still run Vite and the API on the host against loopback PostgreSQL. Formal verification remains outside both application start paths and independent of both databases.
- **Frontend container:** official nginx stable serves the built booking UI and passively distributes `/api` to the configured API instances. It does not own inventory, reservation outcomes or booking-policy authority.
- **Configuration boundary:** host processes use the documented local environment mechanism. Container processes receive Compose-injected configuration. Images do not bake demonstration credentials as a substitute for runtime configuration. Application configuration uses `DATABASE_URL`, `PORT`, `SERVICE_IDENTITY` and `RESERVATION_HTTP_BASE`. Test configuration uses a distinct explicit test database setting. No external secrets.
- **Database ownership:** one PostgreSQL service holds the demonstration database and the implementation-test database. A second PostgreSQL service is out of scope.

Distributed-execution boundaries:

- **Browser:** expresses booking intent and presents outcomes. It does not construct competing demand, assign instance identity, or own experiment authority.
- **nginx:** serves the built UI and passively distributes `/api` to the configured API instances. It does not own inventory, reservation outcomes, booking policy, experiment admission, or readiness-aware routing.
- **Accepting experiment orchestrator:** the API instance that receives `POST /experiments/runs`. It validates policy, atomically acquires demonstration admission, constructs the experiment, issues independent HTTP reservation requests under that run’s orchestration authority, applies standard or VIP sequencing, interprets outcomes, and reconciles.
- **Reservation request handlers:** any API instance may receive a reservation HTTP request. The handler validates orchestration authority and current admission, invokes the allocator, and reports the actual handling process-lifetime identity.
- **Transactional allocator:** sole application reservation writer. Policy-agnostic. Same protocol on every instance.
- **PostgreSQL:** inventory, reservations, experiment-run metadata, demonstration admission authority, and the current orchestration capability.
- **Host path:** one API instance. Experiment reservation requests still cross HTTP to that instance. Distribution across instances is not claimed on this path.
- **Out of scope:** another load balancer, service mesh, separate orchestrator service, autoscaling, AWS, retries, idempotency, durable recovery, production authentication.

## Invariants

- Allocated ticket quantity for an event never exceeds capacity; available inventory never goes negative.
- A successful reservation record corresponds to committed allocated tickets in PostgreSQL.
- An *authoritative* rejection (including work that does not commit / rolls back) allocates no inventory.
- An interrupted, missing, or transport-failed response must not be treated as proof that allocation failed. A transaction may commit before the caller receives a response; uncertain request outcomes are not automatically authoritative allocation failures.
- Multi-ticket reservations are atomic (all-or-nothing) for the requested quantity.
- Under the **standard** booking policy, the interactive reservation receives no preferential allocation treatment relative to competing generated demand.
- Under the **VIP** booking policy, the interactive reservation’s allocation attempt is completed before generated competing requests are admitted; VIP does not override inventory availability or guarantee allocation when insufficient inventory exists.
- An authoritative VIP availability rejection consumes no inventory and does not prevent subsequent competing requests from proceeding against remaining inventory.
- Successful reservation *counts* and allocated *ticket quantities* are distinct measurements and must both reconcile with authoritative state alongside remaining inventory.
- Expected availability-based rejections are not treated as application errors or correctness violations.
- Displayed booking outcomes and engineering evidence must reflect genuine request processing, the recorded booking policy for that run, and authoritative database reconciliation — not synthetic scores or mutable UI toggle state after completion.
- Concurrent booking experiments run from known, repeatable initial conditions; reset to those conditions is explicit (e.g. starting another experience), not an implicit side effect of ordinary navigation.
- Proposed booking conditions and historical conditions of a completed experiment must not be confused with current available inventory or authoritative completed outcomes.
- Ordinary application startup, restart and database initialisation do not delete committed reservations or experiment runs. Demonstration reset remains an explicit action.
- A process being alive is not evidence that it is ready to fulfil reservation responsibilities.
- Ordinary implementation testing does not erase demonstration reservations or experiment evidence.
- Implementation tests may initialise and reset only their dedicated database. They must not silently fall back to the demonstration database.

Distributed-execution invariants:

- Every API instance allocates through the same transactional allocator protocol.
- Experiment competing demand is issued as independent HTTP reservation requests, not as direct allocator calls.
- Distributed Compose experiment reservation requests traverse the nginx distribution path.
- Participation evidence comes from the handling process-lifetime identity actually returned by execution.
- Allocation safety does not by itself establish experiment isolation.
- Demonstration admission is exclusive and coordinated in PostgreSQL. The allocator’s event-row lock is not the admission lock.
- Admission coordination must not hold a lock that prevents the admitted experiment’s own reservation transactions from progressing.
- Concurrent experiment starts cannot both acquire admission.
- Ordinary reset cannot proceed from a stale observation of idle admission.
- Direct reservation activity cannot pass an admission check and later interfere with an admitted experiment.
- Experiment reservation requests cannot allocate against an unrelated, superseded, or no-longer-admitted run.
- Checking admission and later performing conflicting work must not introduce a check-then-act race.
- While demonstration admission is held or blocked, overlapping experiment starts, ordinary reset, and unrelated reservation writes must not invalidate the active or interrupted run.
- VIP personal allocation must complete authoritatively before generated competitors are admitted. An uncertain personal VIP outcome is not authoritative completion or refusal, and does not release competitors.
- A potentially committed reservation request is not automatically replayed on another instance.
- Ordinary startup, restart, initialisation and ordinary reset do not clear admitted or blocked admission.
- Completed-run evidence does not attribute an uncertain request to an instance without supporting execution evidence.

## Authority / state

- **Operational truth:** PostgreSQL records for event inventory and reservations (committed transactional state), plus server-persisted experiment-run metadata including the validated booking policy.
- **Projections:** booking UI views of inventory, personal outcomes, aggregate experiment results, and engineering evidence. Stale, optimistic, or transport-failed UI must not be treated as proof of allocation success or failure, nor of which policy governed a completed run.
- **Experiment evidence:** derived from executed reservation requests under the recorded policy, plus reconciliation against operational truth after the run.
- **Historical experiment records:** runs created before booking-policy persistence are interpreted as **standard** policy (the only policy that existed). Schema evolution should preserve that meaning (e.g. default/backfill `standard`).
- **Formal model:** an assurance artefact for one finite abstraction of allocation. It does not own inventory, reservations, or experiment outcomes. PostgreSQL remains operational truth when the model and the database disagree.

Distributed-execution authority:

- **Inventory and reservations:** PostgreSQL committed state, written only through the allocator.
- **Experiment construction, policy, concurrency and reconciliation:** the accepting orchestrator.
- **Demonstration admission:** a durable PostgreSQL admission record, not process memory and not the event-row allocation lock.
- **Experiment orchestration authority:** a per-admission server-held capability, not a caller-supplied run identifier alone.
- **Instance identity:** configured service identity and process-lifetime identity are distinct. Participation evidence uses the handling process-lifetime identity returned with that request’s outcome. Clients and nginx do not invent it.
- **Completed-run evidence:** bound to the experiment run, recorded policy, authoritative request outcomes, handling process identities actually returned, and PostgreSQL reconciliation.

## Contracts

### Reservation outcome authority

Authoritative allocation success or rejection is determined by committed PostgreSQL state, and by a corresponding authoritative server outcome when one is available.

Transport failure, interrupted responses, or missing responses must not be equated with authoritative allocation failure.

Comprehensive recovery, reconciliation workflows, or idempotent retry product behaviour for uncertain outcomes are out of scope for v1; their absence must not be papered over by an inaccurate failure guarantee.

### Booking policy authority

The booking policy for an experiment (`standard` | `vip`) is validated by the server and persisted with the experiment run before competing work is interpreted under that policy.

Client VIP toggle state expresses intent only. Completed outcome presentation and engineering evidence must derive the applied policy from recorded run metadata (with pre-policy historical runs treated as `standard`), not from the current UI toggle.

### Formal verification claim

Three statements stay distinct in the verification note, the local command’s result, and any portfolio wording:

1. **Model.** For capacity 2 and requests 1, 1, and 2, TLC shows the expected inventory-bound violation of the uncoordinated specification, and shows that the protected specification satisfies the safety properties above and can reach the required allocation and refusal states. This holds under the assumptions recorded with the specifications.
2. **Implementation tests.** `npm test` against PostgreSQL covers the implementation behaviours those tests actually run.
3. **Correspondence review.** After a change to transaction boundaries, locking, reservation writers, rollback, or capacity assumptions, a person checks that the protected specification still abstracts the allocator. Until that review, a previous TLC success is not evidence about the changed program.

The local command succeeds only in the expected pattern: the uncoordinated specification reports the inventory-bound violation, and the protected specification reports no safety violation while TLC has found its required states. A parse error, a bad configuration, a checker failure, or a runtime failure is a failed command on either specification. An uncoordinated run in which the inventory bound holds is also a failed command. An uncoordinated failure of one of the other safety properties is a failed command, not the expected demonstration. A protected-model success does not prove `allocation.ts` or PostgreSQL.

### Operational readiness

Implemented.

- **Liveness:** the API process can answer `/api/v1/health`. This does not establish PostgreSQL availability or successful initialisation.
- **Readiness:** the API can reach PostgreSQL and the required schema, demonstration event and demonstration admission record are present. Readiness reflects those actual conditions, not merely process availability. An `admitted` or `blocked` demonstration is not by itself an infrastructure readiness failure. Readiness failure is reported honestly. The booking environment is not treated as operational merely because a process is listening.
- If PostgreSQL is unavailable at start, initialisation and API startup fail rather than proceeding. If PostgreSQL becomes unavailable later, reservation requests fail honestly and readiness no longer holds.

### Database initialisation

Implemented.

Separate responsibilities:

1. PostgreSQL readiness: the database accepts connections.
2. Initialisation: schema migration and demonstration-event seeding.
3. API runtime execution: serve reservation responsibilities after successful initialisation.
4. Explicit demonstration reset: restore known demonstration conditions by deliberate action.

Rules:

- Initialisation waits for PostgreSQL readiness, then applies the existing idempotent schema migration, inserts the demonstration event and idle admission row if absent, and updates demonstration name and capacity only while admission is idle.
- Initialisation is safely repeatable and does not delete reservations or experiment runs. Repeated initialisation does not overwrite `admitted` or `blocked` admission, run association or capability hash, and does not change event capacity in a way that would invalidate an admitted or blocked experiment.
- API startup, in both the containerised path and the retained host path, occurs only after successful initialisation. The API process does not own schema migration.
- Initialisation failure is reported honestly and prevents the application from being treated as ready.
- Explicit reset remains a separate operation. Reset may migrate, then restore known demonstration conditions. Ordinary start and restart do not reset.
- Host and containerised paths use the same underlying initialisation and reset operations. They do not keep separate migration implementations.

### Implementation-test isolation

Implemented.

- One PostgreSQL service. A separate logical test database. No second PostgreSQL service.
- Ordinary `npm test` does not erase demonstration reservations or experiment evidence.
- Tests may explicitly initialise and reset their dedicated database.
- Test database configuration is explicit. Missing or invalid test configuration fails honestly.
- Tests cannot silently fall back to the demonstration database.
- Configuration safeguards prevent destructive test operations against the demonstration database.
- The application and tests continue to exercise the same underlying schema and allocation implementation.
- Selective formal verification remains independent of both databases.

### Runtime images and provenance

Implemented. Digests are recorded in `docs/architecture/runtime-provenance.md`.

- Frontend web runtime: official nginx stable, used to serve the built UI and reverse-proxy `/api`. Distributed execution extends that proxy with an upstream of the two API instances.
- API and initialisation runtime: official Node 24 Debian slim image.
- Database: official PostgreSQL 16 image, continuing the current major version and preserving existing persistent demonstration data.
- Pin each image by multi-architecture index digest after confirming `linux/arm64` and `linux/amd64` are present. Do not pin floating tags such as `latest`, `stable`, `24` or `16-alpine`.
- Record source, version, digest and supported architectures from verified inspection. Do not assume a floating tag remains unchanged.
- Architecture availability is not architecture-specific execution evidence. Record which architecture was actually executed.
- Use `npm ci` from the committed lockfile. Do not upgrade unrelated application dependencies as part of this capability.
- Selective formal verification’s image and mechanism remain independent and unchanged.
- Architecture availability is distinct from execution. This implementation was executed on `linux/arm64`. `linux/amd64` was confirmed present on the accepted indexes and was not executed.

### Distributed execution topology

Implemented.

Compose demonstration topology:

- `web`: existing nginx, extended to passively distribute `/api` across two API instances
- `api-1` and `api-2`: identical API instances from the existing API image
- `db`: existing PostgreSQL service
- `db-init`: existing one-shot initialisation

Two instances are sufficient. No autoscaling. No second load balancer. Host publication of a single API port 3000 is not the distributed entry; nginx remains the Compose HTTP entry.

The accepting orchestrator issues experiment reservation requests to nginx, not to its own loopback allocator and not by addressing a peer directly.

Host path: Vite proxies `/api` to the single host API. The host orchestrator issues experiment reservation requests over HTTP to that same API. Evidence reports one participating process.

### Reservation HTTP contract

Implemented.

The existing reservation endpoint remains unrelated direct reservation activity.

Matching a caller-supplied run identifier to the currently admitted run is not sufficient orchestration authority.

Accepted local demonstration authority:

- When admission is acquired, the server creates a per-admission orchestration capability and stores it with the admission record in PostgreSQL.
- Only the accepting orchestrator holds that capability for issuing experiment reservation requests.
- The capability is not returned to the browser and is not a production credential system.
- The experiment-reservation handler accepts a request only when the presented capability matches the current admission record, admission is `admitted`, and the associated run is the currently admitted run.
- The handler, not the caller, determines event identity, run association and handling process-lifetime identity.
- Requester classification is accepted only from a request that has already established orchestration authority, and only as `interactive` or `generated`.
- Direct `POST /reservations` is refused unless admission is `idle` at the coordinated mutation point.
- Quantity, authoritative allocation outcome, and unexpected failure remain explicit.
- Lost or transport-failed responses remain uncertain outcomes.

A delayed, replayed, or forged experiment request fails if the capability is missing or wrong, admission is no longer `admitted`, or the run is no longer the admitted run.

This is local demonstration distinction, not production authentication.

### Demonstration admission and reset

Implemented. Durable PostgreSQL admission uses `idle`, `admitted` and `blocked`.

Allocation safety and experiment isolation are distinct. The event-row lock serialises allocation. It does not admit experiments, protect reset, or stop unrelated writers.

Coordination approach:

- PostgreSQL admission state is the shared coordination authority.
- Admission transitions are atomic conditional state changes. At most one concurrent starter can move `idle` to `admitted`.
- Any operation that can mutate demonstration inventory or experiment evidence participates in that protocol at the mutation point, not by an earlier observation alone.
- Direct reservation allocation, experiment reservation allocation, ordinary reset, and experiment start each re-validate admission as part of the conflicting work.
- Admission coordination uses short transactions. It does not hold the event-row allocation lock, and it does not hold a coordination lock across the admitted experiment’s reservation transactions.

Guarantees:

- Concurrent experiment starts cannot both acquire admission.
- Ordinary reset cannot proceed from a stale idle observation.
- A direct reservation either completes while admission remains idle, or is refused. It cannot commit after an experiment has acquired admission.
- An experiment reservation allocates only while its run remains the currently admitted run and orchestration authority remains valid.
- Reset-at-start happens only after admission has been acquired. If reset or run creation then fails, admission does not return to `idle`. The demonstration remains `admitted` or becomes `blocked`, and the failure is reported honestly. Reservation requests are not issued unless the run exists under owned admission.
- Release to `idle` occurs only when the orchestrator has stopped issuing requests and every issued request has an authoritative outcome.

Admission states:

- `idle`: a new experiment or ordinary reset may proceed
- `admitted`: one experiment owns the demonstration; ordinary reset, overlapping starts, and unrelated reservation writes are refused
- `blocked`: orchestration reported interruption or at least one issued request remains uncertain; the same refusals apply

If orchestration terminates unexpectedly, admission remains `admitted` or becomes `blocked`. Automatic crash detection is not required. A new experiment or ordinary reset must not silently proceed.

Successful experiment reservations remain associated with the admitted run. Reconciliation remains authoritative against PostgreSQL and is meaningful because admission excludes conflicting writers for the run. When an experiment resets at start, event-wide reservation counts and ticket quantities must balance before admission returns to idle. When it does not reset, existing reservations are counted with this run’s reservations and ticket quantities. Those two measurements stay distinct. Failed reconciliation leaves admission blocked.

### Exceptional restoration

Implemented.

Ordinary reset and exceptional restoration are distinct.

Ordinary reset:

- Allowed only from `idle`
- Restores known demonstration conditions
- Leaves admission `idle`
- Refused while admission is `admitted` or `blocked`
- Used by “Start another experience”, CLI reset and Compose reset when the demonstration is idle

Exceptional restoration:

- Distinct explicit human procedure
- Handles both interrupted `admitted` and `blocked`
- Not performed by ordinary startup, restart, initialisation or ordinary reset

Restoration is an explicit operator action. It is not performed by a running API request handler, because the allocating API processes must already be stopped.

Restoration procedure:

1. Stop every API process that can still allocate: Compose `api-1` and `api-2`, or the host API on the host path.
2. Stopping those processes ends their database sessions. PostgreSQL then concludes outstanding reservation transactions by commit already completed, or by rollback of uncommitted work. After the processes are stopped, no Reserve API process remains able to allocate. The restoration command still refuses to proceed while any other database session remains connected. That session check is a point-in-time observation, not a permanent exclusion guarantee. Allocating API processes must not be restarted during restoration.
3. Perform demonstration reset and invalidate the previous orchestration capability and admitted-run association, under exclusive admission coordination.
4. Return admission to `idle` only after that reset has completed.
5. Restart the API processes.

Stale experiment requests cannot affect restored inventory: after restoration the previous capability and run are no longer admitted, and handlers refuse them.

PostgreSQL persistence is preserved. Restoration resets demonstration rows. It does not delete the database volume or treat ordinary restart as reset.

If restoration fails before commit and persistent state still shows `admitted` or `blocked`, the failure is reported as a confirmed unsuccessful restoration. If the connection is lost around commit, or persistent state cannot be established, the outcome is uncertain. Restoration is not reported as successful, and ordinary operation is not resumed, until actual persistent admission and demonstration state have been established. The human may retry the same restoration procedure. No automatic recovery workflow is introduced.

CLI, Compose and UI ordinary reset all consult the same admission authority and cannot bypass `admitted` or `blocked`.

### Standard and VIP sequencing under HTTP demand

Implemented.

Standard: the orchestrator issues personal and generated HTTP reservation requests without a completion barrier favouring the visitor. Concurrent admission remains genuine. No guaranteed fairness or arrival order is claimed.

VIP: the orchestrator issues the personal HTTP reservation request and waits for an authoritative allocation or authoritative refusal before admitting generated HTTP competitors. VIP remains orchestration sequencing.

If the personal VIP request outcome is uncertain, generated competitors are not admitted. The demonstration becomes blocked. The personal outcome remains uncertain.

### Failure, retry and readiness

Implemented.

- Liveness remains distinct from readiness.
- nginx open-source distribution can use passive upstream failure detection. Active HTTP readiness checks are not claimed.
- An alive but unready instance may still receive traffic. Reservation requests then fail honestly.
- Continued service is possible when another instance can still accept a request that has not been sent. Transparent failover of an already-sent reservation POST is not claimed.
- nginx default `proxy_next_upstream` is `error timeout`. Since nginx 1.9.13, a POST already sent to an upstream is not passed to the next server unless `non_idempotent` is enabled. That option must remain disabled.
- A connection failure before the request is sent may try the other instance. That is not replay of a committed reservation.
- The orchestrator HTTP client must not automatically retry reservation POSTs.
- PostgreSQL unavailability fails reservation work honestly on every instance.
- Partial experiment completion and orchestrator interruption remain honestly incomplete. Uncertain outcomes stay uncertain unless authoritative evidence establishes otherwise.

### Instance identity and evidence

Implemented.

Configured service identity, such as `api-1`, `api-2` or the host API, names the intended process slot. Process-lifetime identity names the actual running process that handled a request. A restarted `api-1` is the same configured service and a different process lifetime.

Reservation responses include the handling process-lifetime identity. Configured service identity may be shown as operational context. Participation counts and “more than one instance participated” claims use process-lifetime identities actually returned.

Completed-run engineering evidence may show:

- that reservation requests were independent HTTP requests
- handling process-lifetime identities actually returned
- request counts attributed to each process only from those responses
- whether more than one process participated
- processed requests, successful allocations, authoritative refusals, and uncertain outcomes as distinct measurements
- recorded booking policy, inventory and reconciliation

An uncertain request with no usable handler response is not attributed to an instance. Do not assume even distribution. Bind evidence to the completed run and its accepted conditions.

nginx passive distribution does not claim that traffic was sent only to ready instances.

### Formal verification correspondence

Reassessed against the distributed implementation. The existing finite allocation model and claim boundary remain.

Every production reservation insert still goes through `allocateWithClient`, with the same event-row lock, rollback and refusal semantics. Production HTTP paths now lock demonstration admission before that event-row lock, in the same transaction. Instance count, nginx routing, orchestration, admission and VIP sequencing remain outside the model.

Reset remains an inventory mutation and is refused while a demonstration is admitted or blocked, which supports the constant-capacity assumption during a modelled allocation run.

The existing model must not be used to claim verification of nginx routing, distributed orchestration, experiment admission, VIP sequencing or operational failure recovery.

No new formal verification capability is proposed.

### Distributed verification expectations

Implementation evidence has been recorded in `docs/closeouts/distributed-application-execution.md`. The expected evidence remains:

- existing allocator and policy regression tests
- independent HTTP reservation execution
- actual participation by multiple API instances on the Compose path
- shared inventory under oversubscribed demand
- preserved standard and VIP semantics
- VIP uncertainty not releasing competitors
- simultaneous competing experiment starts, with only one acquiring admission
- reset racing with admission acquisition
- direct reservation activity racing with experiment admission
- delayed or invalid experiment requests refused after authority or admission no longer holds
- exclusive admission and ordinary-reset refusal while admitted or blocked
- orchestrator interruption leaving admission held
- safe exceptional restoration from interrupted `admitted` and `blocked` states
- ordinary restart and initialisation preserving admission protection
- restoration failure remaining operationally honest
- honest incomplete outcomes after instance or orchestrator failure
- absence of automatic reservation POST replay
- uncertain requests not attributed to instances without execution evidence
- persistence, readiness, host-path preservation, test isolation
- formal verification command and correspondence review

Deferred production reliability expectations remain out of this proof: retries, idempotency, durable recovery, automatic crash detection, active readiness-aware routing, and AWS operation. No new formal verification model is authorised.

