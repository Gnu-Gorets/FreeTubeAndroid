#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")/.."

serial=127.0.0.1:15555
apk=android/app/build/outputs/apk/debug/app-debug.apk

fail() { printf '%s\n' "$*" >&2; exit 1; }
kvm_state() { stat -Lc '%a:%u:%g:%t:%T' /dev/kvm; }
adb_avd() { timeout 8 adb -s "$serial" "$@"; }
docker_control() { timeout --kill-after=2s 8s docker "$@"; }

docker_host=$(docker_control context inspect --format '{{.Endpoints.docker.Host}}') || fail 'Could not inspect Docker context'
[[ $docker_host == unix://* && ${DOCKER_HOST:-unix://} == unix://* ]] || fail 'Local Docker socket required'
engine_version=$(docker_control version --format '{{.Server.Version}}') || fail 'Could not read Docker Engine server version'
# Older engines can expose loopback ports to other hosts on the same network.
[[ $engine_version =~ ^([1-9][0-9]*)\.[0-9]+\.[0-9]+(\+[[:alnum:].-]+)?$ ]] &&
  [[ ${#BASH_REMATCH[1]} -gt 2 || ${BASH_REMATCH[1]} -ge 28 ]] ||
  fail "Stable Docker Engine 28.0.0 or newer required for loopback ADB (found: ${engine_version:-unknown})"
unset ADB_SERVER_SOCKET ANDROID_ADB_SERVER_ADDRESS ANDROID_ADB_SERVER_PORT
kvm_before=$(kvm_state)
devices=$(timeout 8 adb devices -l)
if grep -qE '^127\.0\.0\.1:15555[[:space:]]' <<<"$devices"; then
  fail "ADB target already registered: $serial"
fi

state=$(mktemp -d)
owner=io.freetubeapp.freetubeandroid.smoke-run=${state##*/}
connected=0

owned_cid() {
  local id
  id=$(docker_control container ls --all --no-trunc --quiet --filter "label=$owner") || {
    printf 'Docker container lookup failed (exit %s) for %s\n' "$?" "$owner" >&2
    return 1
  }
  [[ -z $id || $id =~ ^[0-9a-f]{64}$ ]] || {
    printf 'Docker returned unexpected container IDs for %s: %q\n' "$owner" "$id" >&2
    return 1
  }
  printf '%s' "$id"
}

remove_owned_avd() {
  local cid remaining attempt
  cid=$(owned_cid) || return 1
  [[ -n $cid ]] || return 0
  docker_control rm -f "$cid" >/dev/null && return 0
  printf 'Docker removal failed (exit %s) for %s; checking whether it finished\n' "$?" "$cid" >&2
  for attempt in 1 2 3; do
    if remaining=$(owned_cid) && [[ -z $remaining ]]; then return 0; fi
    if ((attempt < 3)); then sleep 2; fi
  done
  return 1
}

cleanup() {
  local status=$?
  trap - EXIT
  if ((connected)); then
    if ! timeout 8 adb disconnect "$serial" && ((status == 0)); then status=1; fi
  fi
  if ! remove_owned_avd; then
    printf 'Could not clean up AVD with label %s\n' "$owner" >&2
    ((status != 0)) || status=1
  fi
  if [[ $(kvm_state) != "$kvm_before" ]]; then
    echo 'Host /dev/kvm properties changed; check them before another run' >&2
    ((status != 0)) || status=1
  fi
  if ! rmdir -- "$state"; then
    ((status != 0)) || status=1
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Let Compose finish creation before signal cleanup looks up its container.
(
  trap '' INT TERM
  exec docker compose run --rm -d --service-ports --no-deps --name freetube-smoke-avd \
    --label "$owner" android-emulator
) >/dev/null
cid=$(owned_cid) || fail "Could not identify AVD with label $owner"
[[ -n $cid ]] || fail 'Compose AVD did not start'

adb_port_is_bound() {
  local binding
  binding=$(docker_control port "$cid" 5555/tcp) && [[ $binding == "$serial" ]]
}
adb_port_is_bound || fail 'Could not verify ADB port binding'
connected=1

booted() {
  [[ $(adb_avd get-state 2>/dev/null) == device &&
     $(adb_avd shell getprop sys.boot_completed 2>/dev/null) == 1 ]]
}

wait_for_avd() {
  local root=${1:-no} deadline=$((SECONDS + 180)) running readiness
  while ((SECONDS < deadline)); do
    running=$(docker_control inspect --format '{{.State.Running}}' "$cid") || fail 'Could not inspect smoke container'
    [[ $running == true ]] || fail 'Smoke container stopped'
    [[ $(kvm_state) == "$kvm_before" ]] || fail 'Host /dev/kvm properties changed'
    if booted; then
      [[ $(adb_avd shell am get-current-user) == 0 ]] || fail 'Smoke AVD must use Android user 0'
      if [[ $root == no ]]; then
        readiness=$(docker_control exec "$cid" head -c 16 /home/androidusr/device_status) || fail 'Could not read AVD readiness'
        if [[ $readiness == READY ]]; then return; fi
      elif [[ $(adb_avd shell id -u 2>/dev/null) == 0 ]]; then
        return
      fi
    else
      timeout 8 adb connect "$serial" >/dev/null 2>&1 || true
    fi
    sleep 2
  done
  docker_control logs --tail 40 "$cid" >&2 || true
  fail "Smoke AVD did not become ready: $serial"
}

wait_for_avd
# Restarting adbd can close TCP before adb root receives its reply.
adb_avd root || echo 'ADB root reply lost or rejected; checking root after reconnect' >&2
wait_for_avd yes

docker compose run --rm android-build bash -lc \
  'pnpm install --frozen-lockfile && pnpm run pack:android:core && cd android && ./gradlew assembleDebug'
[[ -s $apk ]] || fail "Debug APK not found: $apk"

# Recheck transport after the build, which can outlast an idle ADB connection.
adb_port_is_bound || fail 'Could not verify ADB port binding after build'
wait_for_avd yes

for check in preflight cold-start settings-sort reload downloads-toggle webview-ua; do
  adb_port_is_bound || fail 'Could not verify ADB port binding before smoke check'
  booted || fail 'Smoke AVD is no longer booted or connected'
  [[ $(adb_avd shell am get-current-user) == 0 ]] || fail 'Smoke AVD must use Android user 0'
  _scripts/android-smoke-test.sh --serial "$serial" --apk "$apk" --test "$check"
done
