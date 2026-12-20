Work: reproducible-application-infrastructure
Status: complete
Related: docs/plans/reproducible-application-infrastructure.md, docs/architecture/system-model.md, docs/architecture/runtime-provenance.md
Supersedes: none

## Shipped

Reserve can start as a local Compose environment of nginx, one API, PostgreSQL 16 and a one-shot initialisation job, while the host Vite and API path remains available.

The API no longer migrates or seeds on ordinary startup. Initialisation upserts the demonstration event and does not reset. Explicit reset remains a separate operation. `/api/v1/health` stays liveness. `/api/v1/ready` reflects PostgreSQL reachability, the required application schema, and demonstration-event presence. Implementation tests use `reserve_test` and refuse missing or demonstration-targeting configuration. Documented host configuration is loaded. PostgreSQL is published on host loopback only. The unused Express production static-serving path is removed.

No application dependency versions were upgraded. Node 24 is declared as the runtime. Image digests are recorded in `docs/architecture/runtime-provenance.md`.

## Not touched

Allocator, VIP orchestration, experiment limits, booking-journey behaviour, formal-verification mechanism and claim, AWS, messaging, multiple API instances, load balancing, and the educational exercise.

## Invariants

PostgreSQL remains reservation and inventory truth. Transactional allocation, VIP sequencing, experiment evidence, explicit reset, persistence across ordinary restart, and independent formal verification remain in force. Ordinary startup and initialisation do not delete committed reservations or experiment runs. Implementation testing does not erase demonstration evidence.

## Deviations

- The first database-stop check crashed the API because `pg` emitted an unhandled pool `error` (`57P01`). A pool error listener was added so the process can remain alive while readiness fails. That is process survival for the accepted readiness distinction, not automated recovery infrastructure.
- The previously running demonstration container used PostgreSQL image digest `sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d`. The new stack pins official `postgres:16-alpine` index `sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93` (`16.16`). The named volume `reserve_reserve_pgdata` was retained.
- Host Vite listened on `localhost:5173`. In this run, `http://127.0.0.1:5173` was refused while `http://localhost:5173` succeeded. PostgreSQL, API and nginx publication remain loopback-only.

## Proof

Observed execution evidence, unless marked inferred.

Runtime and images:

- Host proof used Node `v24.24.0` and npm `11.21.3`.
- Official indexes inspected locally: Node `24-bookworm-slim` `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202`, nginx `1.30.9-alpine` `sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce`, PostgreSQL `16-alpine` `sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93`.
- Each index contained `linux/amd64` and `linux/arm64/v8`.
- Images actually executed: `arm64` / `linux`. PostgreSQL reported `16.16`. The Node image reported `v24.24.0`.
- `linux/amd64` execution was not observed. Availability is not execution evidence.

Transition and persistence:

- Before the Compose change, volume `reserve_reserve_pgdata` held event `demo-summit`, six reservations (`4a11f192-4f8b-481e-a110-ef493768ea53` quantity 95, plus five quantity-1 generated reservations) and VIP experiment `962aeba1-44b3-4a74-a424-a6337b3afe04`.
- After the new stack started, the same volume name, reservation ids and experiment id were present. Inventory reported 100 allocated tickets.
- `docker compose down` followed by `docker compose up --wait` preserved those same ids.
- Re-running initialisation after that restart left 6 reservations and the same experiment id.

Reset, booking and repeatable initialisation:

- Explicit `docker compose run --rm --no-deps api node dist/reset-db.js` left 0 reservations, 0 experiment runs and capacity 100.
- Browser booking on `http://127.0.0.1:8080` completed a VIP run: personal quantity 1, 21 requests, 21 allocated tickets, 79 remaining, `balances=true`, `noOversell=true`. Persisted experiment `01d350b7-18b2-4fd8-9406-44ef7990e945` and personal reservation `0012a720-678c-4799-bb97-693616095508`.
- Re-running initialisation after that experiment preserved the experiment id and 21 reservations.

Liveness and readiness:

- After the pool error-listener fix, stopping PostgreSQL left the API running. `/api/v1/health` returned 200 `{"ok":true}`. `/api/v1/ready` returned 503 `{"ok":false}`.
- After PostgreSQL became healthy again, readiness returned 200 without a new initialisation run. The experiment id remained.
- Closeout review found that the first readiness check confirmed PostgreSQL reachability and demonstration-event presence, which implied the `events` table but did not confirm `reservations`, `experiment_runs` or `booking_policy`. Readiness now queries those required relations. On the isolated test database, readiness was true with the complete schema and demonstration event, and false when `reservations` was dropped, when `booking_policy` was dropped, or when the demonstration event was removed. Demonstration records were not used for those destructive schema checks.

Test isolation:

- Before tests, demonstration evidence was experiment `01d350b7-18b2-4fd8-9406-44ef7990e945` and 21 reservations, including `0012a720-678c-4799-bb97-693616095508`.
- Missing `TEST_DATABASE_URL` caused `prepare-test-db` and allocation Vitest to exit non-zero before tests ran.
- `TEST_DATABASE_URL` equal to the demonstration URL was refused.
- A `localhost` URL that still named database `reserve` was refused.
- After those negative checks, the demonstration experiment id and 21 reservations were unchanged.
- `npm test` on Node 24: 15 tests passed, including 8 PostgreSQL allocation tests. `reserve_test` existed afterwards. Demonstration experiment id, reservation count and personal reservation id were unchanged.
- After the readiness schema check, `npm test` on Node 24 passed 19 tests, including the 4 readiness cases. Demonstration experiment id, reservation count and personal reservation id remained unchanged. `npm run typecheck` passed.

Other commands:

- `npm run typecheck` passed on Node 24.
- `npm run verify:allocation` exited 0 with the expected TLC pattern. No TLC container remained.
- Host `npm run db:init` preserved the experiment. Host `npm run dev` served API readiness and the Vite booking page showing 79 tickets available. Missing `DATABASE_URL` caused API startup to exit 1.

Inferred, not separately observed:

- The same Compose definition would start on `linux/amd64` because those manifests exist. That was not executed here.
- nginx proxying `/api` to the single `api` service is not load balancing. Only one API instance was run.

## Remaining limitations

- `linux/amd64` images were not executed.
- Image builds reported existing npm audit findings. No unrelated dependency upgrade was made. Closeout review recorded 7 findings on the full install: 4 critical and 3 moderate, all in development tooling. `npm audit --omit=dev` reported 0. The production API runtime install does not include those packages. nginx serves the built UI. The findings were already present in the unchanged lockfile. Compatible fixes are not available without major upgrades of Vite, Vitest or esbuild, which this capability excluded.
- Direction notes in `docs/direction/reserve.md` now record the completed reproducible infrastructure capability and keep later distributed, AWS, lifecycle and portfolio work as proposed.
- This closeout does not merge the feature branch or start the educational exercise.

## Architecture

The living system model now records the implemented reproducible environment. No new architectural capability was added beyond the accepted contract.
