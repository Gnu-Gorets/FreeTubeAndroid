# Development workflow

## Host checks

Run from repository root with pnpm version in `package.json`:

```bash
pnpm install --frozen-lockfile
pnpm run lint
pnpm run lint-json
pnpm run lint-yml
pnpm run checkforbadtemplates
```

Use `pnpm dev` for Electron and `pnpm dev:web` for browser development.

## Android builds

Build and package Android in Docker:

```bash
docker compose run --rm android-build bash -lc \
  'pnpm install --frozen-lockfile && pnpm run pack:android:core && \
   cd android && ./gradlew assembleDebug assembleDebugAndroidTest'
```

Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`. Do not edit generated files in `android/app/src/main/assets/` or `dist/`.

## Android smoke on GitHub

`Android Smoke` runs on pull requests into `master` and pushes to `master`, including merges. It builds debug APK in Docker and tests it on disposable Android emulator. Download `android-smoke-<attempt>` from workflow run for logs and screenshots. Artifacts expire after seven days.

## Android device checks

Before device tests, verify authorization and active user:

```bash
adb devices -l
adb get-state
adb shell am get-current-user
```

Continue only for one authorized physical device in state `device` with active user `0`. Do not use work profiles or change system display settings. With approval to install and test, pass `--user 0` when installing or launching FreeTube Android:

```bash
adb install --user 0 -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start --user 0 -n io.freetubeapp.freetubeandroid/.MainActivity
```

For local smoke tests, select test device explicitly. Smoke tests can install builds and change app state. Get approval before running them on devices with user data.

```bash
_scripts/android-smoke-test.sh --serial SERIAL --test cold-start
```
