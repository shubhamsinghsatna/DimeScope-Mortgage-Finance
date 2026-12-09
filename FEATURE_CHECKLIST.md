# Feature checklist

Status legend:
- **Not started**
- **In progress**
- **Implemented**: code complete and type-checked, not covered by automated tests
- **Tested**: covered by passing automated tests (Jest)
- **Verified**: tested *and* exercised on an Android emulator or device build

Last updated: 2026-10-08. Automated suite: **378 tests in 11 suites passing**; `tsc --noEmit` clean; ESLint clean with zero warnings; `expo-doctor` 21/21.

## Phase 1: Architecture & foundation
| Feature | Status | Notes |
|---|---|---|
| Expo SDK 57 + TypeScript strict + Expo Router | Verified | Debug build runs on an Android 13 emulator |
| Theme tokens, light/dark, ThemeProvider | Verified | Live switch to system dark mode confirmed on the emulator |
| Reusable UI components (Card, Button, Controls, Dialog, Toast, States, Screen) | Implemented | Used by component tests |
| Bottom tabs (Home, Mortgage, Finance, Saved, Settings) | Verified | |
| SQLite client + versioned migrations (v1, v2) | Verified | Fresh install on the emulator; v1→v2 upgrade and newer-schema refusal covered by tests |
| Validation system (Zod from field definitions) | Tested | |
| Calculator registry (63 calculators, 6 categories) | Tested | Every calculator computes finite results from its defaults |
| Jest + RNTL + real SQLite test harness | Tested | |

## Phase 2: Core mortgage
| Calculator | Status |
|---|---|
| Mortgage (PITI, PMI, extra principal, schedules, charts) | Verified ($2,672.62 result, donut and balance charts, save on the emulator) |
| Amortization schedule (6 frequencies, annual summary, CSV) | Tested |
| Extra payments (monthly, annual, lump sum) | Tested |
| Biweekly (4 strategies) | Tested |
| Refinance (horizon comparison, break-even, financed costs, cash-in) | Tested |
| Mortgage offer comparison (2–5 offers) | Tested |
| Affordability (editable DTI assumptions) | Tested |
| PMI / FHA MIP / VA funding fee | Tested |
| Closing costs & cash to close | Tested |
| Points | Tested |

## Phase 3: Advanced mortgage
| Calculator | Status |
|---|---|
| ARM (initial/periodic/lifetime caps, floor, 4 scenarios) | Tested |
| Interest-only (amortize or balloon) | Tested |
| Rent vs. buy (opportunity cost, sensitivity) | Tested |
| Home equity & LTV/CLTV | Tested |
| HELOC (draw/repay, variable-rate scenario) | Tested |
| Down payment planner | Tested |
| Home sale proceeds | Tested |
| Rental property (NOI, cap rate, CoC, DSCR, IRR) | Tested |

## Phase 4: Loans & debt
| Calculator | Status |
|---|---|
| Loan (fees, estimated APR, frequencies) | Tested |
| Auto loan (trade-in, negative equity, tax options) | Tested |
| Personal loan | Tested |
| Student loan (conventional amortization only; IDR not modeled by design) | Tested |
| Credit card payoff (never-pays-off detection) | Tested |
| Credit card minimum payment (issuer formula inputs) | Tested |
| Debt snowball / avalanche (+ comparison, minimums-only) | Tested |
| Debt consolidation | Tested |
| Balance transfer | Tested |
| DTI | Tested |
| Loan comparison | Tested |

## Phase 5: Investments & retirement
| Calculator | Status |
|---|---|
| Compound interest, recurring investing, lump sum, investment goal | Tested |
| Retirement planner, 401(k), IRA/Roth, FIRE | Tested |
| Inflation, real return (Fisher), ROI, CAGR, Rule of 72 | Tested |
| DCA (user prices only), dividends | Tested |
| CD (APY ↔ APR), high-yield savings, emergency fund, college (529 label) | Tested |

## Phase 6: Income, taxes & budgeting
| Feature | Status | Notes |
|---|---|---|
| Salary ↔ hourly, overtime, raise, income growth | Tested | |
| Take-home pay (manual and estimate modes) | Tested | Estimate mode is labeled as not employer withholding |
| Federal income tax TY2025 & TY2026 | Tested | All four filing-status tables reproduced exactly from IRS Rev. Procs |
| State income tax | Tested (partial by design) | Verified only for 9 no-wage-tax states; the other 41 + DC use a labeled manual-rate mode. Full state bracket engines: **Not started** |
| Self-employment tax planner | Tested | QBI, credits and entities not modeled (disclosed) |
| Monthly budget, 50/30/20, net worth, savings goal, subscriptions, emergency budget | Tested | |
| Budget tracker (recurring entries, monthly report) | Tested (repository) / Implemented (screen) | |
| Net-worth snapshots + trend | Tested (repository) / Implemented (screen) | |
| Goal dashboard (actual vs. hypothetical separated) | Implemented | |
| Loan tracker (payments, derived balance) | Tested (repository) / Implemented (screen) | |

## Phase 7: Persistence & export
| Feature | Status |
|---|---|
| Save / rename / open / edit / duplicate / pin / delete scenarios | Verified (save + Saved tab on the emulator); other actions Tested |
| Saved scenarios keep calculator version, inputs, assumptions, result snapshot | Tested |
| Favorites, recently used (IDs only), frequently used | Tested |
| Scenario comparison (2–4, input differences highlighted) + PDF | Tested (report builder) / Implemented (screen) |
| Universal search (synonyms, typos) | Tested |
| PDF reports (inline SVG charts, schedule, assumptions, disclaimer, escaping) | Tested (HTML builder) |
| CSV export (RFC 4180, formula-injection safe) | Tested |
| Backup & restore (JSON, validated, all-or-nothing) | Tested |
| Corrupted-backup handling | Tested |
| Data deletion controls (4 scopes) | Tested (repository) |
| Local reminders (permission on demand) | Implemented |
| Glossary (20 terms) | Tested (all references resolve) |

## Phase 8: AdMob
| Feature | Status | Notes |
|---|---|---|
| Configurable IDs via env; test IDs in dev; no fake production IDs | Implemented | |
| UMP consent before init; cached-consent fallback offline | Implemented | Requires a device to verify |
| Adaptive banners (home, results, saved, category, mortgage tab) | Implemented | |
| Native ad (Finance tab, labeled "Ad") | Implemented | |
| Rewarded ad before every PDF/CSV export and shared summary; export goes ahead when ads are unavailable | Implemented | |
| Interstitial after saving a calculation (2-minute cap) | Implemented | Needs `ADMOB_ANDROID_INTERSTITIAL_ID` |
| Privacy choices + "Limit ad personalization" (persisted, migration v2) | Implemented | |
| App works when ads fail, offline, or in Expo Go | Implemented | Ad module is lazy-loaded; components collapse on failure |

## Phase 9: Release
| Item | Status |
|---|---|
| Typecheck, lint, unit, regression, migration and export tests | Tested |
| Android debug build (Gradle) | Verified: `assembleDebug` succeeded (x86_64), installed and launched |
| Emulator smoke test | Verified for launch, Home, Mortgage calculator, results, charts, save, Saved tab, dark mode. Not yet exercised on device: ads with network consent, PDF/CSV share sheet, reminders, backup/restore file picker. Physical-device test: Not started |
| Release AAB | Not started: requires an upload keystore or EAS credentials and production AdMob IDs |
