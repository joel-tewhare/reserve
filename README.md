# Reserve

Local-first, AWS-oriented engineering portfolio project: concurrent allocation of finite ticket inventory, demonstrated through an Engineering Console that combines a realistic reservation journey with inspectable PostgreSQL-backed evidence.

## Reproducible start

Requires Docker. A host Node install is not required for this path.

```bash
docker compose up --build --wait
```

- Booking experience: http://127.0.0.1:8080
- Compose API liveness and readiness are checked inside each API container. nginx is the Compose HTTP entry and passively distributes `/api` to `api-1` and `api-2`.

Stop without deleting demonstration data:

```bash
docker compose down
```

Restart with the same command as the first start. Ordinary restart preserves committed reservations, experiment records and demonstration admission.

Explicit demonstration reset, after the environment is running and admission is idle:

```bash
docker compose run --rm --no-deps api-1 node dist/reset-db.js
```

Reset restores known demonstration conditions. Initialisation does not. Ordinary reset is refused while admission is `admitted` or `blocked`.

### Exceptional restoration

Use this only when demonstration admission is `admitted` or `blocked`.

1. Stop every allocating API process. For Compose:

```bash
docker compose stop api-1 api-2
```

2. Do not restart those API processes during restoration. Observing no other database sessions is a point-in-time check, not a permanent exclusion guarantee.

3. Run restoration:

```bash
docker compose run --rm --no-deps api-1 node dist/restore-db.js
```

4. Inspect the reported result. A confirmed rollback is a failure. An interrupted commit is uncertain until persistent admission and demonstration state have been established. Do not resume ordinary operation from an uncertain restoration report.

5. Restart the API processes only after restoration is confirmed idle:

```bash
docker compose up --wait api-1 api-2 web
```

Restoration resets demonstration rows. It does not delete the PostgreSQL volume.

## Host development

Requires Node 24 and Docker.

```bash
cp .env.example .env
npm ci
npm run db:up
npm run db:init
npm run dev
```

- Booking experience / client: http://localhost:5173
- API: http://localhost:3000

Host processes load `.env` through Node’s `--env-file`. `DATABASE_URL`, `PORT`, `SERVICE_IDENTITY` and `RESERVATION_HTTP_BASE` are required. There is no silent database fallback.

Host-path experiments issue independent HTTP reservation requests to the single host API.

Explicit host reset:

```bash
npm run db:reset
```

Host exceptional restoration, after stopping the host API:

```bash
npm run db:restore
```

## What this environment demonstrates

- Staged ticket booking journey (choose event → booking conditions → outcome), with optional engineering evidence
- Immediate-final, all-or-nothing ticket allocation
- Genuine competing reservation requests under constrained concurrent demand
- Independent HTTP reservation execution for personal and generated experiment demand
- Two Compose API instances sharing PostgreSQL inventory, with nginx passive distribution
- Oversubscribed demand (ticket demand may exceed available inventory); scarcity is resolved by allocation, not by blocking the experiment
- Optional VIP booking policy (VIP-first orchestration); standard booking remains non-preferential
- Exclusive demonstration admission and honest incomplete or blocked outcomes
- Reconciliation of successful reservation counts, allocated ticket quantities, and remaining inventory against PostgreSQL
- Honest uncertain/transport outcomes (not equated with authoritative allocation failure)

Experiment resource limits (independent of inventory): personal tickets ≤ 10, competing requests ≤ 250, concurrency ≤ 25, total requests ≤ 260.

## Proof

```bash
npm run db:up
npm test
npm run typecheck
```

`npm test` uses `TEST_DATABASE_URL` and the isolated `reserve_test` database. It refuses missing test configuration and refuses to target the demonstration database.

## Formal allocation check

`npm run verify:allocation` checks a finite TLA+ model in a one-shot container. It does not start the application or the PostgreSQL tests. The model result, the implementation tests, and the assumptions that connect them are stated separately in `verification/allocation/ASSUMPTIONS.md`.

## Documentation

- Development direction / portfolio roadmap: `docs/direction/reserve.md`
- Product brief: `docs/briefs/reserve.md`
- System model: `docs/architecture/system-model.md`
- Runtime image provenance: `docs/architecture/runtime-provenance.md`
- MVP plan: `docs/plans/reserve-mvp.md`

## Out of scope

Temporary holds, payments, messaging workers, retries, idempotency, durable recovery, production authentication, AWS service integration/deployment, and the full static portfolio preview. AWS-oriented architecture remains directional intent; this environment does not claim verified AWS deployment.
