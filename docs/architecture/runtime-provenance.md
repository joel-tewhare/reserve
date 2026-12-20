# Runtime image provenance

Recorded from local `docker buildx imagetools inspect` on this machine. Architecture availability is not execution evidence.

Inspection host architecture: `arm64`.

Architecture actually executed for this capability: `linux/arm64`. `linux/amd64` was present on each accepted index and was not executed.

## Node

- Source: official Docker Hub image `node`
- Tag inspected: `24-bookworm-slim`
- Runtime version observed after pull: Node `v24.24.0`
- Index digest: `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202`
- Supported architectures confirmed present: `linux/amd64`, `linux/arm64/v8`
- Other platforms present on the index are not claimed

## nginx

- Source: official Docker Hub image `nginx`
- Tag inspected: `1.30.9-alpine` (stable line)
- Index digest: `sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce`
- Supported architectures confirmed present: `linux/amd64`, `linux/arm64/v8`
- Other platforms present on the index are not claimed

## PostgreSQL

- Source: official Docker Hub image `postgres`
- Tag inspected: `16-alpine`
- Version annotation: `16.16-alpine3.25`
- Index digest: `sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93`
- Supported architectures confirmed present: `linux/amd64`, `linux/arm64/v8`
- Previous local demonstration container image digest before this capability: `sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d`
- Persistent volume identity retained: `reserve_reserve_pgdata`

## Formal verification

Unchanged. See `verification/allocation/PROVENANCE.md`.
