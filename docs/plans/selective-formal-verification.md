Work: selective-formal-verification
Status: accepted
Related: docs/architecture/system-model.md, docs/briefs/reserve.md, docs/investigations/selective-formal-verification.md
Supersedes: none

The UI four-pass split does not apply. There is no booking-surface change. The specifications are evidence only when the pinned checker runs them, so this contract is one implementation slice.

## Objective

Add a local, reproducible TLC check of the accepted one-event allocation model, in a dedicated one-shot container, without changing Reserve’s application or its PostgreSQL tests.

## Governing capabilities

Selective formal verification, as in `docs/architecture/system-model.md`, including the Formal verification claim contract.

Reservation allocation, concurrent demand, and outcome inspection stay as they are. This work does not realise them differently.

## Scope

In:

- Two TLA+ specifications for capacity 2 and three requests with quantities 1, 1, and 2: uncoordinated observe-then-commit, and protected atomic check-and-commit
- The safety properties and the three reachable states already named on the system model
- A note beside the specifications that records assumptions, correspondence triggers, the three-part claim, supported processor architectures, and how to read the command’s result
- A dedicated one-shot TLC container whose Java base image and TLC jar are pinned, with provenance and integrity checks
- One local command that runs that container, prints TLC’s results, removes the container, and exits successfully only for the expected pattern

Out:

- Further finite configurations
- VIP precedence, fairness, liveness, HTTP outcome authority, or a proof for every capacity
- Host JDK installation or use
- A Compose service, a long-running container, or any change to the PostgreSQL service
- CI
- Client, server, schema, allocator, or test changes
- An educational module, or portfolio text that calls the implementation formally verified
- Vendoring or fetching the rolling `v1.8.0` `tla2tools.jar` asset

## Preserve

Living invariants, reservation-outcome authority, and booking-policy authority. `npm test`, `npm run typecheck`, `npm run dev`, and `npm start` must not build or start the TLC container. Docker Compose stays the database only.

## External seams not crossed

No AWS, credentials, payment providers, or application runtime calls.

Dev-toolchain fetches, isolated from the running app:

- Docker Hub, once, for a digest-pinned official Eclipse Temurin JRE 21 image
- GitHub, once, for the immutable TLA+ tools release named below

The TLC process itself runs with network disabled.

## Specifications

Both specifications use the same constants and the same named safety invariants. The committed total starts at 0 and is a variable. It is not defined as the sum of committed requests. Each request has its own outcome.

Request quantities are the constants 1, 1, and 2. Transitions add either nothing or exactly one still-pending request’s full quantity. They do not add a prefix, subtract, or change a quantity.

Uncoordinated transitions: a pending request may record the current availability, and a later transition may commit or refuse from that recorded snapshot after other requests have committed.

Protected transitions: one transition from pending either commits the full quantity when `committedTotal + quantity <= capacity`, or refuses and adds nothing.

TLC checks these invariants on every reachable state of both specifications. Names must be stable, because the command matches them:

- Capacity: committed total is at most capacity
- Nonnegative total
- Every request quantity is a positive integer
- Each request commits or refuses at most once, and not both
- A refused request contributes nothing
- A committed request contributes exactly its full quantity
- Committed total equals the sum of the quantities of committed requests

The uncoordinated specification is expected to violate only the capacity invariant. The protected specification is expected to satisfy all of them.

Reachable states are separate TLC searches on the protected specification. Each search still checks the safety invariants. TLC must find the state. A trace written by hand does not count.

- The quantity-2 request is committed
- Both quantity-1 requests are committed
- The quantity-2 request is refused and both quantity-1 requests are committed

That third state is a refusal of a request that does not fit. TLC explores the finite state space with no depth bound that could skip it. One TLC worker, so the printed trace is stable.

The assumption note lives in the same directory as the specifications. It states, in the system model’s words, that the protected transition assumes one transaction holds the event-row lock from the capacity read through the insert or the decision not to insert; every reservation insert for that event takes that lock; a throw rolls back; a refusal inserts nothing; capacity stays constant during the run. It states that a change to those mechanisms requires the correspondence to be reviewed before a previous TLC success is evidence about the changed program. It repeats the three-part claim: model, `npm test`, correspondence review. It says a protected-model success is not a proof of `allocation.ts` or of PostgreSQL.

## Checker image and pin

The image is built locally and is not pushed. It is not a third-party TLC image. It is not a service in `docker-compose.yml`.

Java runtime: official `eclipse-temurin` JRE 21, pinned by the multi-architecture index digest, not by a floating tag and not by an amd64-only manifest. Before the digest is recorded, confirm the index contains `linux/arm64` and `linux/amd64`. Record the digest in the image definition. If either architecture is absent, stop. Do not drop one silently.

This development machine runs the `linux/arm64` variant through Docker Desktop. The note documents that supported container architectures are `linux/arm64` and `linux/amd64`, and that any other architecture is unsupported. Host Java is neither required nor consulted.

TLC jar: TLA+ tools **v1.7.4** (Xenophanes), file `tla2tools.jar`, from `https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar`. That tag is a fixed release. The current `v1.8.0` “Clarke” asset is replaced in place, so a URL pin to it is not a pin.

Integrity:

- The bytes must match the SHA-1 published on the v1.7.4 release: `bee4a54f3ee3d4afc347c3240ec2d9e93b075104`
- Record a SHA-256 of those same bytes in the repo and check it as well
- If either checksum fails, stop. Do not substitute another release
- Commit the verified jar with the specifications so image build and later runs do not download it again
- Keep the MIT notice beside the jar. The jar is unmodified, so notices already inside it stay in the bytes. Copy any bundled-component licence texts out beside the jar as well. Record version, URL, both checksums, byte size, and the Temurin image digest. Temurin/OpenJDK is GPL-2.0 with the Classpath Exception and is pulled as a base image, not committed

On the first successful run, record the pinned jar’s exit status for an invariant violation. Current TLC uses 12 for a safety violation and 0 when it finishes with none. The command uses the status recorded for this jar. Do not pass `-continue`. That mode can print a violation and still exit 0.

## Command

`npm run verify:allocation` is the only new script.

Lifecycle:

- Build the local image from the pinned definition when needed. Build may pull the pinned base image
- Run one foreground container with `--rm` and `--network none`
- Mount or include the specifications so TLC checks the repo’s specs
- Print each check’s TLC output, including the uncoordinated counterexample and the traces of the found witness states
- Remove the container when the process ends, including failure. Do not leave a named running container, a restart policy, or a Compose service
- The image may remain in the local Docker cache. That cache is not a running service

Result classes, in order. The process exits 0 only when every row matches. Any other outcome is a non-zero exit and a one-line reason. Exit 0 is never used for an infrastructure failure.

| Check | Success | Failure |
|---|---|---|
| Docker daemon, image build, or checksum | Image is present and the jar checksums match | Non-zero infrastructure failure. Docker’s own statuses 125, 126, and 127 stay in this class |
| Uncoordinated capacity discovery | TLC reports a violation of the capacity invariant only, and prints the trace. This run is not evidence that the other invariants hold | Exit 0; a violation of any other invariant; parse, config, or TLC error |
| Uncoordinated exhaustive check with the capacity invariant excluded | TLC exits 0. Every other safety invariant holds on every reachable state, including states that exceed capacity | Any invariant violation or checker error |
| Protected specification | TLC exits 0 with every safety invariant holding | Any invariant violation or checker error |
| Each of the three witness searches | TLC reports a violation whose name is that witness predicate, and does not report a safety-property violation | Exit 0 (state not found); a safety-property violation; any other checker error |

An uncoordinated trace in which the capacity bound holds is a failed command, not a successful verification. The capacity counterexample is not treated as an exhaustive pass of the other uncoordinated invariants. That pass is the separate run with the capacity invariant excluded.

## Acceptance

- The command exits 0 only for the pattern in the table
- The printed uncoordinated trace shows two observations of the same availability followed by commits whose total exceeds 2
- The protected run reports no safety violation
- TLC’s own output shows it found each required state
- The assumption note is beside the specifications and matches the system-model assumptions and claim contract
- The note states arm64 and amd64 as the supported container architectures and states that other architectures are unsupported
- After the command, no TLC container is still running
- `npm test` and `npm run typecheck` still pass without using that container
- Application code, schema, Compose services, and the booking UI are unchanged

## Proof

- `npm run verify:allocation`
- `npm test`
- `npm run typecheck`
- Confirm the TLC container is gone after the verification command

No browser walkthrough. This slice does not change the booking experience.

## Stop / return

Stop and return rather than widening the contract if:

- The protected transition cannot abstract the current allocator without changing `allocation.ts`, the schema, or the lock
- The v1.7.4 jar does not match the published SHA-1
- The chosen Temurin index digest lacks `linux/arm64` or `linux/amd64`
- The pinned TLC cannot report a safety violation with a stable non-zero status, or cannot name which invariant failed
- A witness state is unreachable unless the model is weakened or a safety property is dropped
- The work starts to need CI, a host JDK, another configuration, or an application change
