Status: living
Related: docs/briefs/reserve.md, docs/briefs/booking-experience.md, docs/briefs/reproducible-application-infrastructure.md, docs/investigations/vip-booking-priority.md, docs/investigations/selective-formal-verification.md, docs/investigations/reproducible-application-infrastructure.md

## Intent

Reserve demonstrates reliable concurrent allocation of finite ticket inventory through a staged ticket booking experience that feels approachable first, then optionally reveals engineering evidence.

Visitors may optionally select a VIP booking policy to experience how orchestration priority affects outcomes under competing demand, without changing the transactional allocator or inventory authority.

Success: a visitor can choose the demonstration event, set competing booking conditions (including optional VIP), confirm a genuine reservation experiment under the selected policy, receive an authoritative personal outcome, inspect wider booking results, and optionally open engineering evidence that records the applied policy and reconciles with authoritative database state without overselling.

Application technology direction: TypeScript, React, and Node.js.

Persistence technology direction: PostgreSQL is required. Practical familiarity with concurrent connections, transactions, locking, and database-enforced integrity is a primary educational objective—not an interchangeable persistence detail.

Longer direction: local-first execution with AWS-oriented architecture so genuine application behaviour can later run against infrastructure that corresponds to AWS services. v1 does not require AWS services. Local containerised PostgreSQL may be used where it aids reproducibility and future infrastructure correspondence.

Accepted infrastructure direction, not yet implemented: a reproducible local environment with separate frontend, API and PostgreSQL services, plus a retained host engineering path. See Reproducible application infrastructure below. Current implemented behaviour is still the host-run application against Compose PostgreSQL.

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

Accepted capability. Not yet implemented.

Provide a local, self-contained application environment that another developer can start, operate and verify without live cloud services or external credentials.

- Separate frontend, API and PostgreSQL services, orchestrated locally with Docker Compose.
- Production-oriented application images for that reproducible path. Development watch processes are not the reproducible runtime.
- Host-based development remains a first-class engineering path beside the containerised environment.
- Official nginx stable serves the built frontend and reverse-proxies `/api` to the single API service. It is not load balancing or distributed execution.
- Node 24 LTS is the host and application runtime. Official PostgreSQL 16 continues; this capability does not upgrade the database major version.
- Dedicated one-shot database initialisation, separate from PostgreSQL readiness, API runtime execution and explicit demonstration reset.
- Isolated implementation-test database ownership on the same PostgreSQL service.
- The existing `/api/v1/health` endpoint remains a liveness signal. Readiness is a separate responsibility and reflects database availability and successful initialisation.
- Runtime versions are explicit. Dependency installation uses `npm ci`. Images are official, digest-pinned, and support `linux/arm64` and `linux/amd64`.
- Host access to PostgreSQL remains available for the engineering workflow, published only on the host loopback interface.
- Documented configuration mechanisms actually configure the relevant processes. Missing required configuration fails honestly. Silent fallback is not an accepted configuration path.
- The unused Express production static-serving path is not retained. nginx is the production UI runtime. The host development UI remains Vite.

PostgreSQL remains operational truth. Application containers do not become reservation authorities.

Current implemented behaviour remains: host Vite and API processes, Compose PostgreSQL only, API-owned startup migration, unused documented `.env` loading, liveness-only health, Express production static serving, and implementation tests that reset demonstration data.

Unverified until implementation proof: Docker image inspection, digest recording, live Compose startup, service networking, persistence across restart, and PostgreSQL-backed tests on Node 24.

## Boundaries

- **Client:** expresses reservation intent, experiment conditions, and selected booking policy; presents progressive context, outcomes, and evidence projections.
- **Server / source of truth:** validates requests and policy; performs allocation; orchestrates competing reservation work according to the validated policy; returns authoritative outcomes when available; exposes inspection data derived from real execution and persisted run metadata.
- **Never on the client:** inventory truth; reservation success/failure authority; booking-policy claims for a completed run that are not backed by server-validated, persisted experiment metadata; experiment “success” claims that are not backed by real request outcomes and database reconciliation.
- **Persistent authority:** inventory and reservation records live in PostgreSQL. Experiment booking policy is server-validated and persisted with the experiment run. Application memory and UI toggle state are not authoritative for completed runs.
- **External seams not crossed (v1):** live AWS APIs/accounts, real payment processors, commercial third-party ticketing APIs, permanent cloud hosting, VIP membership/auth entitlement systems.
- **AWS-oriented intent (not v1 delivery):** application behaviour and boundaries should remain substitutable toward corresponding AWS-backed infrastructure later; local infrastructure substitutes infrastructure, not application behaviour. Emulation, simulation, and genuine cloud deployment must remain distinguishable in documentation and claims.
- **Out of scope for VIP:** reserved VIP inventory pools, customer authentication/membership, priority-queue infrastructure, temporary holds, payments, messaging, AWS integration.
- **Formal verification:** a local batch check of the finite allocation model. Pinned TLC runs in a dedicated one-shot container, then the container is removed. It is not part of the client, not a host Java install, not a CI job, and not a runtime service beside PostgreSQL.
- **Local runtime boundary:** the reproducible environment is Compose `web`, `api`, `db`, and a one-shot initialisation responsibility. The host engineering path may still run Vite and the API on the host against loopback PostgreSQL. Formal verification remains outside both application start paths and independent of both databases.
- **Frontend container:** official nginx stable serves the built booking UI and reverse-proxies `/api` to the single API service. It does not own inventory, reservation outcomes or booking-policy authority.
- **Configuration boundary:** host processes use the documented local environment mechanism. Container processes receive Compose-injected configuration. Images do not bake demonstration credentials as a substitute for runtime configuration. Application configuration uses `DATABASE_URL` and `PORT`. Test configuration uses a distinct explicit test database setting. No external secrets.
- **Database ownership:** one PostgreSQL service holds the demonstration database and the implementation-test database. A second PostgreSQL service is out of scope.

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

## Authority / state

- **Operational truth:** PostgreSQL records for event inventory and reservations (committed transactional state), plus server-persisted experiment-run metadata including the validated booking policy.
- **Projections:** booking UI views of inventory, personal outcomes, aggregate experiment results, and engineering evidence. Stale, optimistic, or transport-failed UI must not be treated as proof of allocation success or failure, nor of which policy governed a completed run.
- **Experiment evidence:** derived from executed reservation requests under the recorded policy, plus reconciliation against operational truth after the run.
- **Historical experiment records:** runs created before booking-policy persistence are interpreted as **standard** policy (the only policy that existed). Schema evolution should preserve that meaning (e.g. default/backfill `standard`).
- **Formal model:** an assurance artefact for one finite abstraction of allocation. It does not own inventory, reservations, or experiment outcomes. PostgreSQL remains operational truth when the model and the database disagree.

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

Accepted. Not yet implemented.

- **Liveness:** the API process can answer `/api/v1/health`. This does not establish PostgreSQL availability or successful initialisation.
- **Readiness:** the API can reach PostgreSQL and the required schema and demonstration event are present. Readiness reflects those actual conditions, not merely process availability. Readiness failure is reported honestly. The booking environment is not treated as operational merely because a process is listening.
- If PostgreSQL is unavailable at start, initialisation and API startup fail rather than proceeding. If PostgreSQL becomes unavailable later, reservation requests fail honestly and readiness no longer holds.

### Database initialisation

Accepted. Not yet implemented.

Separate responsibilities:

1. PostgreSQL readiness: the database accepts connections.
2. Initialisation: schema migration and demonstration-event seeding.
3. API runtime execution: serve reservation responsibilities after successful initialisation.
4. Explicit demonstration reset: restore known demonstration conditions by deliberate action.

Rules:

- Initialisation waits for PostgreSQL readiness, then applies the existing idempotent schema migration and upserts the demonstration event.
- Initialisation is safely repeatable and does not delete reservations or experiment runs.
- API startup, in both the containerised path and the retained host path, occurs only after successful initialisation. The API process does not own schema migration.
- Initialisation failure is reported honestly and prevents the application from being treated as ready.
- Explicit reset remains a separate operation. Reset may migrate, then restore known demonstration conditions. Ordinary start and restart do not reset.
- Host and containerised paths use the same underlying initialisation and reset operations. They do not keep separate migration implementations.

### Implementation-test isolation

Accepted. Not yet implemented.

- One PostgreSQL service. A separate logical test database. No second PostgreSQL service.
- Ordinary `npm test` does not erase demonstration reservations or experiment evidence.
- Tests may explicitly initialise and reset their dedicated database.
- Test database configuration is explicit. Missing or invalid test configuration fails honestly.
- Tests cannot silently fall back to the demonstration database.
- Configuration safeguards prevent destructive test operations against the demonstration database.
- The application and tests continue to exercise the same underlying schema and allocation implementation.
- Selective formal verification remains independent of both databases.

### Runtime images and provenance

Accepted. Not yet implemented. Digests are not yet recorded.

- Frontend web runtime: official nginx stable, used only to serve the built UI and reverse-proxy `/api` to the single API service.
- API and initialisation runtime: official Node 24 Debian slim image.
- Database: official PostgreSQL 16 image, continuing the current major version and preserving existing persistent demonstration data.
- Pin each image by multi-architecture index digest after confirming `linux/arm64` and `linux/amd64` are present. Do not pin floating tags such as `latest`, `stable`, `24` or `16-alpine`.
- Record source, version, digest and supported architectures from verified inspection. Do not assume a floating tag remains unchanged.
- Architecture availability is not architecture-specific execution evidence. Record which architecture was actually executed.
- Use `npm ci` from the committed lockfile. Do not upgrade unrelated application dependencies as part of this capability.
- Selective formal verification’s image and mechanism remain independent and unchanged.
- Docker was not running during architecture. Live image inspection, startup, networking and persistence remain unverified.

