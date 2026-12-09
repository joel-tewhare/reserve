# TLC toolchain pin

This directory vendors an unmodified copy of the TLA+ tools so image builds and later checks do not download the jar again.

| Field | Value |
|---|---|
| Tool | TLC, via `tla2tools.jar` |
| Release | TLA+ tools v1.7.4 (Xenophanes) |
| Source tag | https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4 |
| Asset URL | https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar |
| Size | 2,274,532 bytes |
| SHA-1 | `bee4a54f3ee3d4afc347c3240ec2d9e93b075104` (published on the v1.7.4 release) |
| SHA-256 | `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88` |
| Safety-violation exit status | 12 for this jar. The verification command uses this status. `-continue` is not used. |

`v1.8.0` is a rolling release whose `tla2tools.jar` asset is replaced in place. It is not the pin.

## Licences and redistribution

The TLA+ tools are MIT licensed. Redistribution is permitted if the copyright notice and permission notice stay with the copy.

- `LICENSE-tlaplus.txt` is the MIT notice stored in the jar as `License.txt` (Copyright 2019 Microsoft Research).
- `LICENSE-bundled-components.txt` is the jar's `META-INF/LICENSE.txt`. It covers bundled components under the Eclipse Public License 2.0 and the GPL-2.0 with the Classpath Exception. The jar is unmodified, so those notices also remain inside the bytes.
- Source for this release: https://github.com/tlaplus/tlaplus/tree/v1.7.4

The jar is a development tool. It is not an application runtime dependency and is not shipped in the booking server or client.

## Java image

The checker image is built locally from the official Eclipse Temurin JRE 21 index. It is not pushed and it is not a third-party TLC image.

| Field | Value |
|---|---|
| Image | `eclipse-temurin:21-jre` |
| Index digest | `sha256:deee19a121792ea973a52def16ed7c845f981a594df0d6a2720023b0d1ea256b` |
| Variant executed on this machine | `linux/arm64/v8` (`sha256:a537de6c822c90df73cdb163e26947a99d80ee0488ce7904bd33ac8ccddcafc0`) |
| Also in the index | `linux/amd64` (`sha256:aefbdc418c9bc16e06e91394d74dfd3bb2084a59b9e6c0f4e2a87beff5d5cc0e`) |
| Java build recorded on the index | 21.0.13.1_2 |
| Licence | GPL-2.0 with the Classpath Exception. The image is pulled, not committed. |

Supported container platforms for this check are `linux/arm64` and `linux/amd64`. The upstream index also contains `linux/ppc64le`, `linux/s390x`, and `windows/amd64`. Those platforms are not claimed. Host Java is not required and is not used.

The image built on this machine reports `linux/arm64`. The proof run’s container reports `uname -m` as `aarch64`.

A one-shot `docker run --rm --network none` executes TLC. The container is removed when the process ends. The local image may remain in the Docker cache. That cache is not a running service, and it is not the PostgreSQL Compose service.
