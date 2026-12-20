Work: reproducible-application-infrastructure
Status: accepted
Related: docs/briefs/reproducible-application-infrastructure.md, docs/architecture/system-model.md, docs/investigations/reproducible-application-infrastructure.md
Supersedes: none

The UI four-pass split does not apply. There is no booking-surface change. This contract realises the accepted local infrastructure capability without changing reservation behaviour.

## Objective

Make Reserve startable, operable and verifiable as a self-contained local environment, while retaining the host engineering path and preserving existing reservation, evidence and formal-verification guarantees.

## Governing capabilities

From `docs/architecture/system-model.md`:

- Reproducible application infrastructure
- Event inventory, reservation allocation, concurrent demand, outcome inspection and selective formal verification remain unchanged in behaviour

## Scope

In:

- Node 24 LTS as the declared host and application runtime
- Official nginx stable, Node 24 Debian slim, and PostgreSQL 16 images, digest-pinned after verified multi-architecture inspection
- Production-oriented API and web images, plus a one-shot initialisation responsibility
- Compose orchestration of `web`, `api`, `db` and initialisation
- Shared initialise and reset operations for host and container paths
- API startup that no longer migrates or seeds
- Explicit configuration loading, with no silent database fallback
- Loopback-only host publication of PostgreSQL
- Separate liveness and readiness
- Isolated implementation-test database on the same PostgreSQL service
- Removal of the Express production static-serving path
- Documentation of the reproducible path, host path, reset, tests and formal verification
- Recorded image provenance

Out:

- Multiple API instances, load balancing, or distributed execution
- AWS services, infrastructure as code, or live deployment
- Asynchronous workers or messaging
- Additional reservation lifecycle capabilities
- A second PostgreSQL service
- A PostgreSQL major-version upgrade
- Allocator, VIP, experiment-limit or booking-journey changes
- Formal-verification mechanism or claim changes
- Containerised watch-mode development as the reproducible path
- Unrelated dependency upgrades
- CI

## Preserve

- PostgreSQL remains reservation and inventory truth
- Transactional allocation and event-row locking
- Existing reservation writer responsibilities
- VIP policy semantics
- Historical experiment evidence
- Explicit reset behaviour
- Persistence across ordinary startup and restart
- Independent selective formal verification
- Local-first execution without external credentials or live cloud services
- Formal model assumptions, unless a later change actually alters transaction boundaries, locking, writers, rollback or capacity

## External seams not crossed

No live AWS APIs, cloud accounts, paid services, external credentials or production infrastructure.

Image builds may pull the accepted official base images. Those pulls are local toolchain fetches, not application runtime calls.

## Implementation contract

Ordinary implementation-level choices stay inside this contract. Architecture is already accepted.

1. **Runtime and images.** Declare Node 24. Keep the current lockfile. Build production-oriented API and web images. Pin official images by verified multi-architecture index digest. Record source, version, digest and supported architectures. If `linux/arm64` or `linux/amd64` is absent, stop. Distinguish availability from the architecture actually executed.
2. **Initialisation and API runtime.** Extract shared initialise and reset operations. Initialise after PostgreSQL readiness. Seed by upsert only. Start the API only after successful initialisation. API startup must not migrate, seed or reset. Initialisation failure must prevent readiness.
3. **Configuration and networking.** Host processes must load the documented environment. Container processes receive Compose configuration. Missing or invalid required configuration fails honestly. Remove the silent `DATABASE_URL` fallback. Publish PostgreSQL on host loopback only. The web container proxies `/api` to the single `api` service.
4. **Readiness.** Keep `/api/v1/health` as liveness. Add readiness that checks database reachability and completed initialisation. Process availability alone is not readiness.
5. **Test isolation.** Create a separate logical test database on the same PostgreSQL service. Tests use explicit test configuration, may initialise and reset only that database, and must refuse the demonstration database. Tests continue to use the same schema and allocation implementation.
6. **Host path and documentation.** Retain host Vite and API development against loopback PostgreSQL. Document clone, start, booking, experiment, stop, restart, explicit reset, tests and formal verification. Do not keep Express static serving as a competing production UI path.

## Acceptance

- A reviewer can start the Compose environment and open the booking experience without a host Node install for that path
- Frontend, API and PostgreSQL communicate on the accepted paths
- Initialisation migrates and seeds without deleting committed reservations or experiment runs
- Restart preserves committed demonstration data
- Explicit reset restores known demonstration conditions
- Readiness fails honestly when PostgreSQL or initialisation is unavailable
- `npm test` does not erase demonstration reservations or experiment evidence
- Host development, `npm test`, `npm run typecheck` and `npm run verify:allocation` remain available
- nginx is the only production UI runtime
- Allocation, VIP and evidence behaviour remain unchanged
- Formal verification remains independent and unchanged

## Proof

Architecture and planning did not execute the stack. Docker was not running. Image digests were not inspected locally. Live startup, networking and persistence remain unverified. PostgreSQL-backed tests were not run on Node 24.

Required after implementation:

- Record verified image digests and the architecture actually executed
- Start the Compose environment from a clean documented path
- Confirm booking UI load, API readiness and a reservation experiment
- Restart services and confirm committed data survives
- Explicitly reset and confirm known demonstration conditions
- Stop PostgreSQL or start without it and confirm honest failure
- Run `npm test` against the isolated test database and confirm demonstration data is unchanged
- Run `npm run typecheck` on Node 24
- Run `npm run verify:allocation` and confirm the TLC container is gone afterwards
- Confirm the host development path still starts against loopback PostgreSQL
- Verify preservation of existing demonstration data across the transition from the current infrastructure to the new infrastructure, not only across subsequent restarts. Confirm Compose volume identity is preserved and that initialisation does not replace, abandon or reset existing persistent storage
- Negative test-database configuration checks: correct test configuration permits implementation testing; missing required test configuration prevents destructive test execution; configuration targeting the demonstration database is refused before destructive operations; running implementation tests does not alter existing demonstration reservation or experiment records. Use actual persisted demonstration evidence
- Where the API remains running, establish that liveness can remain available while readiness fails during database unavailability. After PostgreSQL becomes available again and required initialisation conditions hold, verify that readiness reflects the recovered operating conditions. Do not add broader automated recovery infrastructure
- Execute initialisation again after a completed reservation experiment and confirm committed reservations and experiment records are preserved

A successful Compose start is not a reservation-correctness proof. Existing implementation tests and formal verification remain the assurance mechanisms for those claims.

Node 24 compatibility already established on this machine, without PostgreSQL: `npm run typecheck`, `shared/experiment-config.test.ts`, `tsx`, `node --env-file`, `vite build` and the server bundle. That is not evidence of container execution or allocation-test success.

## Stop / return

Stop and return to `investigate` or `architect` if:

- Node 24 PostgreSQL tests or runtime execution reveal a material incompatibility
- Image inspection cannot confirm both required architectures
- Implementation would require a second PostgreSQL service, a database major-version upgrade, or unrelated dependency upgrades
- Startup or initialisation would reset demonstration data
- Tests cannot be prevented from using the demonstration database
- nginx would need to become a load balancer or multi-upstream proxy
- Allocation, VIP, evidence or formal-verification guarantees would change
- An external credential, cloud service or live deployment boundary would be crossed
