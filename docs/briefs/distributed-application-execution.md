Work: distributed-application-execution
Status: draft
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
2. Existing nginx distributes `/api` requests across those instances.
3. Confirming a booking causes personal and generated experiment allocations to execute as independent HTTP reservation requests.
4. Those requests traverse the actual nginx distribution path.
5. PostgreSQL remains the sole inventory authority; every instance uses the existing allocator protocol.
6. Standard and VIP policy meanings remain intact, including honest VIP behaviour when the personal request outcome is uncertain.
7. Exclusive demonstration admission prevents overlapping experiments, conflicting reset, and unrelated reservation writes from invalidating an active run.
8. Optional engineering evidence reports actual independent requests, actual participating instances, allocation outcomes, recorded policy, and reconciliation.
9. The single-instance host development path remains available and uses the same reservation and admission contracts.
10. Existing allocation guarantees, uncertain-outcome honesty, test isolation and formal verification independence remain in force.

## Core flow

1. Start the distributed Compose environment, or the retained single-instance host path.
2. Complete the existing three-stage booking journey.
3. Confirm booking conditions. The accepting API instance admits the demonstration, constructs the experiment, and issues independent HTTP reservation requests.
4. nginx distributes those reservation requests across ready-or-alive API instances according to the accepted distribution contract.
5. Each handling instance allocates through the existing transactional allocator and reports its actual instance identity.
6. The orchestrator interprets authoritative outcomes, preserves VIP sequencing, and reconciles against PostgreSQL.
7. The visitor sees the personal outcome and wider results. Optional evidence shows actual instance participation for that run.
8. Start another experience only when demonstration admission can be safely restored.

## UX shape

Keep the existing booking journey. Infrastructure evidence stays secondary and concise, inside the existing optional engineering evidence.

Do not add an infrastructure tutorial, animated topology, or monitoring dashboard.

If a completed run was processed by only one instance, evidence says so. Do not simulate distribution.

If a demonstration is interrupted or blocked, report that honestly. Do not present an uncertain personal VIP outcome as refusal or confirmed completion.

## Scope

Accepted human direction, pending architecture acceptance:

- Two identical API instances as the initial distributed demonstration topology
- Independent HTTP reservation requests for personal and generated experiment demand
- nginx request distribution; no additional load-balancing product
- Shared PostgreSQL inventory and the existing allocator as sole application reservation writer
- Experiment orchestration retained in the API instance that accepts the experiment request
- Exclusive demonstration admission coordinated through PostgreSQL
- Single demonstration event retained
- Honest instance-participation evidence
- Existing host path, one-shot initialisation, provenance, test isolation and formal verification retained

Out:

- Live AWS infrastructure or AWS emulation
- Another load balancer, service mesh, or separate orchestration service
- Autoscaling or configurable cluster management
- Durable queues and workers
- Automatic reservation retries
- Idempotent reservation product behaviour
- Durable experiment recovery
- Reservation holds, expiry, simulated payments, extended lifecycle
- Multi-tenant event administration
- Production authentication or access control
- AI-assisted travel insights
- Organiser-facing booking information
- New formal verification capabilities unless separately accepted
- Educational work
- Methodology document changes

## Open questions

These remain for architecture acceptance:

1. Durable PostgreSQL admission record as the shared coordination mechanism.
2. Bounded experiment-reservation HTTP endpoint, distinct from the existing direct reservation endpoint.
3. nginx passive upstream failure detection without claiming active readiness-aware routing.
4. Blocked-admission restoration requiring explicit human reset after outstanding API work has stopped.
5. Host-path experiment orchestration issuing HTTP reservation requests to the single host API.
