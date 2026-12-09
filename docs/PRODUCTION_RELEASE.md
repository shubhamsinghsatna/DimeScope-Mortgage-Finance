# Production release: DimeScope 2.0.0 (Android)

The order of steps for shipping a Play release with EAS. [RELEASE_CHECKLIST.md](../RELEASE_CHECKLIST.md) has the full Play Console checklist, and [docs/PLAY_STORE_ASSETS.md](PLAY_STORE_ASSETS.md) has the exact Data safety answers.

| | |
|---|---|
| Version | **2.0.0** (`app.json`) |
| versionCode | **3** (EAS keeps it remotely; the `production` profile auto-increments it from 2) |
| Package | `in.tfptechnologies.dimescope` |
| EAS project | `@tfp-technologies/dimescope` |
| Firebase project | `dimescope` |
| Signing | EAS-managed keystore (SHA-1 `5D:B9:BB:FA:7B:31:22:2E:65:C4:E4:C4:28:C5:53:A3:82:B9:62:C6`) |

## 1. Before building

- [ ] On an up-to-date `main` with everything merged:
  ```bash
  git switch main && git pull
  ```
- [ ] Code checks pass:
  ```bash
  pnpm install && pnpm run verify
  ```
- [ ] AdMob IDs and `docs/app-ads.txt` are consistent:
  ```bash
  pnpm run check:ads
  ```
- [ ] The EAS `production` environment has every variable: `ADMOB_ANDROID_APP_ID`, `ADMOB_ANDROID_BANNER_ID`, `ADMOB_ANDROID_NATIVE_ID`, `ADMOB_ANDROID_REWARDED_ID`, `ADMOB_ANDROID_INTERSTITIAL_ID`, `ADMOB_TEST_DEVICE_IDS`, `ADS_ENABLED`, `GOOGLE_SERVICES_JSON` (file), `PRIVACY_POLICY_URL`, `SUPPORT_EMAIL`:
  ```bash
  npx eas-cli@latest env:list production
  ```
- [ ] The EAS keystore SHA-1 above matches the **upload key** certificate in Play Console → Test and release → App integrity → App signing. If it doesn't, Play rejects the bundle.
- [ ] Firebase Remote Config: `update_min_version_code` and `update_latest_version_code` are **0**, so no prompts at launch.
- [ ] Google Analytics is enabled for the `dimescope` Firebase project (Firebase console → Project settings → Integrations).
- [ ] The updated [privacy policy](privacy-policy.html) (effective December 9, 2026) is live at `PRIVACY_POLICY_URL`, and [docs/app-ads.txt](app-ads.txt) is live at `https://<your-domain>/app-ads.txt`.

## 2. Test a release build first

Release builds are minified with R8. Debug and development builds aren't, so test a release build before the Play one. Build the `preview` profile, a release APK signed with the same key, in the **cloud**:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Install it from the link EAS prints. If a debug or dev build is installed, uninstall it first; that erases its local data. Then check:
- [ ] The app opens, and calculators, saving, the Saved tab and planning screens work.
- [ ] A banner and a native ad load ("Test Ad" on test devices).
- [ ] An export plays the rewarded ad and then opens the share sheet.
- [ ] Saving a calculation can show the interstitial.
- [ ] Settings shows "Share usage analytics", and Privacy policy opens.
- [ ] No update prompt appears (Remote Config values are 0).

A local `eas build --local --profile preview` failed in `:app:lintVitalAnalyzeRelease`, and the cause hasn't been found yet. Use cloud builds for release profiles until it's fixed. If you do build locally, export the Firebase file path first: `GOOGLE_SERVICES_JSON="$PWD/google-services.json"`.

## 3. Build the Play bundle

```bash
npx eas-cli@latest build --platform android --profile production
```

- Produces a signed **.aab**, increments versionCode to 3, uses the `production` EAS environment, and sets the `production` update channel.
- The R8 mapping file is inside the .aab, so Play de-obfuscates crash reports on its own.
- Check the versionCode afterwards:
  ```bash
  npx eas-cli@latest build:version:get -p android
  ```

## 4. Upload to Play

**Option A, EAS Submit** (uploads to the `internal` track set in `eas.json`):

```bash
npx eas-cli@latest submit --platform android --profile production --latest
```

The first time, EAS asks for a **Google Play service account JSON key** (Play Console → Setup → API access, with release permissions). EAS stores it, so later submits need no prompt. To build and submit in one step:

```bash
npx eas-cli@latest build --platform android --profile production --auto-submit
```

**Option B, manual:** download the .aab from the EAS build page and upload it in Play Console → Test and release → Internal testing → Create new release.

## 5. Play Console, before promoting to production

- [ ] App content → **Ads**: Yes. **Advertising ID**: Yes (advertising, analytics).
- [ ] **Data safety**: the 2.0.0 answers in [PLAY_STORE_ASSETS.md §D2](PLAY_STORE_ASSETS.md) and [RELEASE_CHECKLIST.md](../RELEASE_CHECKLIST.md). They cover AdMob, Firebase Analytics, Firebase Remote Config and Expo Update.
- [ ] **Release notes**: copy "Release notes: 2.0.0" from [STORE_LISTING.md](../STORE_LISTING.md).
- [ ] Install from the internal testing link. This is the only way to see the **in-app review card** and **Google Play in-app updates**, which only work for Play installs.
- [ ] Promote to **Production**, ideally as a staged rollout (for example 20%), then raise it.

Two Play notices you may see:
- **"Deprecated edge-to-edge APIs"**: comes from React Native and Material library code. It's a warning, and it doesn't block the release.
- **"DEX obfuscation below threshold"**: fixed by R8 in this release, so it should clear once versionCode 3 is processed.

## 6. After release

- **Watch it:** Play Console → Android vitals (crashes, ANRs), Firebase → Analytics (DebugView: `adb shell setprop debug.firebase.analytics.app in.tfptechnologies.dimescope`), and AdMob → Reports.
- **Fix JavaScript bugs without a new build** (EAS Update, `production` channel). Test on `preview` first:
  ```bash
  pnpm run update:preview --message "Fix …"
  ```
  ```bash
  pnpm run update:production --message "Fix …"
  ```
  Add `--rollout-percentage=10` for a gradual rollout. To undo one, run `npx eas-cli@latest update:roll-back-to-embedded`. Native changes (new packages, permissions, SDK upgrades) need a new store build. See the README section "OTA updates".
- **Ask users to update** when the next store version is live: in Firebase Remote Config, set `update_latest_version_code` to its versionCode (optional prompt). Use `update_min_version_code` only to force an update.

## 7. Next release

1. Bump `version` in `app.json` (and `android.versionCode` if you ever build locally with Gradle).
2. Run steps 1–6 again. EAS auto-increments the versionCode.
