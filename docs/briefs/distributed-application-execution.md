Work: distributed-application-execution
Status: accepted
Related: docs/architecture/system-model.md, docs/investigations/distributed-application-execution.md, docs/briefs/reserve.md, docs/briefs/vip-booking.md, docs/briefs/reproducible-application-infrastructure.md
Supersedes: none

## Intent

Demonstrate genuine distributed reservation execution: independently arriving HTTP reservation requests processed across two API instances, with shared PostgreSQL inventory authority and honest evidence of actual instance participation.

Scaling API containers without distributing experiment reservation requests is insufficient.

This capability preserves the existing transactional allocator, standard and VIP policy meanings, booking journey, local-first operation, host development path, test isolation and formal verification claim boundary.

## Users

- Primary: the engineer developing and demonstrating Reserve.
- Secondary: a technical portfolio visitor who experiences the booking journey and may inspect engineering evidence.

Not a commercial multi-tenant ticketing platform. Not an infrastructure tutorial.

## Success

When this capability works:

1. The reproducible Compose path runs two identical API instances against the existing PostgreSQL service.
2. Existing nginx passively distributes `/api` requests across the configured API instances. It does not claim readiness-aware routing.
3. Confirming a booking causes personal and generated experiment allocations to execute as independent HTTP reservation requests.
4. Those Compose-path requests traverse the actual nginx distribution path.
5. PostgreSQL remains the sole inventory authority; every instance uses the existing allocator protocol.
6. Standard and VIP policy meanings remain intact, including honest VIP behaviour when the personal request outcome is uncertain.
7. Exclusive demonstration admission is atomic. Overlapping experiments, ordinary reset, and unrelated reservation writes cannot invalidate an admitted or interrupted run through a check-then-act race.
8. Interrupted or uncertain experiments remain protected until an explicit human restoration procedure completes.
9. Optional engineering evidence reports actual independent requests, actual participating process identities, allocation outcomes, recorded policy, and reconciliation. Uncertain requests are not attributed to an instance without execution evidence.
10. The single-instance host development path remains available. Host-path experiments issue independent HTTP reservation requests to the single host API and use the same reservation and admission contracts.
11. Existing allocation guarantees, uncertain-outcome honesty, no automatic reservation replay, test isolation and formal verification independence remain in force.

## Core flow

1. Start the distributed Compose environment, or the retained single-instance host path.
2. Complete the existing three-stage booking journey.
3. Confirm booking conditions. The accepting API instance atomically acquires demonstration admission, constructs the experiment, and issues independent HTTP reservation requests under that run’s orchestration authority.
4. On the Compose path, nginx passively distributes those reservation requests across the configured API instances. An alive but unready instance may still receive a request; that request then fails honestly if the instance cannot fulfil it.
5. Each handling instance validates orchestration authority and current admission, allocates through the existing transactional allocator, and reports its actual process-lifetime identity.
6. The orchestrator interprets authoritative outcomes, preserves VIP sequencing, and reconciles against PostgreSQL.
7. The visitor sees the personal outcome and wider results. Optional evidence shows actual instance participation for that run.
8. Start another experience only when admission is idle. If the demonstration is interrupted or blocked, ordinary reset is refused until explicit human restoration completes.

## UX shape

Keep the existing booking journey. Infrastructure evidence stays secondary and concise, inside the existing optional engineering evidence.

Do not add an infrastructure tutorial, animated topology, or monitoring dashboard.

If a completed run was processed by only one instance, evidence says so. Do not simulate distribution.

If a demonstration is interrupted or blocked, report that honestly. Do not present an uncertain personal VIP outcome as refusal or confirmed completion.

Ordinary “Start another experience” remains an ordinary reset and is refused while admission is not idle.

## Scope

Accepted architectural direction:

- Two identical API instances as the initial distributed demonstration topology
- Independent HTTP reservation requests for personal and generated experiment demand
- nginx passive request distribution; no additional load-balancing product; no claim of active readiness-aware routing
- Shared PostgreSQL inventory and the existing allocator as sole application reservation writer
- Experiment orchestration retained in the API instance that accepts the experiment request
- Durable PostgreSQL admission state: `idle`, `admitted`, `blocked`
- Bounded experiment-reservation endpoint distinct from the existing direct reservation endpoint
- Compose-path experiment reservation requests traversing nginx
- Host-path experiments issuing independent HTTP reservation requests to the single host API
- Explicit human restoration following interrupted or uncertain experiments
- Single demonstration event retained
- Honest instance-participation evidence
- Existing booking journey, standard and VIP meanings, one-shot initialisation, provenance, test isolation and formal verification claim boundary retained

Out:

- Live AWS infrastructure or AWS emulation
- Another load balancer, service mesh, or separate orchestration service
- Autoscaling or configurable cluster management
- Durable queues and workers
- Automatic reservation retries
- Idempotent reservation product behaviour
- Durable experiment recovery
- Automatic crash detection or distributed leases
- Reservation holds, expiry, simulated payments, extended lifecycle
- Multi-tenant event administration
- Production authentication or access-control infrastructure
- AI-assisted travel insights
- Organiser-facing booking information
- New formal verification capabilities unless separately accepted
- Educational work
- Methodology document changes

## Open questions

None. The refined architectural contracts are accepted and implemented. Closeout is recorded in `docs/closeouts/distributed-application-execution.md`.
