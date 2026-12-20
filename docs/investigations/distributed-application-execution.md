Work: distributed-application-execution
Status: complete
Related: docs/architecture/system-model.md, docs/direction/reserve.md, docs/briefs/reserve.md, docs/briefs/vip-booking.md, docs/briefs/reproducible-application-infrastructure.md, docs/investigations/vip-booking-priority.md, docs/investigations/selective-formal-verification.md, docs/investigations/reproducible-application-infrastructure.md, docs/closeouts/reproducible-application-infrastructure.md, verification/allocation/ASSUMPTIONS.md
Supersedes: none

## Question

How could Reserve evolve from concurrent reservation execution inside a single API process to genuine distributed application execution, while preserving authoritative PostgreSQL allocation and existing reservation correctness guarantees?

This investigation does not authorise implementation, lock architecture, or prepare a plan. `docs/direction/reserve.md` lists distributed application execution as exploratory direction only.

## Evidence

Prior documents were treated as hypotheses and checked against the current tree. The repository is the authority for current behaviour.

Live process observation was limited: during this investigation the Docker daemon was not running, and nothing was listening on the documented application or database ports. Startup, routing, allocation and experiment paths below are therefore traced from source, scripts, configuration, accepted closeouts and recorded proof, not from a running stack.

Environment variable **names** are recorded. Values are omitted.

Git: branch `main`, clean working tree, up to date with `origin/main`. Latest commit `55b5b4d` merged reproducible application infrastructure.

### Methodology and governing documents

The updated Agentic V2 documents are present under `.agentic-v2/`. The playbook-specific root README is absent, as intended. Methodology documents were not modified.

Present and reviewed:

- `methodology/workflow.md`, `human-authority.md`, `architecture.md`, `formal-verification.md`
- `skills/investigate.md`, `educate.md`, and the other candidate skills
- conventions and templates

Internal references among workflow, human authority, architecture, formal verification, investigate, plan, implement and educate are coherent. Education is independently invoked and was not started. Formal verification remains optional complementary Prove evidence. Concurrency and shared state are escalation signals; they do not automatically make work Contractual or Assured, and they do not make verification necessary.

One methodology reference is stale: `skills/review.md` cites `../investigations/v2-external-code-review.md`, and `.agentic-v2/investigations/` is absent. That does not affect this investigation.

Stay at the lightest safe depth. Humans author product intent, architectural choices, new capabilities and invariants, significant new infrastructure, and new verification claim boundaries.

---

## 1. Current system findings and execution trace

### Established topology

Implemented Compose services: `web` (nginx), one `api`, `db` (PostgreSQL 16), and one-shot `db-init`. Host path: Vite on port 5173, API on port 3000, PostgreSQL on loopback 5432.

nginx serves the built UI and reverse-proxies `/api/` to `http://api:3000`. The living system model records that this is not load balancing or distributed execution.

The host Vite proxy targets `http://localhost:3000`.

### Booking confirmation to experiment completion

1. The visitor confirms on the booking-conditions stage.
2. The browser posts one request: `POST /api/v1/experiments/runs` with quantity, competing-request count, concurrency, booking policy, and `reset: true`.
3. nginx or Vite forwards that single HTTP request to the one API process.
4. The experiment route validates policy and limits, then calls `runConcurrentReservationExperiment`.
5. By default the orchestrator calls `resetDemoEvent()`, which deletes demonstration reservations and experiment runs, then upserts the demo event.
6. The orchestrator reads inventory, inserts an `experiment_runs` row, and builds one interactive job plus N generated one-ticket jobs.
7. **Standard:** Fisher–Yates shuffle, then in-process `mapPool` at the configured concurrency. Each job calls `allocateReservation` directly.
8. **VIP:** the interactive `allocateReservation` runs to completion; generated jobs then enter the same in-process pool.
9. Each allocation opens a transaction, takes `SELECT … FOR UPDATE` on the event row, reads `SUM(reservations.quantity)`, then inserts or refuses.
10. After all jobs finish, the same process summarises in-memory outcomes, reconciles against PostgreSQL, and returns one `ExperimentResult`.
11. The browser shows the personal outcome, wider results, and optional engineering evidence from that response.

Generated competing requests currently originate inside the API process that accepted the experiment POST. They do not cross an HTTP boundary. The interactive booking path used by the UI is also in-process: the experiment orchestrator calls the allocator; it does not call `POST /api/v1/reservations`.

### Other request origins

| Origin | Path | Crosses HTTP? | Experiment association |
|---|---|---|---|
| Booking UI confirm | `POST /experiments/runs` | Yes, one request | Creates the run; allocations stay in-process |
| Generated competitors | `allocateReservation` inside `experiments.ts` | No | `experiment_run_id` set |
| Direct reservation API | `POST /api/v1/reservations` | Yes | Always `interactive`; `experiment_run_id` is null |
| Allocation tests | Direct function calls | No | Usually null |
| Start another experience | `POST /events/demo/reset` | Yes | Deletes demo reservations and runs |
| CLI / Compose reset | `reset-db` | Process, not booking HTTP | Same delete-and-seed |

The booking experience never calls `POST /reservations`. That route exists and allocates, but it is not the demonstration journey.

### Where concurrency actually lives

Three different things are currently easy to conflate:

1. **Application-level concurrency.** One Node process admits up to `concurrency` overlapping `allocateReservation` promises through `mapPool`. PostgreSQL serialises the event-row critical sections.
2. **Independent request arrival.** A caller issues a separate HTTP reservation request that the API handles on its own. This exists for `POST /reservations`, and for the single experiment POST. Generated demand does not arrive independently.
3. **Multi-instance execution.** More than one API process handles requests against shared PostgreSQL. This is not implemented. Compose runs one `api` service. nginx has one upstream.

Current competing demand is (1) only.

### Policy enforcement

The allocator is policy-agnostic. `requester_kind` is recorded and does not affect lock order or eligibility.

- **Standard:** shuffle plus concurrent in-process admission. The interactive request is a peer job.
- **VIP:** orchestration sequencing. The interactive allocation attempt completes before generated jobs are admitted. VIP does not reserve inventory, change the allocator, or guarantee success when remaining inventory is insufficient.

Policy is server-validated and persisted on `experiment_runs` before competing work is interpreted.

### State ownership

**PostgreSQL:** `events`, `reservations`, `experiment_runs`. Available inventory is derived as `capacity - SUM(quantity)`. Successful reservations are durable. Rejected requests leave no reservation row.

**Application memory, per API process:** the `pg` pool; in-flight experiment jobs, outcomes and `mapPool` counters; the Express process. There is no in-memory inventory cache and no instance identity.

**Not persisted:** per-request experiment outcomes, including availability rejections and unexpected errors. Those exist in orchestrator memory and in the HTTP response.

### Reconciliation

`reconcileEvent` compares **event-wide** inventory with the allocated ticket quantity reported by **this run’s in-memory outcomes**. `balances` holds only when those totals match and inventory is not oversold.

That reconciliation is valid when the experiment starts from empty demonstration inventory and no other writer allocates during the run. The booking UI always sends `reset: true`. The VIP rejection test uses `reset: false` after a prior allocation and asserts `noOversell` without asserting `balances`.

### Reset interaction

`resetDemoEvent()` deletes demonstration reservations, deletes demonstration experiment runs, then upserts the event. The three statements are not one transaction and do not take the allocator’s event-row lock.

Experiment start resets by default. “Start another experience” resets explicitly. CLI and Compose reset are separate. Ordinary startup and `db-init` upsert; they do not delete committed rows.

There is no experiment-admission lock. Two overlapping `POST /experiments/runs` calls, or a reset during an in-flight run, can interleave. The UI confirming guard covers one browser session only.

### Startup, liveness and readiness

- `db-init` waits for PostgreSQL, migrates, upserts the demo event, and exits. It does not reset.
- API startup listens and does not migrate, seed or reset. Missing `DATABASE_URL` fails process start. An unreachable database does not prevent listen.
- `/api/v1/health` is liveness and does not query PostgreSQL.
- `/api/v1/ready` checks database reachability, required schema, and demo-event presence.
- Compose API healthcheck uses readiness. `web` waits for a healthy `api` at start. nginx does not re-check readiness per request.
- If PostgreSQL stops later, the process can remain alive because of the pool error listener; readiness fails; reservation requests fail honestly.

Documented Compose and `npm run dev` paths initialise before serving. Direct API start without initialisation can listen while unready.

### Documented intent versus implemented behaviour

| Topic | Documented intent | Implemented behaviour |
|---|---|---|
| Distributed execution | Direction proposes it; v1 and infrastructure work exclude it | Single API process; generated demand in-process |
| nginx | Reverse proxy to the single API | Matches; not a load balancer |
| Concurrent experiments | Repeatable initial conditions; reset is explicit | No admission control; overlapping runs and reset can race |
| Reconciliation | Counts, quantities and remaining inventory reconcile with authoritative state | Event-wide comparison; assumes this run owns current demo inventory |
| VIP | Orchestrated first access before competitors are admitted | Matches, inside one process |
| Formal verification | Finite allocation model; process topology omitted | Matches |
| Host Node | README requires Node 24 | This investigation host reported Node v22.13.1; not executed here |
| Selective FV investigation note | Older note said API startup seeded | Current `server/index.ts` only listens; infrastructure closeout is current |

These mismatches are classified later. None of them is silently resolved here.

---

## 2. Relevant existing guarantees and limitations

### Guarantees that should remain unchanged

- Allocated quantity never exceeds capacity; available inventory never goes negative.
- Successful reservation records correspond to committed PostgreSQL allocations.
- Authoritative rejection, including rolled-back work, consumes no inventory.
- Multi-ticket reservations are all-or-nothing.
- Positive integer quantities.
- Allocator remains policy-agnostic.
- Standard booking gives the interactive request no preferential treatment.
- VIP means the interactive allocation attempt completes before generated competitors are admitted; VIP does not override inventory.
- A VIP availability rejection consumes nothing and does not block later competitors.
- Uncertain or lost responses are not treated as authoritative allocation failure.
- PostgreSQL remains operational truth.
- Displayed outcomes and evidence reflect genuine processing and recorded policy.
- Ordinary startup, restart and initialisation do not reset demonstration data.
- Liveness is not readiness.
- Implementation tests do not erase demonstration evidence.

### Current limitations relevant to distribution

- Generated demand is in-process, so multiple API instances would not automatically process competing experiment requests.
- Experiment orchestration, concurrency control, VIP sequencing and result assembly all live in one process memory.
- Reconciliation is event-wide and depends on exclusive use of the demo event during a run.
- Reset is explicit but uncoordinated with in-flight allocation.
- Concurrent experiments are already unsafe on one instance.
- `POST /reservations` cannot currently carry experiment identity or generated requester kind.
- No request or response identifies which process handled allocation.
- Rejected experiment requests are not durable.
- No idempotency, retry, or recovery workflow exists; uncertain outcomes are reported honestly.
- Each process has its own default `pg` pool. Experiment concurrency may exceed one pool’s default size; waiters queue in the pool, then on the row lock.
- nginx currently proxies to one hostname and does not distribute.

The allocator’s `FOR UPDATE` protocol is already the cross-connection coordination mechanism. Multiple processes that all use that protocol can share PostgreSQL safely for allocation. Distribution does not require a second inventory authority.

---

## 3. Distributed execution architecture options

The intended demonstration is: independently arriving reservation requests, processed by more than one API instance, against one PostgreSQL database, with evidence that more than one instance actually allocated, and with experiment results still reconcilable.

No instance count, load balancer, or orchestrator design is assumed as accepted.

### What must become true

- Multiple API processes run at the same time.
- They share the demonstration PostgreSQL database.
- Reservation requests arrive as independent HTTP requests.
- Those requests can be handled by different instances.
- Evidence of participation comes from actual execution.
- Allocation remains the existing transactional protocol.
- Experiment orchestration and reconciliation remain meaningful.

### Request distribution

Existing nginx can distribute without a new dependency. Practical local options:

1. **nginx `upstream` with explicit API servers.** Current image already contains nginx. Configuration would list instance addresses and proxy `/api/` to that upstream. This is the smallest change from the current reverse proxy.
2. **Compose service DNS with resolver-aware proxying.** Possible, but nginx hostname resolution and replica DNS need deliberate configuration. A naive `proxy_pass http://api:3000` will not reliably demonstrate distribution.
3. **A new load balancer or mesh.** Unnecessary for this local demonstration.

Host publication of API port 3000 cannot bind every replica. The reproducible distributed path should treat nginx as the HTTP entry. Direct instance ports can remain an engineering inspection path if needed.

### Where experiment orchestration could live

| Option | Responsibility | Complexity | Suitability |
|---|---|---|---|
| **A. Keep orchestration in the API instance that accepts `POST /experiments/runs`** | That instance resets or admits, creates the run, issues reservation HTTP requests through the distribution entry, collects outcomes, reconciles | Moderate. API becomes an HTTP client of the reservation route | Fits current product shape. Demonstrates distribution if those reservation calls actually traverse nginx or equivalent and land on peers |
| **B. Separate orchestrator process** | API instances only allocate; another process runs experiments | Higher. New service, startup, readiness, failure modes | Cleaner split; extra infrastructure for a portfolio demo |
| **C. Browser issues every competing request** | Client orchestrates demand | Lower server work; client would own experiment authority | Conflicts with “never on the client” evidence authority |
| **D. Scale API instances but keep generated demand in-process** | UI and incidental HTTP may spread; experiment competitors stay inside one process | Low | Does not demonstrate independently arriving competing requests across instances |
| **E. Direct instance-to-instance calls, bypassing nginx** | Orchestrator addresses peers itself | Service discovery inside the app | Duplicates distribution responsibility nginx can already hold |

**Candidate recommendation, not a decision:** Option A, with reservation requests entering through the same nginx distribution path the browser uses, or an equivalent internal path that still proves instance participation. Option D is insufficient for the stated objective. Option C weakens evidence authority. Option B and a new load balancer imitate production structure without a demonstrated need.

### Orchestrator-to-reservation call path

If the orchestrating API calls `http://127.0.0.1:3000` inside its own container, requests stay on that instance. Distribution evidence would be false.

If it calls nginx, or an upstream that includes every ready instance, requests can land on peers, including itself. Self-calls are acceptable if they are real HTTP allocations through the same reservation path.

A dedicated internal reservation URL that still records the handling instance is also possible. The evidence contract matters more than the hostname.

### Host development path

The host path can remain a first-class **single-instance** engineering workflow: one API, Vite proxy, loopback PostgreSQL. Distributed demonstration belongs to the Compose path unless a later decision adds a multi-process host mode. Tests can keep calling the allocator directly, with additional HTTP or multi-instance checks where the capability requires them.

### Instance participation evidence

Each API process needs a stable identity for its lifetime, such as hostname or an injected instance identifier. Reservation responses, and later experiment evidence, should report the identity of the process that actually allocated. Simulated identifiers or invented percentages are unacceptable.

A run demonstrates distribution only when recorded identities show more than one instance processed requests, or when the evidence honestly reports that only one instance participated.

---

## 4. Experiment isolation and reset considerations

### Current shared-event behaviour

There is one demonstration event, `demo-summit`. Experiments, direct reservations, and reset all operate on that event. Successful experiment reservations store `experiment_run_id`. Direct `POST /reservations` stores null.

Reconciliation and the booking outcome currently assume one run owns the demo event from reset through completion.

### What distribution changes

Multiple instances do not by themselves create multiple tenants. They do make overlapping HTTP activity more likely: two confirms, a reset during a run, a direct reservation during an experiment, or an interrupted orchestrator leaving committed rows.

Reset is the sharp edge. `resetDemoEvent()` deletes all demo reservations and runs. If instance B is allocating while instance A resets, inventory evidence, foreign keys, and reconciliation can break. The delete path does not participate in the allocator lock protocol.

### Proportionate isolation options

| Approach | What it protects | Cost | Fit |
|---|---|---|---|
| **Exclusive demonstration admission** | One in-flight experiment or reset at a time, across instances | Needs a shared admission rule in PostgreSQL, because process memory cannot coordinate instances | Proportionate for a single demo event |
| **Run-scoped reconciliation** | Compare this run’s persisted reservations with this run’s reported successes | Rejected requests still need in-memory or persisted outcomes; leftover rows from other writers still affect inventory | Useful, incomplete alone |
| **Per-experiment events** | Strong inventory isolation | Schema, seed, UI and lifecycle change | Closer to a later product; heavier than this demonstration needs |
| **Do nothing beyond allocation safety** | Oversell still prevented by `FOR UPDATE` | Evidence and reset can still lie or race | Insufficient for honest experiment demonstration |

Allocation safety and experiment isolation are different problems. PostgreSQL locking can keep inventory correct while two experiments still corrupt each other’s evidence.

### Necessary for this capability versus later lifecycle

Necessary to demonstrate reliable distributed execution:

- Shared PostgreSQL allocation protocol on every instance
- Independent HTTP reservation requests
- Reset and experiment admission that cannot silently destroy an in-flight distributed run
- Reconciliation whose meaning remains true under the accepted isolation rule
- Honest evidence of which instances participated

Future production lifecycle, not required now:

- Multi-tenant events
- Per-customer reservation ownership
- Holds, expiry, payments
- Durable request logs for every rejection
- Cross-run historical inventory accounting as a product feature

A bounded demonstration can keep one demo event if admission and reset become safe across instances. Reserve does not need to become a multi-tenant ticketing platform to show distributed allocation.

---

## 5. Standard and VIP policy implications

### What VIP actually guarantees today

VIP is orchestrated VIP-first sequencing:

- The interactive allocation attempt completes, including commit or authoritative refusal, before generated competing requests are admitted.
- Competitors then run as genuine concurrent allocations against remaining inventory.
- VIP can still miss out.
- VIP is not a reserved pool, allocator branch, lock priority, or success guarantee.

Enforcement is in `runConcurrentReservationExperiment`, not in `allocateReservation` and not in PostgreSQL.

### Whether that guarantee survives distribution

The guarantee survives only if something still waits for the interactive attempt to finish before competitor requests are admitted.

If generated requests become independently arriving HTTP calls issued by the same orchestrator **after** the interactive HTTP allocation returns, VIP-first sequencing can remain the same product meaning.

If interactive and generated requests are released together onto nginx, VIP-first sequencing does not survive. Lock arrival order would decide winners. That would be a different policy.

Standard policy can translate as: interactive and generated reservation HTTP requests are admitted concurrently, with no completion barrier favouring the visitor. Shuffle remains a reasonable way to avoid a fixed admission order. nginx and instance timing will also affect arrival. Non-preferential treatment remains an orchestration property, not an allocator property.

### Coordination changes

Preserving accepted VIP meaning requires keeping an orchestrator that can sequence admission. It does not require changing the allocator. It does not require sticky sessions for correctness, because inventory authority is PostgreSQL. Sticky sessions would also hide distribution.

Redefining VIP as “VIP HTTP requests receive distributed scheduling priority” would change the accepted meaning and needs human acceptance. This investigation does not recommend that redefinition.

---

## 6. Failure and operational considerations

| Condition | Current behaviour | Distributed implication | This capability vs later |
|---|---|---|---|
| One API instance unavailable | Only one instance exists | nginx should stop sending new requests to it; in-flight work on that instance fails or becomes uncertain | Address honest failure and continued service on remaining instances. Do not add automatic recovery workflow |
| Instance alive but not ready | Routes still run; DB work fails honestly; `/ready` fails | nginx may still send traffic unless readiness is part of distribution | Readiness should remain honest. Whether nginx must exclude unready instances is a decision |
| PostgreSQL unavailable | Liveness holds; readiness fails; allocations fail | All instances lose authority together | Preserve honest failure. No silent fallback |
| Request fails before allocation | Validation or transport failure; no inventory change | Same, per request | Keep |
| Transaction throws / rolls back | No reservation row; experiment records `error` | Same, on whichever instance held the transaction | Keep |
| Response lost after commit | Reservation exists; caller sees uncertain outcome | More likely if an instance dies after commit | Preserve uncertain-outcome honesty. Do not equate with failure |
| Partial experiment completion | Some allocations may have committed; client may see 500 or uncertain outcome | Orchestrator or instance death leaves committed rows and an incomplete result | Report honestly. Durable resume is later lifecycle work |
| Duplicate or retried request | Second allocation can succeed independently | Same | Do not add idempotency without a governing contract |
| Orchestration interruption | In-memory outcomes lost; committed reservations remain | Same, and other instances may still be allocating | Stop admission or report uncertainty; do not invent a recovery product |

Automatic retries, idempotency keys, durable queues and recovery workflows are not established as necessary for the demonstration. Their absence must remain visible.

A lost success response after commit is already an accepted uncertain outcome. Distribution increases the chance of that class of failure; it does not change the contract.

---

## 7. Formal verification suitability and correspondence

Updated guidance: recognition is not necessity. Implementation evidence, formal-verification evidence, and correspondence review stay distinct. Existing passing TLC results do not prove distributed implementation correctness. This investigation did not rerun verification tooling.

### Existing model

Finite TLA+ model: capacity 2, requests 1, 1 and 2. Uncoordinated versus protected specifications. Protected transition abstracts one transaction holding the event-row lock from capacity read through insert or refusal. HTTP, process count, pools, nginx, VIP precedence, shuffle and lost responses are outside the model.

Assumptions that matter here:

1. Every availability decision and reservation insert for an event runs in one locking transaction.
2. Every application insert into `reservations` goes through that allocator.
3. The lock lasts until commit or rollback; the next locker sees committed rows.
4. Throw rolls back; refusal inserts nothing.
5. Capacity stays constant during a modelled run.

### Effect of distributed execution

If every instance runs the same allocator against the same PostgreSQL event row, the represented allocation behaviour is unchanged. The model already abstracts away process identity. Independent API processes are an implementation topology around the same critical section.

Assumptions remain valid across instances **if and only if** every reservation writer on every instance still uses that protocol, reset or any new writer does not insert reservations outside it, and capacity remains constant during a modelled allocation run.

The model’s omission of instance boundaries is intentional. Correspondence reassessment is required if transaction boundaries, locking, writers, rollback or capacity assumptions change. Adding instances that reuse the current allocator is not by itself such a change. Adding a reservation write path that skips the lock, or a reset that mutates inventory during a modelled run, would be.

Existing verification claims can remain valid after correspondence reassessment. A new formal model of nginx, instance failure, or VIP sequencing is not required to demonstrate distributed allocation. Those topics are either operational or already outside the accepted claim.

A new verification capability would need human acceptance. This investigation does not recommend introducing one merely because the capability involves concurrency or distribution.

---

## 8. Local infrastructure and future AWS correspondence

Local-first demonstration can stay on Compose, nginx, multiple API containers, and the existing PostgreSQL service.

| Local demonstration | Conceptual AWS correspondence | Later, not this capability |
|---|---|---|
| Multiple API containers | Multiple ECS tasks or instances | Live ECS/Fargate |
| nginx upstream | Application Load Balancer | Live ALB, TLS, public DNS |
| Shared Compose PostgreSQL | Amazon RDS for PostgreSQL | Live RDS, backups, Multi-AZ |
| `/ready` and honest DB failure | Target-group health / readiness | CloudWatch alarms, autoscaling |
| `DATABASE_URL` per instance | Task configuration and secrets | IAM, Secrets Manager |
| Instance identity in evidence | Task or container identity in logs | Centralised operational visibility |

Keep that correspondence conceptual. Do not introduce live AWS, credentials, paid services or emulation here.

Infrastructure required to demonstrate distribution: more than one API process, shared PostgreSQL, request distribution, and a way to observe actual participation.

Infrastructure that belongs later: AWS provisioning, managed load balancing, autoscaling, service discovery products, queues, workers.

The host development path can remain available as the single-instance engineering workflow. Formal verification can remain a one-shot container independent of Compose.

Initialisation is already a one-shot job. That remains the right ownership under multiple API instances. API processes should still not migrate or reset on start.

Each instance will open its own pool. A small local instance count stays within ordinary PostgreSQL connection limits. A pooler is not required for the demonstration.

---

## 9. Portfolio demonstration considerations

The booking journey can stay a booking journey. Distribution evidence belongs in the optional engineering evidence, derived from actual execution.

Meaningful evidence:

- The experiment issued independent reservation requests.
- Recorded handling-instance identities from those requests.
- Whether more than one instance participated in this run.
- Shared inventory before and after, from PostgreSQL.
- Allocation outcomes and reconciliation, as now.
- Recorded booking policy, as now.

Presentation should not become an infrastructure tutorial, topology diagram, or simulated traffic animation. If a run happened to land on one instance, evidence should say so.

Engineering evidence and visitor presentation stay distinct. Tests, instance logs and database inspection can carry more operational detail than the booking page.

---

## 10. Recommended bounded capability and rationale

**Recommendation, not acceptance.**

Demonstrate distributed execution as one bounded capability:

1. Run multiple identical API instances against the existing PostgreSQL service.
2. Extend existing nginx to distribute `/api` across those instances.
3. Turn experiment demand, including the interactive allocation, into independent HTTP reservation requests that traverse that distribution path.
4. Keep orchestration in the API instance that accepts the experiment, preserving standard concurrent admission and VIP-first sequencing.
5. Keep the allocator, schema meaning of inventory, and PostgreSQL authority unchanged.
6. Record actual handling-instance identity on reservation outcomes and surface it in engineering evidence.
7. Make demonstration experiment admission and reset safe across instances for the single demo event.
8. Keep the host path as single-instance development.
9. Leave AWS, queues, retries, idempotency, holds and payments deferred.

Rationale: this shows independently arriving requests, shared authority, cross-instance allocation and honest evidence, using infrastructure Reserve already has. It preserves accepted VIP meaning as orchestration. It avoids a second orchestrator service and a new load balancer.

The capability is larger than a packaging change because generated demand must cross HTTP, and because reset and reconciliation currently assume one process and exclusive event use.

---

## 11. Verification considerations

### Already established

- PostgreSQL allocation tests: all-or-nothing, invalid quantity, authoritative rejection, concurrent no-oversell, standard experiment, oversubscribed demand, VIP-first success, VIP rejection with competitors proceeding.
- Config guards and readiness schema checks.
- `npm run typecheck`.
- Accepted TLC pattern for the finite allocation model, last recorded in the formal-verification and infrastructure closeouts.
- Infrastructure closeout: Compose start, persistence, reset, readiness, test isolation, browser booking on one API instance.

Those results do not establish multi-instance execution, HTTP competitor arrival, or nginx distribution. This investigation did not rerun them. Docker was unavailable.

### Proportionate proof if the capability is later accepted

- Existing allocation and policy tests continue to pass.
- Independent HTTP reservation requests allocate through the same protocol.
- A distributed experiment records handling-instance identities from actual responses.
- Under competing demand, inventory does not oversell and reconciliation matches the accepted isolation rule.
- VIP-first sequencing still holds when competitors are HTTP requests.
- Standard runs still give the interactive request no orchestration preference.
- Reset or a second confirm cannot silently destroy an in-flight run, under the accepted admission rule.
- Stopping one instance fails or uncertainties only the work that instance held; remaining instances can still allocate.
- Readiness still reflects database and initialisation conditions.
- Host single-instance path still works.
- Correspondence review of the existing allocation model, without treating TLC success as distributed-implementation proof.
- Human use of the booking experience on the distributed Compose path.

Do not create those tests in this investigation.

---

## 12. Proposed scope and explicit deferrals

### In a later accepted capability, if humans choose the recommended direction

- Multiple local API instances
- nginx request distribution
- Shared PostgreSQL
- Independent HTTP reservation requests for experiment demand
- Actual instance-participation evidence
- Preserved allocator guarantees
- Preserved standard and VIP meanings
- Experiment and reset safety sufficient for honest demonstration
- Host single-instance path retained

### Explicitly deferred

- Live AWS deployment and AWS provisioning
- AWS emulation
- Durable messaging and workers
- Reservation holds and expiry
- Simulated payments
- Extended reservation lifecycle
- Automatic retries and idempotent reservation product behaviour
- Durable recovery of interrupted experiments
- Multi-tenant event administration
- AI-assisted travel insights
- Organiser-facing booking information
- New formal-verification model, unless later correspondence review finds the current claim no longer holds
- Educational work

---

## 13. Work classification

Likely depth: **Contractual**

Concurrency and shared state were already present. The new questions are process boundaries, request distribution, orchestration location, experiment isolation, and evidence contracts. Those create lasting capability and architectural choices. The work is not Local. It is not Assured: no production deployment, live secrets or external side effects.

Reusable accepted capabilities:

- Transactional allocator and PostgreSQL authority
- Standard and VIP policy meanings
- Booking experience and evidence presentation
- Reproducible Compose environment, nginx, one-shot initialisation, readiness
- Isolated test database
- Finite allocation model and claim boundary

New capability requiring acceptance: distributed application execution.

Possible new or clarified contracts, if accepted:

- Reservation requests may be processed by any ready API instance
- Experiment evidence may include actual handling-instance identity
- Demonstration admission and reset across instances
- nginx as local request distributor

Dependencies:

- HTTP reservation path must be able to represent experiment demand before orchestration can distribute it
- Instance identity must exist before participation evidence can be honest
- Isolation and reset rules must be accepted before reconciliation claims remain meaningful
- nginx distribution must be real before multi-instance claims are made

One bounded feature is feasible if isolation stays at “safe demonstration of one shared event.” Splitting “scale the API” from “send competing demand over HTTP” would allow a topology that never actually distributes the experiment.

---

## 14. Consequential human decisions and unresolved questions

Human judgement is required before architecture is locked or a plan is written.

1. **Accept or defer distributed execution** as the next capability.
2. **Orchestration location:** keep it in the accepting API instance, or introduce a separate orchestrator.
3. **Whether generated and interactive experiment allocations must become independent HTTP requests.** Recommendation: yes; otherwise competing demand remains single-process.
4. **VIP meaning:** preserve VIP-first orchestration, or consider a different distributed priority. Recommendation: preserve accepted sequencing.
5. **Isolation:** exclusive demo-event admission across instances, run-scoped evidence, per-experiment events, or another rule.
6. **Reset authority** while a distributed experiment is in flight.
7. **Whether nginx must avoid unready instances**, or whether honest request failure is enough.
8. **Demonstration instance count** and whether that count is fixed for the portfolio path.
9. **Host path:** remain single-instance, or also support multiple host processes.
10. **Evidence presentation:** how much instance participation the booking evidence should show.
11. **Formal verification:** correspondence reassessment only, or a new accepted verification capability. Recommendation: correspondence reassessment only, unless allocation writers change.
12. **Failure scope:** confirm that retries, idempotency and recovery remain deferred.

Unresolved until those decisions:

- Exact nginx upstream shape
- Exact instance-identity mechanism
- Whether `POST /reservations` is extended or a dedicated experiment-reservation contract is added
- Whether rejected experiment requests remain memory-only

---

## Classification

Likely depth: **Contractual**

## Options

Listed in sections 3, 4 and 5. Not chosen.

## Non-decisions

This investigation does **not** lock:

- Instance count
- nginx versus another distributor
- Orchestrator placement
- Isolation design
- VIP redefinition
- Schema or API changes
- Formal-verification claim changes
- AWS topology
- Implementation sequencing

It does not authorise implementation, architecture updates, or planning.

## Conclusion

**Decide**

Human judgement is required before `architect`, `plan` or `implement`.

The repository currently demonstrates genuine concurrent allocation inside one API process. Generated competing requests do not cross HTTP. nginx proxies to one API. PostgreSQL row locking can already coordinate allocation across processes, but experiment orchestration, VIP sequencing, reconciliation and reset are still single-process and single-event assumptions.

A bounded local demonstration is feasible without new infrastructure products, provided competing requests become independently arriving HTTP allocations, distribution is real, instance evidence is observed rather than simulated, and experiment isolation is made explicit.

Next: human decision on the questions in section 14, then `architect` if the capability is accepted. Do not plan or implement from this investigation alone.
