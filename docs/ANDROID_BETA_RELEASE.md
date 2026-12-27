# Android beta releases

Pushes to `master` do not create tags or releases. Create and push tags manually from `master`, then publish GitHub prerelease with release notes. `Android Beta Release` builds APK from tagged commit and attaches it without changing release title or notes.

Release tag must point to commit in `origin/master` history that contains this workflow. Publishing draft as prerelease is supported. Saving draft, pushing tag, and editing notes do not trigger build.

- Any valid Git tag name is accepted. Examples: `0.26.1.3`, `v1.2.3-beta.4`, `android/preview`. Tag name does not need to match `package.json`.
- APK filename uses `freetube-<tag>-beta-release.apk`. Workflow replaces characters outside ASCII letters, digits, dots, underscores, and hyphens with hyphens, then limits tag portion to 120 characters.
- Native Android `versionName` equals original tag name. `versionCode` equals workflow run number.
- Application ID is `io.freetubeapp.freetubeandroid`, not nightly ID. Web About still shows shared package version.

Reruns retain version and replace APK on existing release if tagged commit is still in `master` history. Rebases can remove it from that history. Upload failure fails workflow. Workflow never creates missing releases or tags. Version code follows workflow run number, not tag suffix. Check that it increases on first release from `master`. Publish releases in update order and do not move published tags.

## Release title and notes

Use version string as GitHub Release title, for example `0.26.1.1`. Keep release notes short, with `Android` heading and concise change bullets. Add `Upstream` heading and link to matching FreeTube release when upstream changes are included. Format is suggested; workflow does not enforce it.

Workflow does not generate or overwrite release notes.

Signing uses these repository secrets only:

```text
ANDROID_BETA_RELEASE_KEYSTORE_BASE64
ANDROID_BETA_RELEASE_KEYSTORE_PASSWORD
ANDROID_BETA_RELEASE_KEY_ALIAS
ANDROID_BETA_RELEASE_KEY_PASSWORD
```

CI creates temporary signing files, builds production assets and signed release APK through `android-build` Docker service, verifies APK signature, then removes signing files. Nightly workflow and credentials remain separate.

Android permits updates only with matching application ID, signing certificate, and increasing version code. Beta key cannot update installations signed with another key. Do not uninstall existing apps or remove data to bypass this constraint without explicit approval.
