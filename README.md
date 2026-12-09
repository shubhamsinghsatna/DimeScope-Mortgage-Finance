# DimeScope: Mortgage & Finance

An offline-first personal-finance calculator app for people in the United States, built with **React Native + Expo + TypeScript**. DimeScope includes **63 calculators** across mortgages, loans & debt, savings & investing, retirement, income & taxes, and budgeting, plus planning tools: goals, budget tracker, net-worth snapshots, and a loan tracker.

> All calculations run on the device. No account, backend, cloud database, or paid API is used. Saved data lives in a local SQLite database.

---

## Highlights

| Area | What's included |
|---|---|
| Mortgage & home (18) | Mortgage (PITI + PMI), amortization, extra payments, biweekly, refinance, affordability, offer comparison, points, ARM with caps, interest-only, PMI/FHA MIP/VA funding fee, rent vs. buy, home equity & LTV, HELOC, down-payment planner, closing costs & cash to close, sale proceeds, rental property |
| Loans & debt (12) | Loan, auto (trade-in/negative equity/sales tax), personal (estimated APR), student, credit card payoff, minimum payments, snowball, avalanche, consolidation, balance transfer, DTI, loan comparison |
| Savings & investing (15) | Compound interest, recurring investing, lump sum, investment goal, high-yield savings, CD (APY ↔ APR), emergency fund, college (529 label), inflation, real return, ROI, CAGR, DCA, dividends, Rule of 72 |
| Retirement (4) | Retirement planner, 401(k) with match, IRA/Roth growth, FIRE |
| Income & taxes (8) | Salary ↔ hourly, overtime, take-home pay (manual or bracket estimate), federal income tax (TY2025/2026 IRS tables), state tax (verified no-wage-tax states + labeled manual mode), self-employment tax, raise, income growth |
| Budget & planning (6 + tools) | Budget planner, 50/30/20, net worth (+ dated snapshots), savings goal, subscriptions (+ renewal reminders), emergency budget; goal dashboard, budget tracker, net-worth tracker, loan tracker |
| Platform features | Offline search with synonyms & typo tolerance, favorites, recently used (IDs only), saved scenarios (rename, duplicate, pin, delete), side-by-side comparison, PDF & CSV export, JSON backup/restore, local reminders, light/dark themes, glossary |
| Monetization | Google AdMob via `react-native-google-mobile-ads`: adaptive banners and labeled native ads across browsing and results screens, a rewarded ad before every PDF/CSV export or shared summary, an interstitial after saving a calculation (at most once every 2 minutes), Google UMP consent. Ads never block calculations, and exports go ahead when no ad is available. |

---

## Tech stack

| Concern | Choice |
|---|---|
| Runtime | Expo SDK **58** (React Native 0.88, React 19.3, New Architecture), development builds |
| Language | TypeScript 6, `strict` + `noUncheckedIndexedAccess` |
| Navigation | Expo Router (file-based, `src/app`) with a 5-tab layout |
| State | Zustand (app state, drafts), React Hook Form (forms), Zod 4 (validation) |
| Storage | `expo-sqlite` with versioned migrations and typed repositories |
| Precision | `decimal.js` (34 significant digits) for all amortizing-loan math |
| Charts | Custom `react-native-svg` charts (donut, line/area, bar/stacked) sharing pure geometry with the PDF renderer |
| Icons | `lucide-react-native` |
| Export | `expo-print` (PDF), `expo-file-system` + `expo-sharing` (CSV/JSON) |
| Ads | `react-native-google-mobile-ads` v17 + UMP |
| Analytics, update notices | React Native Firebase v27: Analytics + Remote Config (Android) |
| Tests | Jest (`jest-expo`), React Native Testing Library v14, real SQLite via `node:sqlite` |

Why custom SVG charts? Third-party chart libraries either require Skia (large native dependency) or lag behind new React Native releases. The required charts are simple, and owning the geometry lets the PDF export draw identical charts offline.

---

## Getting started

### Prerequisites
- Node.js 24 (CI uses 24) and pnpm 12 (pinned via `packageManager` in package.json; `corepack enable` picks it up)
- Android Studio / Android SDK (API 36 platform), **JDK 17**
- An Android emulator or device with USB debugging

### Install
```bash
pnpm install
```

### Run tests and checks
```bash
pnpm run verify       # typecheck + lint (zero warnings) + all tests
pnpm test             # Jest only
pnpm run typecheck
pnpm run lint
```

### Branching and pull requests
- `main` is the release branch. **Never push to `main` directly**; every change goes through a pull request.
- Branch from the latest `main` with a prefix that describes the change: `feature/…`, `fix/…`, `chore/…`, `docs/…`.
- Open a PR into `main`. [.github/workflows/pr-checks.yml](.github/workflows/pr-checks.yml) runs two checks on every PR, and both must pass before merging:
  - **Typecheck, lint & tests:** `tsc`, ESLint with zero warnings, and the full Jest suite.
  - **Expo doctor & web build:** `expo-doctor` and a web export that bundles every route.
- To enforce this on GitHub, protect `main` (Settings → Branches): require a pull request and require both checks to pass.

### Run on Android (development build)
AdMob is a native module, so the app runs in a **development build** — not Expo Go. (In Expo Go the app still works; ads are simply disabled.)

```bash
# Build and install a debug development build on a connected device/emulator
npx expo run:android

# Later, just start the dev server
npm start
```

Windows note: set `JAVA_HOME` to a JDK 17 install (e.g. `C:\Program Files\Java\jdk-17`) before building.

### Run in a web browser (for development)
```bash
npx expo start --web
```
On web there are no ads (the AdMob SDK is native-only). Data is stored in the browser with SQLite (OPFS). That requires cross-origin isolation headers, which `metro.config.js` sets for the dev server and the `expo-router` plugin in `app.json` sets for hosted builds. Only one browser tab can have the database open at a time, so a second tab shows empty lists.

### Build an APK manually
```bash
npx expo prebuild --platform android --clean
cd android
./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
```

### Release build (Android App Bundle)
Recommended: **EAS Build** (handles signing in the cloud):
```bash
npx eas-cli@latest build --platform android --profile production
```
Local alternative: [plugins/withReleaseSigning.js](plugins/withReleaseSigning.js) signs release builds with the upload key when `DIMESCOPE_UPLOAD_STORE_FILE`, `DIMESCOPE_UPLOAD_STORE_PASSWORD`, `DIMESCOPE_UPLOAD_KEY_ALIAS` and `DIMESCOPE_UPLOAD_KEY_PASSWORD` are set in your **user-level** `gradle.properties` (`$GRADLE_USER_HOME`), never in the repo. Then:
```bash
cd android && ./gradlew bundleRelease   # app/build/outputs/bundle/release/app-release.aab
```
**Code shrinking (R8).** Release builds are minified, obfuscated and resource-shrunk (`expo-build-properties` in `app.json`: `enableMinifyInReleaseBuilds`, `enableShrinkResourcesInReleaseBuilds`). Play needs this for its code-optimization check. The R8 mapping file is packed into the `.aab`, so Play Console de-obfuscates crash reports without a separate upload. Debug and development builds aren't minified, so test R8 with a `preview` or `production` build.

Play's "deprecated edge-to-edge APIs" notice (`setStatusBarColor`, `setNavigationBarColor`, display-cutout modes) refers to code inside React Native and Google's Material library, not DimeScope's. The app only sets light or dark status bar icons with `expo-status-bar`. The notice is a warning, it doesn't block publishing, and it goes away as those libraries update.

Step-by-step production release with EAS: [docs/PRODUCTION_RELEASE.md](docs/PRODUCTION_RELEASE.md). See [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) before publishing.

---

## AdMob configuration

**Ads are on from version 2.0.0** (version 1.0.0 had none). `ADS_ENABLED=false` builds the app without them: [react-native.config.js](react-native.config.js) then keeps the AdMob SDK out of the native app, the `AD_ID` permission is removed, and the ad settings are hidden.

Production IDs live in a git-ignored **`.env`** file. Copy [.env.example](.env.example) to `.env` and fill it in:
```bash
cp .env.example .env
```
Expo loads `.env` for `expo prebuild`, `expo start` and the config embedded during the Gradle build. Static settings live in [app.json](app.json); [app.config.ts](app.config.ts) extends it and reads the variables below, and values set in your shell override `.env`. EAS builds do not upload `.env`, so the same variables are stored as EAS environment variables in `development`, `preview` and `production` (`eas env:list --environment production`); every EAS profile builds with the real ad units. Keep a copy of your `.env` somewhere safe: it is not in git, but you can always re-copy the IDs from the AdMob console.

| Variable | Purpose |
|---|---|
| `ADMOB_ANDROID_APP_ID` | AdMob **App ID** (`ca-app-pub-…~…`). Baked into the Android manifest at prebuild. |
| `ADMOB_ANDROID_BANNER_ID` | Adaptive banner unit (`ca-app-pub-…/…`) |
| `ADMOB_ANDROID_NATIVE_ID` | Native ad unit |
| `ADMOB_ANDROID_REWARDED_ID` | Rewarded unit, played before every export |
| `ADMOB_ANDROID_INTERSTITIAL_ID` | Interstitial unit, shown after saving a calculation |
| `ADMOB_IOS_*` | iOS equivalents |
| `ADS_ENABLED=false` | Build without ads |
| `ADMOB_TEST_DEVICE_IDS` | Comma-separated AdMob test device IDs (from logcat). Real ads on these phones are labelled "Test Ad" and are safe to tap |

Behavior:
- **Every build uses the production ad units**, development builds included ([src/services/ads/adConfig.ts](src/services/ads/adConfig.ts)). There are no test-unit switches.
- **All IDs come from the environment** (`.env` locally, EAS environment variables for EAS builds). The project contains no fallback or sample IDs.
- A missing unit ID **disables that placement**. A missing App ID builds the app **without the ad SDK** (app.config.ts and react-native.config.js agree), so it can't crash, and `check:ads` fails.
- **Release guard:** `pnpm run check:ads` fails if ads are wanted but an ID is missing or malformed, the IDs come from different AdMob accounts, or they don't match the publisher in `docs/app-ads.txt` (which also catches sample IDs). `pnpm run build:android:release` runs it first, so always build the Play bundle with that script.
- Never click your own production ads. Add every test phone to `ADMOB_TEST_DEVICE_IDS` (and in AdMob → Settings → Test devices) so its ads are labelled "Test Ad".

Consent: on launch (after the UI is interactive) the app calls UMP `gatherConsent()`, initializes the SDK **only if `canRequestAds` is true**, sets a PG content rating, and requests non-personalized ads when the user enables *Limit ad personalization* or declines personalization in the consent form. Configure your GDPR and US state-privacy messages in the AdMob console (**Privacy & messaging**).

---

## Firebase (Analytics + Remote Config)

Firebase project `dimescope`, Android app `in.tfptechnologies.dimescope`. Android only for now (iOS would need `GoogleService-Info.plist` and dynamic frameworks).

**Setup.** Download `google-services.json` from the Firebase console (Project settings → Your apps) and point `GOOGLE_SERVICES_JSON` at it:

| Where | How |
|---|---|
| Local (`.env`) | Put the file in the project root (git-ignored) and set `GOOGLE_SERVICES_JSON=./google-services.json` |
| EAS builds | EAS **file** variable `GOOGLE_SERVICES_JSON` in the development, preview and production environments |
| Local EAS builds (`eas build --local`) | They don't download file variables and don't copy git-ignored files, so export an absolute path first: `GOOGLE_SERVICES_JSON="$PWD/google-services.json" npx eas-cli build --local …` |

Without it, the Firebase SDK isn't linked at all (`app.config.ts` and `react-native.config.js` agree), the app has no analytics, and launch falls back to Google Play's own update check.

**Analytics** (`src/services/analytics/analytics.ts`):
- Collection starts **off** and consent mode starts **denied** (`firebase.json`). The app turns collection on only while Settings → "Share usage analytics" is on (default on), and grants consent only after Google's consent message (UMP) allows it. Advertising-ID collection is off.
- Events: screen views (record ids replaced by `:id`), `calculator_view`, `calculation_saved`, `export_completed` (format), `update_prompt_shown`, `update_prompt_action` and `review_requested`. **Never add parameters that could carry entered values, names or notes.**
- To watch events live from a development build: `adb shell setprop debug.firebase.analytics.app in.tfptechnologies.dimescope`, then Firebase console → Analytics → DebugView.

**Store update via Remote Config** (`src/services/remoteConfig/remoteConfig.ts`, `src/services/updates/storeUpdate.ts`). Create these parameters in Firebase console → Remote Config, then publish:

| Parameter | Type | Effect |
|---|---|---|
| `update_min_version_code` | Number | Builds with a lower versionCode get an **Update required** dialog that can't be dismissed |
| `update_latest_version_code` | Number | Builds with a lower versionCode get an **Update available** dialog once per version ("Not now" hides it until a higher value) |
| `update_title`, `update_message` | String | Optional custom dialog text (empty = built-in text) |

- The value is Android `versionCode`, not the version name: 2.0.0 is **3** (EAS's remote counter; check with `npx eas-cli build:version:get -p android`). After a new version is live on Play, raise `update_latest_version_code` to its versionCode; raise `update_min_version_code` only for a forced update.
- "Update" starts Google Play's in-app update (full screen when required), or opens the Play Store page if Play can't offer one yet.
- Release builds fetch at most once an hour, so a change reaches users on their next launch after that; development builds fetch every launch.
- Missing or 0 values mean no prompt.

## In-app review

`src/services/review/storeReview.ts` uses `expo-store-review` (Google Play In-App Review).

- **What counts:** a calculation counts once per calculator visit, when the user changes an input and gets a valid result, or saves.
- **When it asks:** after the **2nd** completed calculation, the review card is requested **once per install**. The request happens when the user leaves the calculator, so it never interrupts typing. If a full-screen ad started less than a minute earlier, it waits for the next calculation.
- **What Google Play decides:** whether the card actually appears, since it limits how often a user sees it. The app is never told whether the user rated.
- **Testing:** the card appears only for installs from Google Play, such as internal testing or internal app sharing. Development builds and sideloaded APKs request it, but nothing is shown.

## OTA updates (EAS Update)

`expo-updates` downloads JavaScript and asset changes without a Play release. The app checks for an update on launch, downloads it in the background, and runs it on the **next** launch.

**What can and can't ship over the air.** JS code, text, styles and images can. Anything native needs a new build from Play: new or upgraded native packages, `app.json` native settings, permissions, the AdMob App ID, `google-services.json`, and versionCode. The runtime version takes care of this (see below). Play's policy also applies: an update may fix and improve the app, but must not change what the app is for.

**Runtime version: `"policy": "fingerprint"`** (`app.json`). The runtime version is a hash of everything native, so an update only reaches builds with the same native code. Builds from before a native change keep the code they shipped with until the user installs the new Play version. `fingerprint.config.js` leaves `extra` (ad unit IDs, test device IDs and other JS-only env values) out of the hash, so changing one of those doesn't cut existing builds off. Check a build's runtime with `npx @expo/agent-cli status`.

**Channels** (`eas.json`): `development`, `preview` and `production`, one per build profile.

**Publish.** Always use these scripts. They pass the matching EAS environment, and refuse to publish if the AdMob IDs or `google-services.json` are missing, because an update carries the `extra` values that switch ads and Firebase on:

```bash
pnpm run update:preview --message "Fix rounding on the loan screen"
```
```bash
pnpm run update:production --message "Fix rounding on the loan screen"
```

**Test.** Publish to `preview` first. Fully close and reopen a preview build: the first launch downloads the update and the second runs it. In a development build, open updates from the dev menu's Extensions tab.

**Roll out gradually and roll back:**
- `--rollout-percentage=10` on `update:production` sends the update to some users first.
- `npx eas-cli update:edit` raises the percentage.
- `npx eas-cli update:revert-update-rollout` cancels a rollout.
- `npx eas-cli update:roll-back-to-embedded` returns everyone to the code that shipped in the build.

## Offline behavior
Everything except ads works in airplane mode: all calculators, search, saved scenarios, planning data, PDF/CSV export, backup/restore, and reminders. If ads can't load (offline, no consent, no fill), placements collapse and nothing waits on them.

## Database
SQLite file `dimescope.db`, schema v2. Tables: `user_preferences`, `saved_calculations`, `calculation_history`, `favorite_calculators`, `financial_goals`, `loan_accounts`, `payment_records`, `budget_categories`, `budget_entries`, `net_worth_snapshots`, `reminders`. Money in tracker tables is stored as **integer cents**. Migrations are forward-only and tested (including v1 → v2 upgrade). See [ARCHITECTURE.md](ARCHITECTURE.md).

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — structure, state, repositories, calculation engine, navigation, ads
- [FINANCIAL_FORMULAS.md](FINANCIAL_FORMULAS.md) — formulas, conventions, rounding, edge cases, test references
- [FEATURE_CHECKLIST.md](FEATURE_CHECKLIST.md) — status of every feature
- [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) — Google Play preparation
- [STORE_LISTING.md](STORE_LISTING.md) — ASO and store-listing drafts

## Disclaimer
Calculations are estimates for informational purposes only and are not financial, investment, tax, or legal advice. DimeScope is an independent educational calculator — not a lender, broker, tax preparer, or financial adviser.
