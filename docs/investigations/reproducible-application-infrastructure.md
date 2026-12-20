Work: reproducible-application-infrastructure
Status: complete
Related: docs/architecture/system-model.md, docs/direction/reserve.md, docs/briefs/reserve.md, docs/plans/reserve-mvp.md, docs/closeouts/reserve-mvp.md, docs/closeouts/selective-formal-verification.md, docs/plans/selective-formal-verification.md
Supersedes: none

## Question

How could Reserve become a more self-contained, reproducible application environment that another developer can start, operate and verify, while preserving existing reservation guarantees and leaving a usable foundation for later distributed execution and AWS-oriented infrastructure?

This investigation does not authorise implementation. `docs/direction/reserve.md` lists reproducible infrastructure as exploratory direction only.

## Evidence

Prior documents were treated as hypotheses and checked against the current tree. The living system model, accepted briefs, plans and closeouts describe a host-run application against Compose PostgreSQL. That remains true. The repository is the authority for current behaviour.

Live process observation was limited: during this investigation the Docker daemon was not running, and nothing was listening on the documented application or database ports. Startup, communication and shutdown paths below are therefore traced from source, scripts and configuration, not from a running stack.

Environment variable **names** are recorded. Values are omitted.

### Methodology and governing documents

The Agentic V2 methodology is present at `.agentic-v2/`. Relevant rules:

- Cycle: Understand → Classify → Decide → Execute → Prove → Learn.
- Stay at the lightest safe depth. Escalate on architectural significance, persistence, or disagreement between code and the intended model.
- Humans author product intent, architectural choices, new contracts, and significant new infrastructure.
- Investigation may write `docs/investigations/<question-slug>.md`. It must not lock architecture or begin implementation.
- `docs/direction/reserve.md` is exploratory. It does not authorise implementation or establish contracts.
- The living system model is the governing architecture map. ADRs are not required in this experiment; expensive-to-reverse choices should be surfaced, not silently locked.

### 1. Current implementation and infrastructure truth

#### Processes

| Process | Where it runs | How it starts | How it stops |
|---|---|---|---|
| PostgreSQL 16 | Docker Compose service `db` | `npm run db:up` → `docker compose up -d db` | `npm run db:down` → `docker compose down` |
| API | Host Node process | `npm run dev:server` → `tsx watch server/index.ts`, or `npm start` → `node dist/server.js` after build | Interrupt the host process. No dedicated stop script. |
| Frontend (documented path) | Host Vite process | `npm run dev:client` → `vite` | Interrupt the host process. |
| Combined host dev | Host | `npm run dev` → `run-p dev:client dev:server` | Interrupt the combined process. |
| Formal checker | One-shot Docker container, not Compose | `npm run verify:allocation` | Container is removed by `--rm`. Independent of the application. |

There is no application Dockerfile, no `.dockerignore`, and no Compose service for the API or frontend. `package.json` still contains a production build and `npm start`, and `server/server.ts` can serve built client assets when `NODE_ENV` is `production`. The README documents only the Vite + API development path.

#### Documented developer path

README:

1. Copy `.env.example` to `.env`
2. `npm install`
3. `npm run db:up`
4. `npm run db:reset`
5. `npm run dev`

Booking UI: host port 5173. API: host port 3000. Docker is required for PostgreSQL.

Required host tools today: Node.js, npm, Docker, and Docker Compose. No Node version is declared in `package.json` (`engines` is absent). No `.nvmrc` or `.node-version` exists. This machine currently has Node v22.13.1. `package-lock.json` is present, so `npm ci` is possible, but the documented install command is `npm install`.

#### Frontend to API

The browser client calls relative URLs under `/api/v1` (`client/apis/reserve.ts`). It does not embed an API host.

In development, Vite proxies `/api` to `http://localhost:3000` (`vite.config.js`). That proxy target is a host-loopback assumption. It is correct only while the API is reachable at localhost:3000 from the Vite process.

The production static-serving branch in `server/server.ts` would put UI and API on one origin, so the same relative `/api` calls would still work. That path is implemented and unused by the README.

#### API to PostgreSQL

`server/db/pool.ts` creates a `pg` pool from `DATABASE_URL`, with a hardcoded localhost fallback if the variable is unset.

Compose publishes PostgreSQL on host port 5432 and stores data in named volume `reserve_pgdata`. The API, tests and reset script all expect to reach PostgreSQL through that published host port.

Inside a future application container, `localhost` would mean the container itself. The current fallback and `.env.example` host would then be wrong unless configuration changed.

#### Configuration

Declared names:

- `.env.example`: `DATABASE_URL`, `PORT`
- Compose `db`: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
- Runtime reads: `DATABASE_URL`, `PORT`, `NODE_ENV`

Observed loading behaviour:

- There is no `dotenv` dependency and no application code that reads `.env`.
- `tsx` as used by `dev:server` and `db:reset` does not load `.env`.
- Vite loads `.env`, but only exposes `VITE_`-prefixed names to client code. The client does not read those names. Vite’s loader does not populate `DATABASE_URL` or `PORT` into the API process.
- `npm run dev` starts Vite and the API as separate processes. Vite’s env loading cannot configure the API.

Consequence: the documented `cp .env.example .env` step does not currently configure the API. The API works on a default machine because `pool.ts` and `server/index.ts` fall back to the same local host, port and database name that Compose publishes. A developer who edits `.env` and expects the API to follow it would be wrong unless the variables were already exported in the shell.

Configuration is duplicated:

- Database identity exists in Compose, `.env.example`, and the `pool.ts` fallback.
- API port exists in `.env.example`, the `PORT` fallback, the Vite proxy target, and the README.
- Frontend origin exists only as the Vite default and the README.

`.env` is gitignored. `.env.example` is committed. Compose credentials are committed local demonstration values, not external secrets. No cloud credentials, API keys or third-party service configuration exist in the application path.

#### Database lifecycle

Schema ownership is `server/db/migrate.ts`: idempotent `CREATE TABLE IF NOT EXISTS`, indexes, and `ALTER TABLE … ADD COLUMN IF NOT EXISTS` for `booking_policy`. `server/db/migrations/` and `server/db/seeds/` exist only as empty `.gitkeep` directories. Migrations are code, not a file-based migration tool.

Startup (`server/index.ts`):

1. `migrate()`
2. `seedDemoEvent()` — upserts the demo event name and capacity; does **not** delete reservations or experiment runs
3. `server.listen(PORT)`

There is no retry or wait loop. If PostgreSQL is unreachable, startup throws and the process exits 1.

Explicit reset paths:

- `npm run db:reset` → `scripts/reset-db.ts` → migrate, then `resetDemoEvent()`
- `POST /api/v1/events/demo/reset` → `resetDemoEvent()`
- Booking confirm sends `reset: true`, and `runConcurrentReservationExperiment` resets unless `reset` is false
- “Start another experience” calls the reset endpoint
- Tests call `resetDemoEvent()` in `beforeEach`

`resetDemoEvent()` deletes demo-event reservations and experiment runs, then upserts the demo event. Ordinary API restart does not do that.

Compose defines a `pg_isready` healthcheck on `db`. `npm run db:up` does not wait for that healthcheck. README then immediately runs `db:reset`. That sequence can race a still-starting database. This is an inferred operational risk from the scripts; it was not reproduced live in this investigation.

`docker compose down` removes the `db` container and default network. The named volume remains unless `-v` is used. `npm run db:down` does not pass `-v`.

PostgreSQL image is the floating tag `postgres:16-alpine`, not a digest pin. The formal-verification image, by contrast, is digest-pinned.

#### Health, readiness and failure

`GET /api/v1/health` returns `{ ok: true }` with no database check (`server/server.ts`). It establishes only that the Express process can answer that route.

It does **not** establish:

- PostgreSQL availability
- successful migration or seed
- ability to read inventory or allocate

If the API has started and PostgreSQL later becomes unavailable, request handlers fail through the generic 500 path. The health route would still return ok.

The booking UI, on load failure, tells the visitor to check that the API and PostgreSQL are running. That is honest user-facing copy. It is not an operational readiness probe.

Compose health currently describes PostgreSQL only, and the application scripts do not consume it.

#### Persistence and experiment evidence

PostgreSQL remains operational truth. Committed reservations survive API restart because restart seeds without deleting. They survive `docker compose down` because the named volume remains.

Completed experiment evidence is stored in `experiment_runs` and related reservations. Infrastructure restart must not delete those rows. Explicit reset currently does delete them. That distinction already exists in application behaviour and must remain.

Tests are destructive to demo data: they reset before each case. Running `npm test` against a demonstration database changes that database.

#### Tests and formal verification

- `npm test` → Vitest, host process, live PostgreSQL via `DATABASE_URL` or the localhost fallback. Allocation tests need the Compose database. Experiment-config tests do not.
- `npm run typecheck` → `tsc --noEmit`. No database.
- `npm run verify:allocation` → checksum, local image build, one-shot `docker run --rm --network none`. Does not start the application or PostgreSQL. Must remain independently executable.

There is no CI configuration in the repository.

#### Formal verification independence

The living system model and selective-formal-verification plan require:

- TLC is not a Compose service
- `npm test`, `typecheck`, `dev` and `start` must not build or start the TLC container
- Compose stays the database only, in the accepted verification plan

Any application containerisation must leave that one-shot check outside the application stack.

#### Local-environment assumptions

Current success depends on:

- A host Node/npm install compatible with the unlocked dependency tree
- Docker available for PostgreSQL, and separately for formal verification
- Host ports 3000, 5173 and 5432 free
- API and Vite able to use localhost
- PostgreSQL reachable at the published host port
- Implicit fallback configuration matching Compose
- Developer knowledge that reset is a separate command from start
- `linux/arm64` or `linux/amd64` if formal verification is run

No live cloud account is required. That local-first property is already true.

### Documentation discrepancies

These are mismatches, not silent resolutions:

1. **README vs configuration loading.** README requires copying `.env.example` to `.env`. The API and reset script do not load `.env`.
2. **Direction document vs current foundation.** `docs/direction/reserve.md` still lists formal verification artefacts as not yet implemented. They are implemented, closed out, and recorded on the living system model.
3. **Direction “current foundation” vs later capabilities.** The same document’s implemented list omits the booking-experience rewrite, VIP policy and formal verification, while later sections treat some of those as future work.
4. **System model vs runtime topology.** The living model correctly says local containerised PostgreSQL may be used. It does not describe host-only API/frontend execution as a governing infrastructure boundary. The selective-formal-verification plan does say Compose stays the database only.
5. **Production path vs documented path.** Build and `npm start` exist. README and closeouts prove the Vite development path.
6. **Empty migration/seed directories vs actual ownership.** Schema and seed live in TypeScript modules, not in those directories.
7. **Health wording vs health behaviour.** The route name suggests service health. The implementation is process liveness of one Express handler.

The living allocation, VIP and formal-verification claims were not contradicted by this infrastructure inspection.

### 2. Identified limitations and opportunities

Observed facts:

- Only PostgreSQL is containerised.
- Application start requires host Node tooling.
- Frontend-to-API and API-to-database links are localhost links.
- `.env` is documented and unused by the API.
- Defaults are duplicated and implicit.
- Database readiness is defined in Compose and unused by startup scripts.
- API health does not check PostgreSQL.
- API startup migrates and seeds, and fails immediately if the database is down.
- Reset is already explicit in application commands and routes.
- Ordinary restart already preserves reservation rows.
- Formal verification is already independently containerised.

Inferred risks:

- A second developer can fail for reasons unrelated to reservation logic: Node version, port conflicts, Docker not ready, unused `.env`, localhost assumptions.
- Publishing PostgreSQL on the host is convenient for tests and host processes, and also exposes the demonstration database on the developer machine.
- Floating `postgres:16-alpine` can change underneath a later clone.
- Migrate-on-API-start is acceptable for one API process. Two API processes starting together could race schema changes. That race is not present today.
- If application containers are added without changing localhost configuration, the stack will not communicate.
- If startup or Compose began calling reset, committed demonstration data and experiment evidence would disappear. Current code does not do this; a careless infrastructure change could.

Opportunities that belong to this capability:

- One understandable start path for a reviewer.
- Service-name networking instead of localhost inside the stack.
- Honest readiness: database ready, API able to serve reservation responsibilities.
- Configuration that differs by environment without hidden fallbacks.
- Persistence and reset that remain explicit.
- Images and Compose structure that later map to ECS/Fargate tasks and RDS without introducing those services now.

### 3. Credible infrastructure approaches

#### Option A — Keep the hybrid host application; harden the current path

What would change: documentation, env loading, wait-for-healthy database, maybe a Node version pin, maybe a stronger health check.

What would remain: API and frontend on the host; PostgreSQL in Compose.

Benefits: smallest change; current tests and formal verification stay as they are.

Limitations: another developer still needs a compatible host Node toolchain. Localhost assumptions remain. Weak foundation for later multi-instance or ECS correspondence.

Reproducibility: improved, still machine-dependent.

#### Option B — Compose stack with one application container serving API and built frontend, plus PostgreSQL

What would change: one app image using the existing production static-serving branch; Compose gains an `app` service; browser uses one host port.

What would remain: reservation logic, PostgreSQL authority, explicit reset, independent formal verification.

Benefits: few services; one origin; simple reviewer story.

Limitations: couples static hosting to the reservation process. Later API load balancing would also carry the UI unless that coupling is undone. The current production static paths in `server.ts` would need to be proven; they are unused today.

#### Option C — Compose stack with separate `web`, `api` and `db` services

What would change: API container; frontend container that serves the built UI and reverse-proxies `/api` to the API service name; Compose networking; environment injection; health/readiness; persistence rules.

What would remain: client/server authority split; relative `/api` browser calls; PostgreSQL as truth; host workflow if retained; formal verification outside Compose.

Benefits: matches current process responsibilities; later API replicas can sit behind a proxy without making the API a static file server; browser contract stays relative; closer to later ECS services plus a managed database.

Limitations: more images and Compose wiring than Option B. Reverse-proxy configuration becomes part of the local stack.

#### Option D — Development-oriented containers with bind mounts and Vite/tsx inside Compose

What would change: containers run the current watch processes.

Benefits: closer to current `npm run dev`.

Limitations: weaker reviewer reproducibility; file-watch and HMR behaviour varies by Docker Desktop; less like later production task execution. Daily coding is already well served by the host workflow.

#### Option E — Containerise only the API; keep Vite on the host

What would change: API image and Compose service; Vite proxy still targets a host port.

Benefits: API runtime becomes reproducible.

Limitations: reviewer still needs host Node for the UI. Two start stories remain. Incomplete as a self-contained environment.

### Recommended direction

Recommendation only. Not an accepted architectural decision.

**Option C**, with a production-oriented reproducible Compose path, and with the existing host development path retained.

Reasoning:

- The capability asks for a self-contained environment another developer can start. That requires the application processes to be startable without depending on the reviewer’s Node install.
- Separate `web` and `api` services preserve the current client/server boundary and leave API execution independently scalable later.
- The browser already uses relative `/api` URLs. A frontend container can keep that contract and proxy to the API service name.
- Production-oriented images (locked install, built client, built or compiled server) are more reproducible than watch-mode containers.
- Host `npm run dev`, `npm test` and `npm run verify:allocation` can remain the engineering path. Tests currently assume host access to PostgreSQL.
- Option B is credible if the human prefers the smallest reviewer stack. It is weaker preparation for independent API execution.
- Option A does not meet the stated reproducibility objective.

Development-oriented versus production-oriented builds: use production-oriented images for the Compose reviewer path. Keep Vite/tsx on the host for development. Do not require every current watch process to be containerised.

Multi-stage builds are justified if they keep compilers and frontend toolchains out of the runtime image. They are not required for their own sake.

### 4. Service orchestration, networking and configuration

Docker Compose is already the local orchestration boundary for PostgreSQL. Extending that same boundary to `web` and `api` is the smallest consistent step. No additional orchestrator is justified.

Proposed communication, if Option C is accepted:

- Browser → host-published frontend port
- Frontend container → API by Compose service name
- API container → PostgreSQL by Compose service name `db`
- Host tests, if retained → published PostgreSQL port, as today

Host-facing ports should be only those a developer or browser needs. PostgreSQL publication can remain while host tests and the host API exist. Internal service ports need not all be published.

`depends_on` without health is insufficient. The existing `db` healthcheck should gate API start. API readiness should gate any claim that the booking environment is usable.

Configuration ownership, if accepted:

- Compose owns container-to-container addresses and local demonstration database identity.
- The API continues to read `DATABASE_URL` and `PORT`.
- Host workflow continues to use localhost addresses.
- `.env` should either become real API configuration or stop being documented as required. Hidden fallbacks should not remain the actual configuration mechanism.
- No external secrets. Local demonstration credentials stay local and non-production.

The containerised environment would differ from today in process location, DNS names, startup gating and image-defined runtimes. Reservation routes, allocator, VIP orchestration and experiment semantics would not need to change.

### 5. Database lifecycle, persistence, health and readiness

Preserve:

- Named volume persistence
- Ordinary restart does not reset
- Reset remains an explicit command or explicit user action
- Seed on startup may upsert the demo event, as now
- Tests may reset, as now, and that remains a destructive engineering action

Do not:

- Call `resetDemoEvent` from container entrypoints
- Use `docker compose down -v` as the ordinary stop command
- Treat API process start as demonstration-data reset

Readiness distinctions that matter here:

| Signal | Meaning today | Useful meaning for this capability |
|---|---|---|
| Process alive | API health route | API process is running |
| PostgreSQL available | Compose `pg_isready`, unused by app scripts | Database accepts connections |
| API ready | Not established | Migrations applied, demo event present, database reachable |
| Application operational | README assumes `dev` plus prior reset | Browser can load inventory through the frontend path |

If PostgreSQL is unavailable at API start, current behaviour is fail and exit. That is honest. Compose should avoid starting the API until the database is healthy, and should still fail clearly if the database never becomes healthy.

If PostgreSQL disappears after start, reservation requests should continue to fail honestly. A readiness check that queries the database would then fail. The current health route would not.

Migration ownership for this capability can remain “API start migrates”, because there is still one API process. That choice should be recorded as temporary. Multiple API instances should not all race schema changes; that belongs to distributed execution.

A one-shot migrate service is a credible alternative now. It is cleaner for later replicas, and slightly more machinery than the current single-process system needs. Human decision.

### 6. Existing guarantees and architectural boundaries

Infrastructure work must leave these intact:

- PostgreSQL remains reservation and inventory truth.
- Allocation remains transactional `SELECT … FOR UPDATE` in `server/domain/allocation.ts`.
- No new reservation writer.
- VIP remains orchestration sequencing, not an allocator change.
- Completed experiment evidence stays bound to persisted run records.
- Reset remains explicit.
- Committed data survives ordinary restart.
- `npm test` remains a live PostgreSQL implementation check.
- `npm run verify:allocation` remains an independent one-shot container, not a Compose service.
- Formal model assumptions remain valid unless transaction boundaries, locking, writers, rollback or capacity assumptions change. Containerising processes does not by itself change those assumptions. Adding a second writer, a new migrate path that mutates reservation rows, or a non-PostgreSQL store would.

Correspondence review is required if implementation later changes those allocator assumptions. A pure packaging and networking change should not.

### 7. Future infrastructure correspondence

Worth deciding now, because later work would otherwise inherit localhost and host-process assumptions:

- Compose as the local multi-service boundary
- Service-name networking
- Environment-based `DATABASE_URL`
- Persistent database volume and explicit reset
- Separate API runtime
- Health versus readiness
- Image build that can later run as a task, without claiming ECS

Defer:

- Multiple API instances
- Load balancer or reverse-proxy scaling
- AWS ECS, Fargate, RDS, SQS, CDK
- Asynchronous workers
- Private cloud networking, IAM, Secrets Manager
- CI/CD deployment
- Hiding every engineering port before host tests move

Local Compose services can later correspond to ECS services and RDS. That correspondence is architectural intent, not verified AWS compatibility. No AWS dependency is justified by this capability.

### 8. Developer and reviewer experience

A reviewer should eventually be able to clone, start, open the booking UI, run an experiment, stop, restart without losing committed data, reset explicitly, run tests, and run formal verification.

A small command set is preferable. Exact command names are not locked here.

The host workflow should remain available unless a human decides otherwise. Removing it would force every code change through image rebuilds and would move `npm test` off its current host-and-published-database arrangement.

Formal verification evidence remains `npm run verify:allocation` plus `verification/allocation/ASSUMPTIONS.md`. Application containerisation should not fold that check into stack startup.

### 9. Proposed capability scope and exclusions

Introduce now, if accepted:

- Application containerisation sufficient for a self-contained local stack
- Compose orchestration of frontend, API and PostgreSQL
- Environment-specific configuration without unused `.env` theatre
- Startup sequencing based on real readiness
- Persistence, restart and explicit reset rules
- Documentation of the reproducible path
- Continued host engineering path, if retained

Remain unchanged:

- Allocator, schema meaning, VIP semantics, experiment limits, booking journey
- PostgreSQL authority
- Formal verification mechanism and claim boundary
- Local-first, no-cloud default

Defer to distributed application execution:

- Multiple API instances
- Load balancing
- Cross-instance concurrency experiments
- Migration ownership under concurrent API startup

Defer to AWS-oriented infrastructure:

- ECS/Fargate/RDS/CDK
- Cloud health checks, IAM, managed secrets
- Any live deployment claim

Human decisions: see unresolved questions.

Further investigation: only if the human wants evidence this pass could not obtain, such as a live clean-machine start on a second computer, or Windows/Linux host confirmation. This investigation did not execute the stack.

### 10. Work classification and decision boundaries

Likely depth: **Contractual**

This is significant new infrastructure. It creates lasting operational contracts: what “started”, “ready”, “reset” and “persistent” mean. It is not Local. It is not Assured: no production deployment, live secrets or external side effects.

Human authority required before plan or implementation:

- Whether to containerise the application
- Which topology
- Whether the host workflow remains
- Whether readiness becomes a governing operational contract
- Migration ownership for this single-instance capability

`docs/direction/reserve.md` does not authorise this work. The living system model does not yet describe an application-container boundary.

### 11. Verification considerations

Future proof, not an implementation plan, should be able to show:

- A clean clone can start the accepted environment with the documented commands
- Frontend, API and PostgreSQL communicate on the intended paths
- Database readiness is observed before the API is treated as ready
- Initialisation migrates and seeds without wiping existing reservation rows
- The booking UI loads inventory
- A reservation experiment completes against PostgreSQL
- Restart preserves committed reservations and experiment records
- Explicit reset restores known demonstration conditions
- Stopping PostgreSQL or starting with it unavailable fails honestly
- `npm test` and `npm run typecheck` still succeed in the accepted engineering path
- `npm run verify:allocation` still succeeds independently
- Allocation, VIP and evidence behaviour remain unchanged

Local infrastructure verification cannot establish:

- Behaviour on every host OS or Docker implementation
- Production hardening
- AWS correspondence as a verified deployment
- Multi-instance safety
- That a health endpoint proves allocation correctness

A successful Compose start is not a reservation-correctness proof. Existing tests and formal verification remain the assurance mechanisms for those claims.

## Classification

Likely depth: **Contractual**

## Options

- **A.** Harden the current host application + Compose PostgreSQL path.
- **B.** One application container serving API and built frontend, plus PostgreSQL.
- **C.** Separate `web`, `api` and `db` Compose services, production-oriented images, host workflow retained. Recommended, not accepted.
- **D.** Development-watch containers with bind mounts.
- **E.** Containerise the API only; keep Vite on the host.

## Non-decisions

This investigation does not lock:

- The accepted topology
- Image base, digest pins, or Node version
- Exact commands, ports or service names
- Whether PostgreSQL remains published on the host
- Whether migrations stay on API startup
- Whether `/api/v1/health` is extended or a separate readiness route is added
- Whether the unused production static-serving branch is kept, repaired or removed
- README wording
- Any system-model update

It does not authorise Dockerfiles, Compose changes, dependency additions or implementation planning.

## Unresolved questions, risks and human decisions

1. Accept application containerisation now, or only harden the hybrid path?
2. If containerising: Option B or Option C?
3. Keep the host `npm run dev` / `npm test` path as a first-class engineering workflow?
4. Should the reproducible path be production-oriented images rather than watch-mode containers?
5. Should API startup continue to migrate, or should this capability introduce a one-shot migrate step?
6. Should readiness become an explicit operational contract, including a database check?
7. Should local image and PostgreSQL tags be pinned for reproducibility, following the formal-verification precedent?
8. Should demonstration PostgreSQL remain reachable from the host while tests stay on the host?

Risks if work proceeds without those decisions:

- Localhost configuration copied into containers
- Startup reset disguised as initialisation
- Health checks that still ignore PostgreSQL
- Formal verification accidentally coupled to the application stack
- Documentation that claims a self-contained environment while the API still depends on host Node

## Conclusion

**Decide**

Human judgement is required before architecture, planning or implementation. The direction document does not authorise this capability. Several valid infrastructure models exist. The recommendation above is evidence for that decision, not the decision.

`Next:` human decision. If application containerisation or a new operational contract is accepted, `architect` should update the living system model before `plan`.
