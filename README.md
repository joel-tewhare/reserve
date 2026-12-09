# Reserve

Local-first, AWS-oriented engineering portfolio project: concurrent allocation of finite ticket inventory, demonstrated through an Engineering Console that combines a realistic reservation journey with inspectable PostgreSQL-backed evidence.

## Quick start

```bash
cp .env.example .env
npm install
npm run db:up
npm run db:reset
npm run dev
```

- Booking experience / client: http://localhost:5173
- API: http://localhost:3000

Requires Docker for local PostgreSQL.

## What v1 demonstrates

- Staged ticket booking journey (choose event → booking conditions → outcome), with optional engineering evidence
- Immediate-final, all-or-nothing ticket allocation
- Genuine competing reservation requests under constrained concurrent demand
- Oversubscribed demand (ticket demand may exceed available inventory); scarcity is resolved by allocation, not by blocking the experiment
- Optional VIP booking policy (VIP-first orchestration); standard booking remains non-preferential
- No preferential treatment under the standard booking policy
- Reconciliation of successful reservation counts, allocated ticket quantities, and remaining inventory against PostgreSQL
- Honest uncertain/transport outcomes (not equated with authoritative allocation failure)

Experiment resource limits (independent of inventory): personal tickets ≤ 10, competing requests ≤ 250, concurrency ≤ 25, total requests ≤ 260.

## Proof

```bash
npm run db:up
npm test
npm run typecheck
```

## Formal allocation check

`npm run verify:allocation` checks a finite TLA+ model in a one-shot container. It does not start the application or the PostgreSQL tests. The model result, the implementation tests, and the assumptions that connect them are stated separately in `verification/allocation/ASSUMPTIONS.md`.

## Documentation

- Development direction / portfolio roadmap: `docs/direction/reserve.md`
- Product brief: `docs/briefs/reserve.md`
- System model: `docs/architecture/system-model.md`
- MVP plan: `docs/plans/reserve-mvp.md`

## Out of scope for v1

Temporary holds, payments, messaging workers, multi-instance distribution, AWS service integration/deployment, and the full static portfolio preview. AWS-oriented architecture remains directional intent; this environment does not claim verified AWS deployment.
