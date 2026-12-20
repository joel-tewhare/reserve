Work: reproducible-application-infrastructure
Status: accepted
Related: docs/architecture/system-model.md, docs/investigations/reproducible-application-infrastructure.md, docs/briefs/reserve.md, docs/direction/reserve.md
Supersedes: none

## Intent

Make Reserve a self-contained, locally reproducible application environment that another developer can start, operate and verify, while preserving the existing reservation system and leaving a usable foundation for later distributed execution.

This capability substitutes infrastructure packaging and local orchestration. It does not change reservation behaviour.

## Users

- Primary: the engineer developing and demonstrating Reserve.
- Secondary: a technical reviewer who needs to clone the repository, start the environment, use the booking experience, and inspect verification evidence.

## Success

When this capability works:

1. A reviewer can start a containerised frontend, API and PostgreSQL environment without relying on a host Node install for that path.
2. The booking experience remains usable, and a reservation experiment still runs against PostgreSQL.
3. Ordinary start, restart and initialisation preserve committed reservation and experiment data.
4. Demonstration reset remains explicit.
5. Ordinary implementation testing does not erase demonstration reservations or experiment evidence.
6. The host development, test and formal-verification paths remain available.
7. Documented configuration actually configures the relevant processes.
8. Liveness and readiness are distinguishable, and readiness reflects database and initialisation conditions.
9. No live cloud account, paid service or external credential is required.

## Core flow

1. Clone the repository.
2. Start the accepted local environment.
3. Open the booking experience.
4. Run a reservation experiment.
5. Stop and restart without losing committed demonstration data.
6. Reset demonstration data only by an explicit action.
7. Run implementation tests against the isolated test database.
8. Run selective formal verification independently of both databases.

## UX shape

The booking experience stays as it is. This capability changes how the environment is started and operated, not the visitor journey.

## Scope

Accepted:

- Separate frontend, API and PostgreSQL services orchestrated locally with Docker Compose
- Production-oriented application images for the reproducible path
- Host-based development workflow retained as a first-class engineering path
- Official nginx stable serving the built frontend and reverse-proxying `/api` to the single API service
- Node 24 LTS as the host and application runtime
- Official PostgreSQL 16, with no major-version upgrade
- Dedicated one-shot database initialisation, separate from PostgreSQL readiness, API runtime execution and explicit demonstration reset
- Isolated implementation-test database on the same PostgreSQL service
- Liveness retained on the existing health endpoint; readiness reflecting database and initialisation conditions
- Official Docker Hub images, explicit versions, multi-architecture digest pinning, and recorded provenance
- Locked dependency installation with `npm ci`
- Host PostgreSQL access retained where the engineering workflow needs it, published on the host loopback interface only
- Documented configuration that actually configures the relevant processes
- Honest configuration and dependency failures
- Persistence across ordinary startup and restart
- Independent formal verification
- Local-first execution with no live cloud services or external credentials
- Removal of the unused Express production static-serving path so nginx is the only production UI runtime

Out:

- Multiple API instances, load balancing, or distributed execution
- AWS services, infrastructure as code, or live deployment
- Asynchronous workers or messaging
- Additional reservation lifecycle capabilities
- Expanding the frontend reverse proxy into distributed execution infrastructure
- A second PostgreSQL service
- A PostgreSQL major-version upgrade
- Changing allocation, VIP policy, experiment semantics or formal-verification claims
- Containerising development watch processes as the reproducible path
- Unrelated application dependency upgrades

## Open questions

None.
