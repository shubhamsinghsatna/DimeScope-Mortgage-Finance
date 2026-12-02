# Google Play release checklist

## 1. Identity & versioning
- [ ] Confirm the Android package name (`in.tfptechnologies.dimescope`; override with `ANDROID_PACKAGE`). **It cannot change after the first upload.**
- [ ] Set `version` in `app.config.ts` (user-visible, e.g. 1.0.0) and increment `ANDROID_VERSION_CODE` (integer) for every upload. EAS can auto-increment with `"autoIncrement": true` in `eas.json`.
- [ ] Replace placeholder assets if desired: `assets/icon.png`, adaptive icon layers, `splash-icon.png`.

## 2. Signing
- [ ] Enroll in **Play App Signing** (recommended).
- [ ] Generate an upload key. With EAS (`eas credentials`), or locally with `keytool -genkeypair -v -storetype PKCS12 -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
- [ ] Never commit keystores or passwords (`*.jks`, `*.keystore` and `.env*.local` are git-ignored).

## 3. Production AdMob setup (version 2 only — skip while `ADS_ENABLED` is off)
- [ ] Create the app in AdMob and copy the **App ID** → `ADMOB_ANDROID_APP_ID`.
- [ ] Create ad units: adaptive banner, native advanced, rewarded → `ADMOB_ANDROID_BANNER_ID`, `ADMOB_ANDROID_NATIVE_ID`, `ADMOB_ANDROID_REWARDED_ID`.
- [ ] **Privacy & messaging**: publish a GDPR consent message and a US state regulations (CCPA/CPRA and similar) message for this app.
- [ ] Set the content rating maximum to match the app (the code requests `PG`).
- [ ] Publish **app-ads.txt** on the developer website listed in Play Console (`google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`), then verify it in AdMob.
- [ ] Verify release builds do **not** use test IDs (Settings → About must not say "test ads"), and never click your own live ads. Register test devices for QA.

## 4. Build
```bash
npx eas-cli@latest build --platform android --profile production   # produces an .aab
```
or locally: `npx expo prebuild -p android --clean && cd android && ./gradlew bundleRelease` (with signing configured).
- [ ] Run `pnpm run verify` before every release build.

## 5. Play Console: policy declarations

### Version 1.x (no ads)
- [ ] **Privacy policy URL**: host [docs/privacy-policy.html](docs/privacy-policy.html) publicly (e.g. on tfptechnologies.in) and set `PRIVACY_POLICY_URL`.
- [ ] **Ads**: "No, my app does not contain ads."
- [ ] **Advertising ID**: "No" (the `AD_ID` permission is removed while `ADS_ENABLED` is off).
- [ ] **Data safety**: "Does your app collect or share any of the required user data types?" → **No**. Data never leaves the device; exports happen only when the user chooses to share a file. No account, so no account-deletion URL is needed.

### Version 2 (with AdMob), when ads are added
- [ ] Update the privacy policy *before* release (it promises this), then set Ads = Yes and Advertising ID = Yes.
- [ ] **Data safety form**: suggested answers (verify against current SDK documentation):
  - Data collected by the app itself: **None.** Financial inputs stay on the device and are not transmitted.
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
