#!/usr/bin/env bash
# One-shot TLC check of verification/allocation. Does not start PostgreSQL.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SPEC_DIR="${ROOT}/verification/allocation"
IMAGE="reserve-allocation-tlc:1.7.4"
SAFETY_STATUS=12

SHA1="bee4a54f3ee3d4afc347c3240ec2d9e93b075104"
SHA256="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"

fail() {
  printf 'verify:allocation: %s\n' "$1" >&2
  exit "${2:-1}"
}

infra() {
  fail "$1" 2
}

if ! command -v docker >/dev/null 2>&1; then
  infra "Docker is not on PATH. This check does not use a host JDK."
fi

if ! docker info >/dev/null 2>&1; then
  infra "Docker is not running. This check does not use a host JDK."
fi

if ! printf '%s  %s\n' "$SHA1" "${SPEC_DIR}/tla2tools.jar" | shasum -a 1 -c - >/dev/null; then
  infra "tla2tools.jar SHA-1 does not match the v1.7.4 pin."
fi
if ! printf '%s  %s\n' "$SHA256" "${SPEC_DIR}/tla2tools.jar" | shasum -a 256 -c - >/dev/null; then
  infra "tla2tools.jar SHA-256 does not match the recorded pin."
fi

if ! docker build -t "$IMAGE" "$SPEC_DIR"; then
  infra "Image build failed."
fi

violated_names() {
  printf '%s\n' "$1" | sed -n 's/.*Invariant \([A-Za-z0-9_][A-Za-z0-9_]*\) is violated.*/\1/p' | sort -u
}

run_tlc() {
  local label="$1"
  local cfg="$2"
  local tla="$3"
  local expect="$4"
  local output status names

  printf '\n======== %s ========\n' "$label"
  set +e
  output="$(
    docker run --rm --network none \
      --tmpfs /tmp \
      -v "${SPEC_DIR}:/specs:ro" \
      -w /specs \
      "$IMAGE" \
      -workers 1 -deadlock -metadir /tmp/tlc \
      -config "$cfg" "$tla" 2>&1
  )"
  status=$?
  set -e
  printf '%s\n' "$output"

  if [[ "$status" -eq 125 || "$status" -eq 126 || "$status" -eq 127 ]]; then
    printf 'verify:allocation: infrastructure failure while running %s (docker status %s)\n' "$label" "$status" >&2
    return 2
  fi

  names="$(violated_names "$output")"

  if [[ "$expect" == ok ]]; then
    if [[ "$status" -ne 0 || -n "$names" ]] || ! printf '%s\n' "$output" | grep -q "No error has been found"; then
      printf 'verify:allocation: %s was expected to finish with no invariant violation (status %s, violated: %s)\n' \
        "$label" "$status" "${names:-none}" >&2
      return 1
    fi
    printf 'verify:allocation: %s finished with no error.\n' "$label"
    return 0
  fi

  local expected_name="${expect#violation:}"
  if [[ "$status" -ne "$SAFETY_STATUS" || "$names" != "$expected_name" ]]; then
    printf 'verify:allocation: %s expected violation of %s with status %s (status %s, violated: %s)\n' \
      "$label" "$expected_name" "$SAFETY_STATUS" "$status" "${names:-none}" >&2
    return 1
  fi
  if [[ "$expected_name" == "InvCapacity" ]]; then
    printf 'verify:allocation: %s found the expected InvCapacity violation. This trace is not an exhaustive pass of the other invariants.\n' "$label"
  else
    printf 'verify:allocation: %s found the required state by violating %s.\n' "$label" "$expected_name"
  fi
  return 0
}

rc=0
run_tlc \
  "Uncoordinated capacity discovery" \
  "UncoordinatedCapacity.cfg" \
  "Uncoordinated.tla" \
  "violation:InvCapacity" || rc=$?
run_tlc \
  "Uncoordinated exhaustive check without InvCapacity" \
  "UncoordinatedOthers.cfg" \
  "Uncoordinated.tla" \
  "ok" || rc=$?
run_tlc \
  "Protected exhaustive safety" \
  "ProtectedSafety.cfg" \
  "Protected.tla" \
  "ok" || rc=$?
run_tlc \
  "Witness: quantity-2 request committed" \
  "ProtectedWitnessCommitTwo.cfg" \
  "Protected.tla" \
  "violation:NotWitnessCommitTwo" || rc=$?
run_tlc \
  "Witness: both quantity-1 requests committed" \
  "ProtectedWitnessBothOnes.cfg" \
  "Protected.tla" \
  "violation:NotWitnessBothOnes" || rc=$?
run_tlc \
  "Witness: quantity-2 refused after both quantity-1 commits" \
  "ProtectedWitnessRefusal.cfg" \
  "Protected.tla" \
  "violation:NotWitnessRefusal" || rc=$?

if docker ps -q --filter "ancestor=${IMAGE}" | grep -q .; then
  printf 'verify:allocation: a TLC container is still running\n' >&2
  rc=1
fi

if [[ "$rc" -eq 0 ]]; then
  printf '\nverify:allocation: expected pattern matched.\n'
else
  printf '\nverify:allocation: failed.\n' >&2
fi
exit "$rc"
