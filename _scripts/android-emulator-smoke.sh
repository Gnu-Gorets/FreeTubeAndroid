#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")/.."

serial=127.0.0.1:15555
apk=android/app/build/outputs/apk/debug/app-debug.apk

fail() { printf '%s\n' "$*" >&2; exit 1; }
kvm_state() { stat -Lc '%a:%u:%g:%t:%T' /dev/kvm; }
adb_avd() { timeout 8 adb -s "$serial" "$@"; }

docker_host=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
[[ $docker_host == unix://* && ${DOCKER_HOST:-unix://} == unix://* ]] || fail 'Local Docker socket required'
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
  id=$(docker container ls --all --no-trunc --quiet --filter "label=$owner") || return 1
  [[ -z $id || $id =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s' "$id"
}

remove_owned_avd() {
  local cid remaining
  cid=$(owned_cid) || return 1
  if [[ -z $cid ]] || docker rm -f "$cid" >/dev/null; then return; fi
  remaining=$(owned_cid) && [[ -z $remaining ]]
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
[[ $(docker port "$cid" 5555/tcp) == "$serial" ]] || fail 'Unexpected ADB port binding'
connected=1

booted() {
  [[ $(adb_avd get-state 2>/dev/null) == device &&
     $(adb_avd shell getprop sys.boot_completed 2>/dev/null) == 1 ]]
}

wait_for_avd() {
  local root=${1:-no} deadline=$((SECONDS + 180))
  while ((SECONDS < deadline)); do
    [[ $(docker inspect --format '{{.State.Running}}' "$cid") == true ]] || fail 'Smoke container stopped'
    [[ $(kvm_state) == "$kvm_before" ]] || fail 'Host /dev/kvm properties changed'
    if booted; then
      [[ $(adb_avd shell am get-current-user) == 0 ]] || fail 'Smoke AVD must use Android user 0'
      if [[ $root == no ]]; then
        if [[ $(docker exec "$cid" head -c 16 /home/androidusr/device_status 2>/dev/null) == READY ]]; then return; fi
      elif [[ $(adb_avd shell id -u 2>/dev/null) == 0 ]]; then
        return
      fi
    else
      timeout 8 adb connect "$serial" >/dev/null 2>&1 || true
    fi
    sleep 2
  done
  docker logs --tail 40 "$cid" >&2 || true
  fail "Smoke AVD did not become ready: $serial"
}

wait_for_avd
# Restarting adbd can close TCP before adb root receives its reply.
adb_avd root || echo 'ADB root reply lost or rejected; checking root after reconnect' >&2
wait_for_avd yes

docker compose run --rm android-build bash -lc \
  'pnpm install --frozen-lockfile && pnpm run pack:android:core && cd android && ./gradlew assembleDebug'
[[ -s $apk ]] || fail "Debug APK not found: $apk"

for check in preflight cold-start settings-sort reload downloads-toggle; do
  [[ $(docker port "$cid" 5555/tcp) == "$serial" ]] && booted &&
    [[ $(adb_avd shell am get-current-user) == 0 ]] || fail 'Smoke AVD is no longer ready'
  _scripts/android-smoke-test.sh --serial "$serial" --apk "$apk" --test "$check"
done
