# Development workflow

## Prerequisites

- Node.js and `pnpm` compatible with lockfile.
- JDK 17 for Android builds.
- Android SDK with API 36 and Android build tools 36.0.0.
- `adb` on `PATH` for Android installation, logs, and smoke tests.
- `ffmpeg` on `PATH` for 720p/15 fps Android screen recordings.

## JavaScript setup

```bash
pnpm install
```

Run Electron development mode:

```bash
pnpm dev
```

Run browser/PWA development mode:

```bash
pnpm dev:web
```

Run main checks:

```bash
pnpm run lint
pnpm run lint-json
pnpm run lint-yml
pnpm run checkforbadtemplates
```

Useful host packaging commands:

```bash
pnpm run pack
pnpm run pack:web
```

Build Android packaging in Docker. This workflow uses production web assets, even for `assembleDebug`, so installed APK does not contain development source maps:

```bash
docker compose run --rm android-build bash -lc \
  'pnpm install --frozen-lockfile && \
   pnpm run pack:android:core && \
   cd android && ./gradlew assembleDebug'
```

`pack:android:dev` is reserved for WebView debugging. Do not use it for normal APK installation or performance testing.

Build local unsigned nightly release:

```bash
docker compose run --rm android-nightly
```

This uses nightly application ID and `package.json` version with `-nightly.local` suffix. For signing and GitHub nightly release setup, see `docs/ANDROID_NIGHTLY_SIGNING.md`.

## Android build and install

Build from repository root with documented Docker workflow:

```bash
docker compose run --rm android-build bash -lc \
  'pnpm install --frozen-lockfile && \
   pnpm run pack:android:core && \
   cd android && ./gradlew assembleDebug'
```

Install resulting APK from host with `adb` only after required device checks. debug APK is `android/app/build/outputs/apk/debug/app-debug.apk`. Stable application ID is `io.freetubeapp.freetubeandroid`; nightly application ID is `io.freetubeapp.freetubeandroid.nightly`.

### Build reproducibility

Android builds are functionally reproducible with documented Docker and toolchain workflow, but byte-for-byte APK reproducibility is not currently guaranteed. generated `assets/web.js` output/source map can differ between equivalent builds. Do not commit generated build output; validate functional artifacts with `assembleDebug` and device smoke tests.

### F-Droid dependency checks

F-Droid's `gradlew-fdroid --write-verification-metadata sha256 help` report includes dependencies used only by build and test tools. For example, Android Gradle Plugin pulls `io.opencensus:opencensus-api` and `io.opencensus:opencensus-proto` into host test tools through Unified Test Platform. Tracker flags in this report do not show whether those dependencies ship in APKs.

Check release runtime dependencies from repository root:

```bash
docker compose run --rm android-build bash -lc \
  'cd android && ./gradlew :app:dependencyInsight \
   --configuration releaseRuntimeClasspath --dependency io.opencensus'
```

For debug builds, use `debugRuntimeClasspath`. To verify APK contents, extract every `classes*.dex` file from each APK and use `$ANDROID_HOME/build-tools/36.0.0/dexdump` in Docker. Check class descriptors for `Lio/opencensus/`.

If neither check finds OpenCensus, report both results in F-Droid RFP. Do not exclude host test dependencies just to clear report flags.

## Required physical test device

Android work must use connected physical test phone whenever available. Android has main personal and work profiles; all Android interaction through `adb` must use personal profile (`user 0`), never work profile.

Before Android work or validation, run:

```bash
adb devices -l
adb get-state
adb shell am get-current-user
```

physical phone must be present with state `device`, and `adb shell am get-current-user` must print `0`. If it is missing, unlock phone, confirm USB debugging authorization dialog, reconnect USB, and do not claim Android validation is complete until ADB is working. Switch to personal profile before any `adb` install, launch, log collection, or test command.

Install and launch on connected phone:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n io.freetubeapp.freetubeandroid/.MainActivity
```

Collect native and WebView logs when diagnosing Android behavior:

```bash
adb logcat -c
adb logcat -v brief
```

## Android smoke test

repository includes device-driven smoke test. Do not change phone-level Android display scale. Set scale only inside development app through its `UI Scale` setting, which smoke test normalizes to `100%`.

Before every smoke test run:

1. Use phone's existing Android display scale without changing it.
2. Keep phone unlocked for `unlocked` suite.

```bash
adb devices -l
adb shell am get-current-user
_scripts/android-smoke-test.sh --serial ZY32KFTHMV --suite unlocked
```

smoke script also checks that active Android user is personal profile `0`, installs APK for `user 0`, and records run at 720p/15 fps as `screen.mp4`. It does not change Android system display scale. It returns `77` when `adb` or device is unavailable. Its artifacts are written under ignored `tmp/android-smoke/`.

smoke test can run smaller test or suite when debugging:

```bash
_scripts/android-smoke-test.sh --test cold-start
_scripts/android-smoke-test.sh --suite locked
```

### Local Docker emulator smoke

On Linux x86_64 with local Docker Engine 28.0.0 or newer, Docker Compose, GNU `timeout`, `adb`, and `/dev/kvm` access, run from repository root:

```bash
_scripts/android-emulator-smoke.sh
```

This starts disposable Android 14 from Compose profile `android-smoke` with ADB on `127.0.0.1:15555`, builds debug APK in Docker, and runs `preflight`, `cold-start`, `settings-sort`, `reload`, `downloads-toggle`, and `webview-ua`. It stops at first failure, removes its container, and keeps artifacts in `tmp/android-smoke/`. These UI checks do not require access to remote services. `cold-start` checks for native crashes and fails if screenshot capture fails or produces no data. Check `cold-start.png` for rendered FreeTube UI. No Android Studio or physical phone is used by this command.

Do not start this profile directly on older Docker engines. These versions do not guarantee loopback port isolation.

This route uses third-party image `budtmo/docker-android:emulator_14.0_v3.9.1-p3`, which attempts to change owner of its `/dev/kvm` node. Runner checks host node properties before smoke and at exit. Run only where this is acceptable. Emulator smoke does not replace physical-device validation or cover Android 16 behavior.

### GitHub Actions smoke

`Android Smoke` runs Compose smoke for pull requests into `development` or `master` and pushes to either branch, including merges. `master` needs its own copy of workflow and Compose runner. Download `android-smoke-<attempt>` from workflow run for screenshots and logs, including after test failures. `Android Smoke Comment` posts this link only on matching open pull requests into `development`. Links expire after 7 days. `webview-ua` checks that Android WebView reports desktop Linux User-Agent without Android or Mobile markers. This protects SABR User-Agent workaround without testing live playback.

## Master sync

`Sync master with upstream` runs from default branch (`development`). It rebases fork `master` on upstream `master` only after both Android workflows land on fork `master`. Verify first run with manual dispatch from `development`. `PUSH_TOKEN` needs write access to fork `master`. Branch protection must permit workflow updates. Conflicts and concurrent pushes stop sync without overwriting remote changes.

## Android manual test recording

Record manual tests at 720p/15 fps and press Ctrl-C when finished:

```bash
_scripts/android-screen-record.sh --serial ZY32KFTHMV
```

Recordings are written under ignored `tmp/android-screen-record/`. Use `--output PATH` to choose another file.

## Change workflow

1. Read `docs/ARCHITECTURE.md` and this file before changing code.
2. Inspect nearest existing implementation and all callers before adding new helper or platform branch.
3. For Android changes, check required ADB device first and use physical phone for validation.
4. Regenerate Android assets with `pnpm run pack:android:core` for normal builds, or `pnpm run pack:android:dev` only for explicit WebView debugging; do not hand-edit generated bundle files.
5. Run smallest relevant lint/build/smoke checks and report any check skipped because device or environment was unavailable.
6. Keep generated output, local data, and logs out of commits.
