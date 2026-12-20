Work: reproducible-application-infrastructure
Status: draft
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
5. The host development, test and formal-verification paths remain available.
6. Documented configuration actually configures the relevant processes.
7. Liveness and readiness are distinguishable.
8. No live cloud account, paid service or external credential is required.

## Core flow

1. Clone the repository.
2. Start the accepted local environment.
3. Open the booking experience.
4. Run a reservation experiment.
5. Stop and restart without losing committed demonstration data.
6. Reset demonstration data only by an explicit action.
7. Run implementation tests and selective formal verification through their engineering commands.

## UX shape

The booking experience stays as it is. This capability changes how the environment is started and operated, not the visitor journey.

## Scope

In, as accepted direction:

- Separate frontend, API and PostgreSQL services orchestrated locally with Docker Compose
- Production-oriented application images for the reproducible path
- Host-based development workflow retained as a first-class engineering path
- Liveness retained on the existing health endpoint; readiness reflecting database and initialisation conditions
- Runtime versioning, locked dependency installation, image pinning and provenance
- Host PostgreSQL access retained where the engineering workflow needs it, published on the host loopback interface only
- Documented configuration that actually configures the relevant processes
- Local-first execution with no live cloud services or external credentials

Proposed, pending human acceptance:

- Dedicated one-shot database initialisation, separate from API startup and from explicit reset
- Isolated implementation-test database so ordinary `npm test` does not erase demonstration evidence

Out:

- Multiple API instances, load balancing, or distributed execution
- AWS services, infrastructure as code, or live deployment
- Asynchronous workers or messaging
- Additional reservation lifecycle capabilities
- Expanding the frontend reverse proxy into distributed execution infrastructure
- Changing allocation, VIP policy, experiment semantics or formal-verification claims
- Containerising development watch processes as the reproducible path

## Open questions

1. Accept dedicated one-shot database initialisation for this capability?
2. Include isolated implementation-test database ownership in this capability, or defer it?
3. Accept the proposed web runtime and Node 22 pin as the realisation of production-oriented images and runtime versioning?
