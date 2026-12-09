Work: selective-formal-verification
Status: complete
Related: docs/plans/selective-formal-verification.md, docs/architecture/system-model.md, docs/investigations/selective-formal-verification.md
Supersedes: none

## Shipped

`npm run verify:allocation` checks the accepted finite allocation model with pinned TLC in a one-shot container, then removes that container.

The uncoordinated specification has two runs, because TLC stops at the first violated invariant. One run discovers the `InvCapacity` counterexample. A separate run, with `InvCapacity` excluded, exhausts the other safety invariants on every reachable state, including states above capacity. The protected specification has its own exhaustive safety run, plus three TLC searches that find the required states.

Dependency added for this check only: unmodified `tla2tools.jar` from TLA+ tools v1.7.4, 2,274,532 bytes, committed with its MIT notice and the bundled-component licence text that already sits inside the jar. The Java runtime is a locally built image from Eclipse Temurin JRE 21 index `sha256:deee19a121792ea973a52def16ed7c845f981a594df0d6a2720023b0d1ea256b`. It is not an application dependency.

## Not touched

Allocator, schema, booking UI, Compose database service, CI, and the educational module. `npm test` and `npm run typecheck` do not start the TLC container.

## Invariants

Product allocation invariants are unchanged. The formal-verification claim in the living system model is the claim this command implements: model, implementation tests, and correspondence review stay distinct.

## Deviations

- The accepted completeness clarification is in the plan: the capacity counterexample is not treated as proof of the other uncoordinated invariants.
- TLC deadlock checking is off. A state where every request is committed or refused has no successor, and that is expected. The reachable graph is still explored, with no depth bound and without `-continue`.
- The JVM is started with `-XX:+UseParallelGC`, which is the collector TLC asks for.
- The v1.7.4 jar’s published size on the release HTML is not the byte size. The checked file is 2,274,532 bytes. SHA-1 matches the published release checksum `bee4a54f3ee3d4afc347c3240ec2d9e93b075104`. SHA-256 is `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.
- The Temurin index also contains `linux/ppc64le`, `linux/s390x`, and `windows/amd64`. Those are not claimed. Supported platforms remain `linux/arm64` and `linux/amd64`.

## Proof

`npm run verify:allocation` exited 0. TLC 2.19 (rev `5a47802`) on the arm64 image (`uname -m` is `aarch64`):

- Uncoordinated capacity discovery violated `InvCapacity`. Shortest trace: `r1` observes availability 2, `r3` observes availability 2, `r1` commits (total 1), `r3` commits from that stale snapshot (total 3). 34 distinct states. This run was not used as the exhaustive check of the other invariants.
- Uncoordinated check without `InvCapacity`: no error. 83 distinct states, depth 7. TLC’s fingerprint-collision estimate was `1.3E-16`.
- Protected safety: no error. 11 distinct states, depth 4. Fingerprint-collision estimate `2.4E-18`.
- Witness `NotWitnessCommitTwo`: TLC found `r3` committed with total 2.
- Witness `NotWitnessBothOnes`: TLC found `r1` and `r2` committed with total 2.
- Witness `NotWitnessRefusal`: TLC found `r3` refused, `r1` and `r2` committed, total still 2.

No TLC container was left running. `npm test`: 10 passed (8 allocation, 2 experiment-config). `npm run typecheck` passed.

The arm64 image was executed. The amd64 manifest is in the pinned index and was not executed on this machine. TLC’s startup line says `x86_64` for the 64-bit JVM; the image architecture is arm64.

## Remaining limitations

The result is for capacity 2 and quantities 1, 1, and 2, under the assumptions in `verification/allocation/ASSUMPTIONS.md`. It does not prove `allocation.ts`, PostgreSQL, every capacity, VIP precedence, fairness, or liveness. Platforms other than `linux/arm64` and `linux/amd64` are unsupported.

## Architecture

The living system model records the one-shot container and the claim boundary. No further architectural change came out of implementation.
