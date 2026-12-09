# Google Play release checklist

## 1. Identity & versioning
- [ ] Confirm the Android package name (`in.tfptechnologies.dimescope`; override with `ANDROID_PACKAGE`). **It cannot change after the first upload.**
- [ ] Set `version` in `app.json` (user-visible, e.g. 2.0.0). EAS keeps the versionCode remotely (`appVersionSource: remote`) and the `production` profile auto-increments it on every build (check with `npx eas-cli build:version:get -p android`). For a local Gradle build, set `android.versionCode` in `app.json` (or `ANDROID_VERSION_CODE`) above every versionCode already uploaded.
- [ ] Replace placeholder assets if desired: `assets/icon.png`, adaptive icon layers, `splash-icon.png`.

## 2. Signing
- [ ] Enroll in **Play App Signing** (recommended).
- [ ] Generate an upload key. With EAS (`eas credentials`), or locally with `keytool -genkeypair -v -storetype PKCS12 -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
- [ ] Never commit keystores or passwords (`*.jks`, `*.keystore`, `.env` and `.env.*` are git-ignored; only `.env.example` is committed).

## 3. Production AdMob setup (from 2.0.0; skip only for an `ADS_ENABLED=false` build)
- [ ] Create the app in AdMob (Android; link it to the Play listing if the app is already live) and copy the **App ID** into `ADMOB_ANDROID_APP_ID` in `.env` (create it with `cp .env.example .env`).
- [ ] Create ad units: **Banner** (used as an adaptive anchored banner), **Native advanced**, **Rewarded** and **Interstitial**. Copy them into `ADMOB_ANDROID_BANNER_ID`, `ADMOB_ANDROID_NATIVE_ID`, `ADMOB_ANDROID_REWARDED_ID` and `ADMOB_ANDROID_INTERSTITIAL_ID` in `.env` (and in the EAS `production` environment for EAS builds).
- [ ] **Privacy & messaging**: create and **publish** a European regulations (GDPR) message and a US state regulations message for this app. Without a published message, users in those regions can't consent and see no ads.
- [ ] Blocking controls: set the maximum ad content rating to **PG** (the code also requests PG). Consider blocking sensitive categories that don't suit a finance app, such as gambling and get-rich-quick.
- [ ] Publish **app-ads.txt** at the root of the developer website listed in Play Console (template: [docs/app-ads.txt](docs/app-ads.txt), with your `pub-` ID filled in), then verify it in AdMob.
- [ ] Add your own phone as an AdMob test device. Never click your own live ads.
- [ ] Verify release builds do **not** use test IDs: `pnpm run check:ads` passes, and Settings → About does not say "Test ads enabled".

## 4. Build
Local (the chosen path; the upload key must be configured as in the README):
```bash
pnpm run verify
pnpm run prebuild:android            # regenerates android/ (re-create android/local.properties afterwards)
pnpm run build:android:release       # runs check:ads, then ./gradlew bundleRelease
```
- [ ] The bundle is at `android/app/build/outputs/bundle/release/app-release.aab`. Check its `versionCode` is higher than every upload so far.

## 5. Play Console: policy declarations

### Version 1.0.0 (no ads)
- [ ] **Privacy policy URL**: host [docs/privacy-policy.html](docs/privacy-policy.html) publicly (e.g. on tfptechnologies.in) and set `PRIVACY_POLICY_URL`.
- [ ] **Ads**: "No, my app does not contain ads."
- [ ] **Advertising ID**: "No" (the `AD_ID` permission is removed while `ADS_ENABLED` is off).
- [ ] **Data safety**: "Does your app collect or share any of the required user data types?" → **No**. Data never leaves the device; exports happen only when the user chooses to share a file. No account, so no account-deletion URL is needed.

### Version 2.0.0 and later (ads, analytics, update notices)
- [ ] Upload the updated [privacy policy](docs/privacy-policy.html) to the same public URL **before** 2.0.0 goes live (the 1.0.0 policy promised this). Then set Ads = Yes and Advertising ID = Yes (purposes: advertising, analytics). Exact answers are in [docs/PLAY_STORE_ASSETS.md](docs/PLAY_STORE_ASSETS.md) §D2.
- [ ] **Data safety form**: suggested answers (verify against current SDK documentation):
  - Data collected by the app itself: **None.** Financial inputs stay on the device and are not transmitted.
  - Data collected by Google Analytics for Firebase (only while "Share usage analytics" is on): app interactions, device or other IDs (app-instance ID, Firebase installation ID; advertising-ID collection is off), app info and performance (diagnostics). Purpose: analytics. Collected, not shared. Optional for users (they can turn it off).
  - Data collected by Firebase Remote Config: device or other IDs (Firebase installation ID). Purpose: app functionality (update notices). Collected, not shared.
  - Data collected by Expo Update (`expo-updates`): device or other IDs (the random EAS client ID), app info and performance (crash logs: the last launch error text, sent once). Purpose: app functionality. Collected by Expo as a service provider, so not "shared". Check https://docs.expo.dev/eas-update/store-privacy-declarations/ before submitting.
  - Data collected by the Google Mobile Ads SDK: device or other IDs (advertising ID), approximate location derived from IP, app interactions, diagnostics, and crash logs. Purposes: advertising or marketing, analytics, fraud prevention. Shared with Google.
  - Data encrypted in transit: yes (SDK uses HTTPS). Users can request deletion: in-app local deletion controls; ad data is subject to Google's controls.

### Both versions
- [ ] **Financial features declaration**: select that the app provides *financial calculators / informational tools only* and offers no loans, banking, investing, crypto or credit products.
- [ ] **Target audience**: 18+ (or 13+ general audience, not designed for children). Do not opt into the Families program.
- [ ] **Content rating** (IARC questionnaire): reference / utility, no user-generated content.
- [ ] **Permissions review** (v1, verified from the built APK): INTERNET, ACCESS_NETWORK_STATE, WAKE_LOCK, POST_NOTIFICATIONS (asked only when a reminder is turned on), RECEIVE_BOOT_COMPLETED, VIBRATE, plus launcher-badge and Google Play install-referrer/messaging permissions that libraries declare (unused). No AD_ID in v1. Location, contacts, camera, microphone, storage and overlay permissions are explicitly removed.

## 6. Store listing
- [ ] Title, short and full description, keywords (see [STORE_LISTING.md](STORE_LISTING.md))
- [ ] Phone screenshots (at least 2, 16:9 or 9:16, 1080×1920 recommended): Home, Mortgage results, amortization chart, comparison, debt payoff, dark mode
- [ ] Feature graphic 1024×500 (base art: `assets/store/feature-graphic-base.png`; add the title in a design tool)
- [ ] App icon 512×512 (export from `assets/icon.png`)
- [ ] Category: **Finance**. Contact email (`SUPPORT_EMAIL`) and website.

## 7. Testing tracks
- [ ] Internal testing: install from Play, run through the smoke test below on 2+ devices (small and large screen, Android 10 and 15+)
- [ ] Closed testing (required for new personal developer accounts: 12+ testers for 14 days before production access)
- [ ] Pre-launch report: review crashes and accessibility warnings

### Smoke test
1. First launch (fresh install): consent message (EEA/US-state test geography), Home renders, no crash in airplane mode
2. Mortgage: $400k, $80k down, 6.5%, 30 yr → $2,672.62/mo; save "My First House"; change to 5.75%; save; Compare; export comparison PDF
3. Extra payments $200/mo → interest saved shown
4. Saved tab: rename, duplicate, pin, delete
5. Settings: dark mode, hide cents, backup → restore, erase all data
6. Reminders: enable one (permission prompt appears only now); deny permission → friendly message
7. Airplane mode: every calculator works; banners collapse

## 8. Release
- [ ] **In-app updates**: once a new version is live in Production, users on older versions see Google Play's update dialog at launch (flexible: downloads in the background, then the app restarts). Settings → "Check for updates" triggers it manually. It only works for installs from Google Play. To test it, install an older build from an internal testing track, then publish a higher `versionCode` to the same track.
- [ ] Production rollout (staged 10% → 50% → 100%)
- [ ] Release notes (see STORE_LISTING.md)
- [ ] Update the tax rule tables each year when the IRS publishes the next Revenue Procedure (usually October/November), bump `TAX_RULES_VERSION`, and add tests that reproduce the published tables
