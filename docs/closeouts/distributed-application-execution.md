Work: distributed-application-execution
Status: complete
Related: docs/plans/distributed-application-execution.md, docs/architecture/system-model.md, docs/briefs/distributed-application-execution.md
Supersedes: none

## Shipped

Reserve now runs two identical Compose API instances against shared PostgreSQL. Confirming a booking acquires exclusive demonstration admission, then issues personal and generated allocations as independent HTTP reservation requests. On the Compose path those requests go to `http://web/api/v1` and nginx passively distributes them to `api-1` and `api-2`. The host path issues the same HTTP requests to the single host API.

Production reservation writes lock the demonstration admission row, re-validate admission, then call the existing `allocateWithClient` protocol. Direct reservations require idle admission. Experiment reservations require admitted state, a matching capability hash, and the current run. Ordinary reset is refused unless admission is idle. Interrupted or uncertain runs remain `admitted` or `blocked` until explicit restoration.

No new application dependency was added. Orchestrator requests use Node `fetch` with no retry.

## Not touched

Allocator decision protocol, TLA+ model and claim boundary, AWS, retries, idempotency, durable recovery, leases, production authentication, holds, payments, and educational work.

## Invariants

PostgreSQL remains inventory authority. Allocation remains all-or-nothing under the event-row lock. Standard remains non-preferential. VIP remains orchestrated first access, and an uncertain personal VIP outcome does not release competitors. Uncertain outcomes are not treated as authoritative failures. Ordinary startup, restart and initialisation do not reset demonstration data or clear admitted/blocked admission. Implementation tests use `reserve_test` only.

## Transaction and lock boundaries

- Admission acquisition, reset-at-start, ordinary reset, release, block and restoration take `FOR UPDATE` on `demo_admission`.
- Direct and experiment reservation allocations take `FOR SHARE` on admission, then `allocateWithClient` takes `FOR UPDATE` on the event row.
- Lock order is admission, then event.
- Admission is not held across the whole experiment. It remains `admitted` until authoritative outcomes and reconciliation succeed, or becomes `blocked`.

## Deviations

- Test setup restores only `reserve_test` through `restoreTestDatabase()`. Production ordinary reset has no bypass flag.
- Completed-run release requires this run’s reservation quantity to match reported allocations. Event-wide balances are required when reset-at-start ran. `reset: false` is a supported API condition; the booking UI always requests reset. A no-reset run must account for existing reservations and ticket quantities together with this run before admission is released.
- Compose blocked-state restoration used an operator-established `blocked` row after a VIP interruption left admission `admitted`. Implementation tests restored a blocked row created through the admission transition on `reserve_test`.
- A live Compose restoration commit interruption was not induced. Implementation tests interrupted restoration before commit and observed admission remaining `admitted`.

## Proof

Implementation tests, formal model evidence and correspondence review are distinct.

### Implementation tests

`npm test` on Node `v24.24.0`: 8 files, 43 tests passed, against `reserve_test`.

Covered allocator and policy regressions, HTTP experiment execution, concurrent admission acquisition, concurrent ordinary reset against admission, concurrent direct reservation against admission, a waiting direct reservation that cannot commit after admission is acquired, delayed requests after release, admission held through a running experiment, VIP uncertainty blocking without competitor issuance, initialisation preserving admitted state and capacity, liveness/readiness including admitted readiness, nginx configuration without `non_idempotent`, Node `fetch` accepting one POST and not replaying it after the response is dropped, restoration refusal while sessions remain, restoration from admitted and blocked test states, and restoration interruption before commit.

`npm run typecheck` passed.

Test isolation: missing `TEST_DATABASE_URL` exited 1; `TEST_DATABASE_URL` targeting `reserve` exited 1. After tests, demonstration experiment `01d350b7-18b2-4fd8-9406-44ef7990e945` and 21 reservations, including `0012a720-678c-4799-bb97-693616095508`, were unchanged.

### Compose and host evidence

Before Compose replacement, the demonstration database held those same 21 reservations and experiment id, with no admission table. After `npm run db:init` and `docker compose up --build --wait`, the same reservation count, experiment id and personal reservation id remained. Admission was `idle`.

Compose ordinary reset then restored 0 reservations. A standard nginx booking `666ab105-18dc-46ac-ac6b-49052e96c73d` returned process identities `api-1:0c5ad8db-3813-4039-9564-6f2a63ef6d37` and `api-2:6ecb47f1-5708-4e2b-baae-fcdebbfc4939`. An oversubscribed run `8a9d6af0-385f-4da2-b33c-0f5bcaeb8c0d` allocated 100, rejected 51, and reconciled. VIP run `88f7a143-ef91-4ae0-b89f-ae4b1994a8f2` allocated the personal 10 first and filled remaining inventory.

Killing `api-1` and `api-2` during a run left admission `admitted`, 9 reservations and 1 run. Restart and initialisation preserved that admitted state. Ordinary reset and a new experiment returned 409. Restoration while APIs were running was refused because other sessions remained. After stopping APIs, restoration reported idle known conditions.

A later VIP interruption left admission `admitted`. After restoration, a `blocked` row was established and ordinary reset returned 409. Restoration from that blocked state returned idle. Restoration from idle was refused.

Host-path run `73e5209a-5382-4c64-85e8-4719b38099ee` used independent HTTP requests and reported only `host-api:5d8016fe-3e84-49f2-9487-5cc6dde7238e`.

Browser booking on `http://127.0.0.1:8080` completed run `9baa7465-c7c3-40e7-9357-ce2496fea0e3`: personal allocated, 41 requests, 41 tickets, 59 remaining, `balances=true`, `noOversell=true`. Evidence showed independent HTTP requests and both `api-1:852cc821-18fa-424a-bcb9-7e67a681537a` and `api-2:6c717666-818c-4add-b2f0-95fb7f3cf463`. Start another experience reset to 100 available.

Participation evidence is returned process identity, not a claim of simultaneous execution.

After an interrupted run left admission `blocked`, the surviving `api-2` process answered a later experiment-reservation request with HTTP 403 `admission_refused` and did not allocate. The demonstration was then restored to idle, with no reservations. That observation shows the surviving instance refused one request after admission was already blocked. It does not show the other instance actively processing outstanding requests at the moment the orchestrator died.

nginx no-replay is configuration evidence: the running configuration has the two-instance upstream and does not enable `non_idempotent` or a custom `proxy_next_upstream`. A directly observed interrupted, potentially committed reservation POST through nginx was not obtained.

### Restoration procedure

1. Stop allocating API processes.
2. Do not restart them during restoration. The session check is point-in-time only.
3. Run `docker compose run --rm --no-deps api-1 node dist/restore-db.js` or `npm run db:restore`.
4. Treat confirmed unsuccessful restoration and uncertain restoration as distinct. Resume ordinary operation only after persistent idle demonstration state is established.
5. Restart API processes.

### Formal verification

`npm run verify:allocation` exited 0 with the expected TLC pattern: uncoordinated `InvCapacity` violation, uncoordinated exhaustive success without `InvCapacity`, protected safety success, and the three required witnesses. The TLA+ model was not changed.

Final `npm run verify:allocation` exited 0 with the expected TLC pattern. The TLA+ model was not changed.

Correspondence remains valid after the reconciliation correction. That correction changes how the orchestrator decides whether a completed run may release admission. It does not change `allocateWithClient`, the event-row lock, rollback, or refusal. Production inserts still go only through `allocateWithClient`. HTTP paths add an admission lock before that event-row lock in the same transaction. Reset is refused while admission is not idle, supporting constant capacity during an admitted run. HTTP, nginx, admission, orchestration and VIP remain outside the model. TLC success is not proof of distributed implementation.

## Remaining limitations

- nginx no-replay behaviour is supported by configuration evidence, not a directly observed interrupted potentially committed POST test.
- The exact orchestrator-death scenario, with another instance actively processing outstanding requests, was not cleanly demonstrated.
- Live restoration commit uncertainty was not induced. Confirmed pre-commit interruption was observed, and uncertain commit handling is implemented.
- Duplicate valid requests during one admission remain possible.
- Existing development-tool dependency advisories remain unresolved. The prior infrastructure closeout recorded 7 findings on the full install, 4 critical and 3 moderate, all in development tooling, with none in `npm audit --omit=dev`. This capability did not change `package-lock.json` or treat those findings as resolved.
- Human host booking UI verification remains outstanding.
- nginx distribution is passive. A short run is not guaranteed to hit both instances.
- Restoration’s session check is point-in-time and can race with a later reconnect.
- AWS, retries, idempotency, durable recovery and production authentication remain deferred.

## Architecture

The living system model now describes demonstrated distributed execution rather than proposed behaviour.

## Git

Branch `feat/distributed-application-execution`, created from `f7a8a6d` on synchronised `main`. Implementation is committed. Accepted closeout-review corrections are included with this record. Demonstration admission was idle after the final checks: no run association and no capability hash. `package-lock.json` and `docs/architecture/runtime-provenance.md` are unchanged from `main`.
