# Android build

Use Docker for Node.js, pnpm, JDK, and Android SDK. Host `adb` is for device installation and tests only.

## Build

```bash
docker compose build android-build
docker compose run --rm android-build bash -lc \
  'pnpm install --frozen-lockfile && \
   pnpm run pack:android:core && \
   cd android && ./gradlew assembleDebug'
```

APK output:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Build local nightly release APK:

```bash
docker compose run --rm android-nightly
```

Output:

```text
android/app/build/outputs/apk/release/app-release-unsigned.apk
```

Output is unsigned when `android/keystore.properties` is absent. When that file exists, Gradle signs release APK with configured local credentials.

## Install on device

Keep `adb` on host. Use host `pnpm` only for JavaScript and static checks. Keep Android packaging and Gradle builds in Docker.

Before device interaction, confirm authorized device and active user `0`:

```bash
adb devices -l
adb get-state
adb shell am get-current-user
```

Install for user `0`:

```bash
adb install --user 0 -r android/app/build/outputs/apk/debug/app-debug.apk
```

Connected device is not required to build APK. Report device validation separately when no device is available.

## Toolchain

Docker image provides:

- Node.js 24;
- pnpm 12.3.4;
- JDK 17;
- Android platform 36;
- Android build tools 36.0.0;
- Android platform-tools.

These versions match current Android project configuration. Change them together with `android/app/build.gradle.kts`, not independently.

Gradle cache, pnpm store, and Android debug keystore use Docker named volumes. Repository and generated Android assets are bind-mounted into `/workspace`.
