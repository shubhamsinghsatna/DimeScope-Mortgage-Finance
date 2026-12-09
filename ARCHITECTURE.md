# DimeScope architecture

## Layers

```
┌────────────────────────────────────────────────────────────────┐
│  src/app/ (Expo Router routes — thin, no business logic)       │
│  (tabs)/ index · mortgage · finance · saved · settings         │
│  calculator/[id] · compare/[id] · category/[id] · planning/*   │
├────────────────────────────────────────────────────────────────┤
│  src/features/   CalculatorScreen, ExportMenu, search, glossary│
│  src/components/ ui/ forms/ charts/ calculators/ ads/          │
├────────────────────────────────────────────────────────────────┤
│  src/calculators/  declarative calculator definitions          │
│    types · fields · validation (Zod) · present · describe      │
│    definitions/{mortgage,loans,investments,income,budget}.ts   │
│    registry.ts (63 calculators, 6 categories)                  │
├────────────────────────────────────────────────────────────────┤
│  src/domain/  PURE TypeScript — no React, no I/O               │
│    math/ (decimal, dates, errors) · formatting/                │
│    calculations/ amortization · mortgage · refinance ·         │
│      extraPayments · advancedMortgage · mortgageInsurance ·    │
│      realEstate · loans · debt · investments · retirement ·    │
│      tax · income · budgeting                                  │
│    assumptions/taxRules.ts (versioned, source-cited)           │
├────────────────────────────────────────────────────────────────┤
│  src/database/  client · migrations · repositories/*           │
│  src/services/  ads · exports · notifications                  │
│  src/stores/    Zustand (app state, drafts, table viewer)      │
│  src/theme/     tokens · ThemeProvider                         │
└────────────────────────────────────────────────────────────────┘
```

Rules enforced by structure:
- Route files only compose screens; formulas live in `src/domain/calculations`.
- `src/domain` imports nothing from React Native, so every formula is unit-testable in Node.
- One shared amortization engine (`simulateLoan`) powers mortgages, ARMs, interest-only loans, HELOC-style schedules, auto/personal/student loans, refinancing, and extra payments, so the same formula is never duplicated.

## Calculator framework

Each calculator is a `CalculatorDefinition` ([src/calculators/types.ts](src/calculators/types.ts)):

| Member | Role |
|---|---|
| `id, title, shortTitle, description, category, icon, keywords, version` | Metadata for navigation, search, saved-scenario versioning |
| `sections: FieldSection[]` | Declarative inputs: currency, percent, number/integer, term (presets + custom), duration (years + months), date, select, toggle, amount-or-percent, text, and **list** (e.g. debts, offers, prices) |
| `defaults()` | Example values, labeled "Example values" in the UI |
| `validate?()` | Cross-field rules (e.g. down payment ≤ price) |
| `compute(input) → CalcResult` | Pure. Returns a presentation model: primary metric, metrics, breakdown sections, chart specs, table specs, deterministic insights, warnings |
| `formula, assumptions, glossary, disclaimer` | Shown in the results and in PDF reports |
| `actions` | Optional integrations (track goal, net-worth snapshot, subscription reminders) |

`validation.ts` derives Zod schemas from the field definitions (friendly messages, hidden fields skipped, empty optional numbers → 0, a $100 billion cap to prevent overflow). The same validator powers the React Hook Form resolver, saved-scenario loading, comparison, and exports.

`CalculatorScreen` is generic: it renders fields through `FieldRenderer`, validates on change, recalculates **250 ms after typing stops**, keeps the last good result visible (dimmed) while inputs are invalid, and renders results with shared components (`ResultHero`, `MetricGrid`, `BreakdownCard`, `FinancialChart`, `TablePreview`, `AssumptionsCard`). Very different calculators (debt lists, offer comparisons, ARMs) are still expressed declaratively; screens that are not calculators (budget tracker, loan tracker, goal dashboard) are dedicated screens.

## State management

| Store | Contents | Persistence |
|---|---|---|
| `useAppStore` | preferences, favorites, recents, frequent, `dataRevision` | Mirrors SQLite; repositories are the source of truth |
| `useDraftStore` | In-progress inputs per calculator | **Memory only** — inputs are written to disk only when the user saves |
| `useTableViewerStore` | Table handed to the full-screen viewer | Memory |
| `useAdsState` | Consent / readiness / personalization flags | Memory |
| `useToast` | UI feedback | Memory |

Screens re-query repositories on focus and whenever `dataRevision` changes.

## Database

- `database/client.ts` opens `dimescope.db` once (WAL journal, foreign keys on) and runs migrations. Repositories depend on a small `Db` interface, so tests run the **same repositories and migrations** against an in-memory `node:sqlite` database.
- `migrations.ts`: forward-only list tracked by `PRAGMA user_version`; each migration runs in a transaction. A database from a newer app version is refused rather than corrupted.
- Repositories: `savedCalculations` (CRUD, pin, duplicate, LIKE-escaped search, pagination), `usage` (favorites, history of calculator IDs only, preferences), `planning` (goals, loan accounts + payments with derived balances, budget categories/entries with monthly recurrence, net-worth snapshots, reminders), `dataManagement` (backup export/parse/restore with whitelisted columns and Zod validation in one transaction; scoped deletion).
- All queries use bound parameters. Table/column names in dynamic SQL come only from code constants.

## Navigation

Expo Router, `src/app`:
- `(tabs)`: Home, Mortgage, Finance, Saved, Settings
- Stack routes: `calculator/[id]?savedId=`, `compare/[id]?preselect=`, `category/[id]`, `search`, `table`, `glossary`, `planning/{goals,budget,net-worth,loans}`, `settings/{reminders,privacy,disclaimer,about}`, `+not-found`
- A root `ErrorBoundary` replaces raw exceptions with a friendly screen. Android back navigation uses the native stack behavior.

## Ads abstraction

`services/ads/adService.ts` is the only module that touches the SDK. It lazy-loads the native module (and skips it entirely in Expo Go), runs UMP `gatherConsent()`, falls back to cached consent offline, initializes only when `canRequestAds`, sets request configuration, and exposes request options (non-personalized when required). Components:
- `AdBanner`: anchored adaptive banner in its own labeled block, rendered after results and away from inputs and buttons; collapses on failure.
- `NativeAdCard`: native ad between Finance categories, visibly labeled "Ad".
- `fullScreenAds`: preloads one rewarded and one interstitial ad. `exportPdf`/`exportCsv` (and the shared text summary) play the rewarded ad first; closing it early cancels the export, and the export goes ahead when no ad is available. An interstitial follows a successful calculation save, at most once every 2 minutes after any full-screen ad.

Adding mediation (AppLovin MAX, Unity LevelPlay) means changing `adService`, `fullScreenAds` and the two ad components; calculator screens never import the SDK.

## Exports

`services/exports/report.ts` builds self-contained HTML (inline CSS and SVG charts from the shared chart geometry) for `expo-print`. CSV follows RFC 4180, writes raw numbers, adds a UTF-8 BOM, and neutralizes spreadsheet formula injection. Files are written to the cache directory and handed to the system share sheet. Nothing is uploaded.

## Testing

| Suite | Covers |
|---|---|
| `domain/**/__tests__` | Reference values (IRS tables, SSA wage base, closed-form annuities), invariants (no negative balances/NaN, principal fully repaid), edge cases |
| `calculators/__tests__/registry.test.ts` | Every calculator: defaults validate, compute is finite, chart/table shapes are consistent; validation messages; search (typos, synonyms) |
| `database/__tests__` | Migrations (fresh, v1→v2 upgrade, newer-schema refusal), CRUD, 2,000+ scenarios, SQL-injection safety, backup round-trip and corruption handling |
| `services/exports/__tests__` | CSV escaping, PDF HTML content/escaping, all charts render as SVG |
| `components/forms/__tests__` | Numeric parsing, amount/percent conversion, inline validation |
| `features/calculator/__tests__` | The spec §26 user journey through the real screen and database |
