# Financial formulas, conventions & tests

This document describes, for every calculator, the inputs, outputs, formulas, conventions, assumptions, edge cases, and the tests that verify them. Source code: `src/domain/calculations/*` (pure functions) and `src/calculators/definitions/*` (inputs and presentation).

Test files referenced below:
- **AMZ**: `src/domain/calculations/__tests__/amortization.test.ts`
- **MTG**: `.../mortgage.test.ts`
- **LD**: `.../loansDebt.test.ts`
- **INV**: `.../investments.test.ts`
- **TIB**: `.../taxIncomeBudget.test.ts`
- **DF**: `src/domain/math/__tests__/datesFormat.test.ts`
- **REG**: `src/calculators/__tests__/registry.test.ts`: every calculator's defaults validate and compute to finite values with consistent charts and tables
- **E2E**: `src/features/calculator/__tests__/CalculatorScreen.test.tsx`

---

## 1. Global conventions

### 1.1 Rounding policy
| Quantity | Rule |
|---|---|
| Intermediate loan math | `decimal.js`, 34 significant digits, ROUND_HALF_UP |
| Scheduled payment | Level payment rounded to the cent (half-up) |
| Periodic interest | `balance × periodicRate`, rounded to the cent **each period** (common US servicer practice) |
| Final payment | Absorbs any residual so the closing balance is exactly **$0.00**; the residual is reported as `finalSettlement` |
| Extra principal | Applied after the scheduled payment, capped at the remaining balance (no negative balances) |
| Projections (investing, retirement, rent vs. buy) | IEEE-754 doubles (~15–16 significant digits, far below display precision), rounded to cents only on output |
| Tax | Bracket math in Decimal; results rounded to cents |
| Display | Only the formatting layer (`src/domain/formatting/format.ts`) turns numbers into strings; `-0` and float noise never render as "-$0.00" |
| Stored money (tracker tables) | Integer cents |

Guarantees tested in **AMZ** across 6 principals × 6 rates × 4 terms: no negative balance, no NaN, no negative interest, principal repaid exactly. **REG** recursively asserts that no NaN or Infinity appears in any calculator's output.

### 1.2 Interest conventions
- Fixed-rate amortizing loans: periodic rate `r = annual% ÷ 100 ÷ periodsPerYear`, where periods per year are monthly 12, semi-monthly 24, biweekly 26, weekly 52, quarterly 4, annually 1.
- Revolving credit (cards): monthly interest = `balance × APR ÷ 12`, rounded to cents, on the balance carried from the prior month; new purchases and fees are added after interest. This approximates issuers' average-daily-balance method and is labeled as such.
- Savings and investments: an APY or effective annual rate `E` is converted to a per-period rate `(1 + E)^(1/f) − 1`; nominal rates are first converted with `E = (1 + r/m)^m − 1` (continuous: `e^r − 1`).
- **APR ≠ interest rate, and APY ≠ APR.** They are converted explicitly and never used interchangeably.

### 1.3 Dates
Integer year/month/day calendar math (no time-zone drift). Monthly schedules keep the anchor day (Jan 31 → Feb 28/29 → Mar 31). Biweekly and weekly schedules add 14 or 7 days. **DF** tests month-end clamping, leap years, epoch round-trip and semi-monthly alternation.

### 1.4 Core payment formula
```
M = P · r / (1 − (1 + r)^−n)        (r > 0)
M = P / n                            (r = 0)
```
Computed as `P·r / (1 − (1+r)^−n)` in 34-digit Decimal, which avoids cancellation for tiny rates.
**AMZ**: $300,000 / 6% / 30 yr → **$1,798.65**; $300,000 / 6% / 15 yr → **$2,531.57**; $320,000 / 6.5% / 30 yr → **$2,022.62**; $320,000 / 5.75% → **$1,867.43**; $120,000 / 0% / 10 yr → **$1,000.00**; one-payment loan $1,000 @ 12% → **$1,010.00**; tiny-rate stability; inverse (`loanAmountForPayment`) round-trip.

---

## 2. Mortgage & home

### 2.1 Mortgage calculator (`mortgage`)
**Inputs:** home price; down payment ($ or %); rate; term (10/15/20/25/30/custom); first payment date; annual property tax; annual insurance; PMI (rate, amount, or none); HOA; other monthly costs; optional extra monthly principal.
**Outputs:** P&I; monthly tax, insurance, PMI, HOA and other; total monthly housing cost; loan amount; LTV; down payment %; total interest; principal repaid; total P&I; PMI paid (months); non-loan costs over the term; total outflow (down payment + P&I + non-loan costs); payoff date; PMI milestones; with extra principal: new payoff, months saved, interest saved. Schedule tables (annual and monthly), donut, balance and principal-vs-interest charts.
**Formulas:** P&I per §1.4. Tax = annual ÷ 12, insurance = annual ÷ 12, cents. PMI = loan × rate ÷ 12, **only when LTV > 80%**. PMI months = payments until the scheduled balance first reaches ≤ 78% of original value, or the loan midpoint (HPA final termination), whichever comes first.
**Assumptions:** taxes, insurance, HOA and other costs are held constant. P&I is clearly separated from non-loan housing costs, and taxes and insurance are never counted as interest or principal.
**Edge cases:** down payment > price is rejected; 0% rate; LTV > 97% warning; PMI "none" with LTV > 80% warning.
**Tests (MTG, E2E):** $400k / $80k / 6.5% / $4,800 / $1,800 / $100 HOA → P&I **$2,022.62**, total **$2,672.62**, LTV 80%, no PMI, payoff after 360 payments; at 5.75% the total is **$2,517.43**; $200/month extra saves > $80k and > 60 months; 5% down → PMI **$158.33**/month with 80% before 78% milestones; invalid down payment rejected.

### 2.2 Amortization schedule (`amortization`)
Per-period rows: number, date, opening balance, scheduled payment, interest, principal, extra, closing balance, cumulative interest, cumulative principal. Annual summary by loan year. Supports all six frequencies. **AMZ**: closes at exactly $0; finalSettlement < $5; 10 annual rows for a 10-year 0% loan; biweekly dates +14 days. **Exports:** CSV of 360 rows with a zero final balance (`exports.test.ts`).

### 2.3 Extra payments (`extra-payments`)
Inputs: balance, rate, remaining term, current P&I (optional; computed if $0), next payment date, extra monthly (+ start date), extra annual (+ month), lump sum (+ date).
Outputs: original vs. new payoff date, time saved, interest saved, total extra paid, comparison chart.
Convention: extras are applied to principal in the period paid. A lump sum is mapped to its payment period. An annual extra applies once per calendar year in the chosen month, starting from the start date's year. A computed payment uses the remaining term (settling exactly); a user-entered payment runs until paid. **MTG**: savings > 0, final balance 0; a payment that doesn't cover interest is rejected.

### 2.4 Biweekly (`biweekly`)
Four strategies compared against standard monthly:
1. **Biweekly, applied on receipt:** half-payment every 14 days, rate ÷ 26 per period (26 half-payments = 13 monthly amounts).
2. **Held by servicer:** 12 monthly payments plus one extra full payment to principal every 12th month.
3. **Monthly + 1/12 extra principal.**
Annual amount paid and payoff months (biweekly periods × 12/26) are shown. A warning notes that servicer handling varies. **MTG**: half-payment = $899.33 (half-up of $899.325); annual = 26 × $899.33; every strategy saves > 48 months versus monthly.

### 2.5 Refinance (`refinance`)
Inputs: current balance, rate, remaining term, current payment (optional); new rate and term; closing costs; points %; costs financed; cash-in at closing; years expected to keep the loan.
Formulas:
- New loan = balance − cash-in + financed costs. Points = (balance − cash-in) × points%.
- Upfront cash = closing costs + points − financed + cash-in.
- **Advantage(m)** = (current-loan payments to m + current balance at m) − (upfront cash + new-loan payments to m + new balance at m). The net benefit is Advantage at the horizon, and break-even is the first month Advantage ≥ 0.
- Simple break-even = ⌈(closing costs + points) ÷ monthly savings⌉.
A term-extension warning compares full-term interest, so a lower payment is never presented as savings by itself. **MTG**: new payment $1,798.65; break-even formula; term extension 36 months; financed costs raise the loan to $306,000; over-financing rejected; a longer term can raise total interest.

### 2.6 Affordability (`affordability`)
Max housing cost = min(front% × monthly income, back% × monthly income − debts). The price is solved by bisection on a monotone cost function: P&I(price − down) + price × tax% ÷ 12 + insurance ÷ 12 + HOA + PMI (when LTV > 80%). DTI limits are user-editable planning assumptions, not lender rules, and the result is not a pre-approval. **MTG**: $120k income, $500 debts → max housing $2,800, housing cost ≤ $2,800, back-end DTI ≤ 36%. The "pay off $100 of debt" insight re-runs the exact calculation.

### 2.7 Compare mortgage offers (`mortgage-comparison`), 2–5 offers
Per offer: P&I, monthly total, points cost, upfront costs (origination + points + closing), 5-year cost = upfront + 60 payments + 60 × monthly costs, balance after 5 years, horizon cost of borrowing = upfront + interest paid + monthly costs within the horizon (principal excluded because it builds equity), horizon balance, and full-term interest. The UI highlights tradeoffs, such as lowest payment versus lowest total cost. **MTG**: points $3,200 on $320k at 1 point; the 15-year offer has a lower 5-year balance.

### 2.8 Points (`points`)
Upfront = loan × points% + other fees; monthly savings = P&I(no points) − P&I(points); simple break-even = ⌈upfront ÷ savings⌉; horizon cost per option = upfront + payments + balance at the horizon. Quoted rates are entered by the user; there is no assumed rate reduction per point. **MTG**.

### 2.9 Adjustable-rate mortgage (`arm`)
At adjustment k (period = fixed months + (k−1)·interval + 1):
```
fully indexed = index_k + margin          (optionally rounded to the nearest 0.125%)
rate = clamp(fully indexed, prev ± cap_k) where cap_1 = initial cap, cap_k>1 = periodic cap
rate = clamp(rate, floor, initial + lifetime cap)
payment = amortizing payment on the remaining balance over the remaining periods
```
Scenarios: base (constant index), rising (+step each adjustment), falling (−step, ≥ 0%), and worst case (index = ∞, so the caps bind). Index paths are hypothetical. **MTG**: base 6.75%; worst case 7% → 8% → max 10% (lifetime cap); floor respected; level payment during the fixed period; final balance $0.

### 2.10 Interest-only (`interest-only`)
IO period payment = balance × r, rounded to cents. Then either amortize the full principal over the remaining period, or pay a balloon equal to the remaining balance at the end of the IO period. Compared with a fully amortizing loan over the same total term. **MTG**: $400k / 6% → IO $2,000.00; after 10 years, a 20-year amortizing payment of **$2,865.72**; balloon = $200,000 principal.

### 2.11 PMI & mortgage insurance (`pmi`)
- **Conventional:** PMI applies only if original LTV > 80%. The milestones (Homeowners Protection Act) use the original schedule: borrower may request at 80%, automatic termination at 78%, final termination at the midpoint. The current-value LTV is informational only, and appraisal-based removal is left to the servicer.
- **FHA:** UFMIP = base loan × user-entered %, optionally financed. Annual MIP is recalculated each loan year on the average scheduled balance. Duration per HUD ML 2013-04: original LTV ≤ 90% → 11 years (132 months), otherwise the life of the loan.
- **VA:** no monthly MI; funding fee = base × user % (exempt borrowers enter 0). Conventional cancellation logic is never applied to FHA or VA loans.
**MTG**: conventional 95% LTV milestones; FHA 96.5% → life of loan and UFMIP $6,755; FHA 90% → 132 months; VA fee $8,170, no milestones.

### 2.12 Rent vs. buy (`rent-vs-buy`)
Simulated monthly over the horizon:
owner cost = P&I + PMI (until 78%) + value × tax% ÷ 12 + insurance (inflated) + HOA (inflated) + value × maintenance% ÷ 12;
rent = rent × (1+g)^yearIndex + renter's insurance.
Whoever spends less invests the difference at the assumed return (monthly rate `(1+R)^(1/12) − 1`). The renter starts with the down payment plus buying closing costs invested.
Buyer net worth = value × (1 − selling%) − balance + buyer's portfolio. Renter net worth = renter's portfolio.
Outputs include total rent, owner outflow, equity, opportunity cost of upfront cash, break-even year, and sensitivity (appreciation ±2, rent growth ±1, returns ±2). Taxes are excluded. **MTG**: net position = buyer − renter; higher appreciation improves the position.

### 2.13 Home equity & LTV (`home-equity`)
Equity = value − (first + other liens + HELOC); LTV = first ÷ value; CLTV = total ÷ value; illustrative capacity = max(0, value × CLTV limit − total), not a credit offer. **MTG**: $500k, $300k + $25k → equity $175,000, CLTV 65%, capacity $100,000 at 85%.

### 2.14 HELOC (`heloc`)
Monthly simulation. Draw period: draws are capped at the credit limit, and payments are interest-only or amortizing over the remaining total months, plus any extra. Repayment period: amortizing payment over the remaining months, recomputed monthly so it follows rate changes. Rate = base + annual change × ⌊(m−1)/12⌋, capped at the lifetime cap and floored at 0. **MTG**: $50k at 8% → $333.33 interest-only; the repayment payment exceeds the draw payment; balance ends at 0.

### 2.15 Down payment planner (`down-payment`)
Needed = price × (DP% + closing%). Required monthly deposit `PMT = (FV − PV(1+i)^n) · i / ((1+i)^n − 1)`, with i from the APY. Months to goal come from simulation. **MTG**: $92,000 needed, $2,000/month at 0% over 36 months.

### 2.16 Closing costs & cash to close (`closing-costs`)
Loan costs (origination + points + appraisal), other costs (title, recording, other), prepaids (insurance + interest), initial escrow. Net = total − lender and seller credits. **Cash to close = down payment + net closing costs − financed costs − earnest money**, so the down payment and earnest money are each counted once. **MTG**: total $8,500; cash to close $82,500.

### 2.17 Home sale proceeds (`sale-proceeds`)
Net = price − (commission + seller costs + repairs + other) − (mortgage + liens). This is explicitly not a taxable-gain calculation. **MTG**.

### 2.18 Rental property (`rental-property`)
GSI = (rent + other) × 12 × growth^(y−1); vacancy = GSI × v%; EGI = GSI − vacancy; OpEx = taxes + insurance + maintenance% × rent + management% × EGI + capex% × rent + HOA + other; **NOI = EGI − OpEx** (financing excluded); debt service = 12 payments; cash flow = NOI − debt service; cap rate = NOI ÷ price; cash-on-cash = year-1 cash flow ÷ (down payment + closing); DSCR = NOI ÷ debt service. The simplified projection shows cumulative cash flow, paydown equity, unrealized appreciation, net sale proceeds, total return and pre-tax IRR (bisection; `null` when there is no sign change). Depreciation and taxes are not modeled. **MTG** (cap-rate and cash-flow identities; IRR of [−1000, 1100] = 10%).

---

## 3. Loans & debt

| Calculator | Formula / convention | Tests |
|---|---|---|
| Loan, personal loan | §1.4 for any frequency. Fee deducted (net funds = amount − fee), financed (principal = amount + fee), or paid upfront. **Estimated APR**: actuarial method, solving `Σ payment_k/(1+i)^k = amount received` by bisection, with APR = i × periods per year. Labeled as an estimate. | LD: $20k/9%/60 mo → $415.17; $1,000 deducted fee → APR between 11% and 11.5%; financed fee; no fee → APR = rate |
| Auto loan | Taxable = price − (trade-in, if the state credits it) − (rebates, if taxed after them); tax = taxable × rate; financed = price − rebates − down − trade-in + payoff (+ tax + fees when financed). Negative equity rolls into the loan. | LD: taxable $27,000, tax $1,890; negative equity $4,000 |
| Student loan | Conventional amortization plus extra principal. IDR, forgiveness and subsidy rules are explicitly **not** modeled. | LD |
| Credit card payoff | Revolving convention (§1.2). "Never pays off" is detected when the balance fails to fall for 3 consecutive months. Target-date payment = amortizing payment + purchases + fees. | LD: $5,000/18%/$200 → 32 months; $100 on $5,000 at 24% never pays off; purchases ≥ payment never pays off |
| Minimum payment | Minimum = max(floor, pct × statement balance [+ interest]), where the statement balance includes the month's interest; compared with a fixed payment. | LD: first minimum $142.59 (1% × $5,091.67 + $91.67) |
| Snowball / avalanche | Constant budget = Σ minimums + extra. Each month: accrue interest, pay minimums, then send the rest to targets in order. Snowball orders by smallest balance; avalanche by highest APR. Freed payments roll over. The "minimums only" comparison does not roll over. | LD: order; avalanche interest ≤ snowball; budget constant every month; never-pays-off flagged; negatives rejected |
| Consolidation | Existing debts are each repaid with their own payment, without rollover. The new loan = Σ balances (+ fee if financed). Total-cost difference includes the fee; a longer-term warning is shown. | LD: fee $600, loan $12,600 |
| Balance transfer | Fee is added to the transferred balance; promo APR for N months, then the go-to APR. Payment to clear within the promo = amortizing payment at the promo rate over N months. Savings = total paid (keep) − total paid (transfer). | LD: fee $180; $343.33 clears $6,180 in 18 months at 0% |
| DTI | Σ debts ÷ gross income; front-end = housing ÷ gross. Lender rules vary (warning shown). | LD: 35% / 25% |
| Loan comparison | Per offer: payment, cash received, interest, cost (interest + fees), balance after N months, estimated APR. | LD |

---

## 4. Savings & investments

| Calculator | Formula | Tests (INV) |
|---|---|---|
| Compound interest | EAR from compounding (§1.2); contributions at the equivalent per-contribution-period rate; beginning- or end-of-period timing | $10k/5%/10y annual → $16,288.95; monthly → $16,470.09; $100/mo at 6% → $16,387.93; beginning-of-period = end × 1.005; continuous = e^r − 1; 100-year daily stays finite; rate ≤ −100% rejected |
| Recurring investing | Per-period rate `(1+R)^(1/f) − 1`; contributions rise annually by g%; negative and zero returns allowed | zero return → value = contributions; negative return → loss; +10% increase |
| Lump sum | Compound interest without contributions | (shared) |
| Investment goal | `PMT = (FV − PV(1+i)^n)·i/((1+i)^n − 1)` (i = 0 → divide by n); scenarios at return ±2% | $100k target, $10k start, 0%, 120 months → $750 |
| Inflation | Future equivalent = A(1+π)^n; purchasing power = A/(1+π)^n | $100 at 3% for 10y → $134.39 / $74.41 |
| Real return | **(1+n)/(1+π) − 1** (Fisher), with simple subtraction shown for comparison | 7%/3% → 3.8835% |
| ROI | (final + withdrawals − initial − contributions − costs) ÷ (initial + contributions + costs). **Not annualized** when external cash flows exist. | gain $3,000, ROI 25%, annualized = null |
| CAGR | (end/begin)^(1/years) − 1; begin ≤ 0, end < 0 or years ≤ 0 rejected | $100 → $200 / 10y ≈ 7.177% |
| DCA | units = Σ amount/price; average cost = invested ÷ units (harmonic mean); prices are user-entered only, never invented | $100 at $10 and $20 → 15 units, $13.33 |
| Dividends | annual = shares × DPS; DRIP buys shares at the projected price; growth rates are assumptions | 100 × $2 → $200/yr, $50/qtr, 4% yield |
| CD | APY input: value = D(1+APY)^(t/12). APR input: APY = (1+r/m)^m − 1. Penalty = D × nominal × months ÷ 12. | APY 5% → $10,500; APR 5% monthly → APY 5.116189%, $10,511.62; penalty $300 |
| High-yield savings | Monthly rate from APY; deposits and withdrawals at month end; balance floored at 0 | $1,000 + 12 × ($100 − $50) = $1,600 |
| Emergency fund | Target = expenses × months; months to target by simulation; required monthly by PMT | $18,000, 12 months, $1,000/mo |
| College | Target at college start = Σ cost_k/(1+r)^k with cost_k = cost × (1+π)^(years until + k) × coverage%; projected savings = FV of current + monthly contributions. The 529 label is organizational only. | 0% → $100k target, $90k gap |
| Rule of 72 | 72/r, compared with exact ln2/ln(1+r) | 8% → 9 vs 9.006 |

## 5. Retirement

| Calculator | Formula | Tests |
|---|---|---|
| Retirement planner | Accumulate monthly with annually growing contributions. Withdrawal need at retirement = (spending − other income) × (1+π)^years. **Required nest egg** = Σ_{t<N} W(1+π)^t/(1+r)^t (withdrawals at the start of each year). Required contribution is linear in c: (required − FV₀)/FV₁. The decumulation timeline reports a depletion age. | INV: 0%/0% case equals arithmetic; gap $100,000; required $1,333.33/mo |
| 401(k) | Match = salary × min(employee%, limit%) × match%; non-elective %; monthly accrual; "match left on the table". IRS limits come from the **versioned table** (TY2025: $23,500 / $7,500 / $11,250; TY2026: $24,500 / $8,000 / $11,250), shown as a warning only; projections are not capped. | INV: $10k + $3k match; $2,000 left on the table |
| IRA / Roth | Annual contributions (start or end of year); the account type is a label only. IRA limits come from the versioned table (TY2025 $7,000 + $1,000; TY2026 $7,500 + $1,100). | INV: $7k × 2 at 10% → $14,700 |
| FIRE | Target = expenses ÷ withdrawal rate (user-chosen); growth at the real return; years to target by simulation; sensitivity to withdrawal rates 3–5% and returns ±2% | INV: target $1M, 0 years, real 0% |

## 6. Income & taxes

**Tax rule data**: [src/domain/assumptions/taxRules.ts](src/domain/assumptions/taxRules.ts), version `2026.1`, updated 2026-10-08. Sources: IRS Rev. Proc. 2024-40 (TY2025 brackets), Pub. L. 119-21 / IR-2025-103 (TY2025 standard deduction $15,750 / $31,500 / $23,625), Rev. Proc. 2025-32 (TY2026 brackets; standard deduction $16,100 / $32,200 / $24,150; additional deduction $1,650 / $2,050), SSA wage base ($176,100 / $184,500), IRS Notices 2024-80 and 2025-67 (retirement limits). Unsupported years are **rejected with guidance, never approximated**.

| Calculator | Formula | Tests (TIB) |
|---|---|---|
| Federal income tax | AGI = income − adjustments; deduction = standard (+ $ per age/blind box) or itemized; taxable = AGI − deduction; bracket tax; nonrefundable credits capped at tax; marginal and effective rates; refund/owed vs. withholding. Capital-gains rates, AMT, NIIT, new OBBBA deductions and refundable credits are excluded (warning shown). | Every published "plus" amount in Tables 1–4 for 2025 and 2026 reproduced exactly; 2026 single $100k taxable → $16,712; 2025 MFJ $200k → $33,828; below the deduction → $0; 2019 rejected; additional deduction |
| Take-home pay | Manual mode uses the entered withholding. Estimate mode: annualized (gross − pre-tax) − standard deduction → brackets ÷ periods. FICA: SS 6.2% to the wage base on wages less Section 125; Medicare 1.45% + 0.9% withholding over $200k; 401(k) deferrals stay subject to FICA. State and local use the user's effective rates. Labeled as an estimate, not employer withholding. | SS $241.80 / Medicare $56.55 on $3,900 wages; estimate uses brackets |
| State income tax | Verified $0 for the 9 states without a wage income tax (AK, FL, NV, NH, SD, TN, TX, WA, WY, with notes for NH and WA). All other states and DC use a **clearly labeled manual effective-rate mode**. | 51 jurisdictions; TX $0; CA manual 6% |
| Self-employment tax | Profit × 92.35% = net earnings (none under $400). SS 12.4% up to (wage base − W-2 wages); Medicare 2.9%; additional 0.9% over (threshold − W-2 wages); half-SE deduction; income tax at the user's rate; monthly and quarterly reserves. QBI, credits and entities are not modeled. | $100k profit: NE $92,350, SS $11,451.40, Medicare $2,678.15, SE $14,129.55, half $7,064.78; W-2 at the wage base → $0 SS |
| Salary ↔ hourly | Paid hours = hours/week × paid weeks (configurable; no assumed 2,080) | $52k/40h → $25; 37.5h → $26.67; $25/h × 50 weeks → $50k |
| Overtime | User multipliers for OT and double time | $20 × 40 + $30 × 5 = $950 |
| Raise | Real raise = (1+raise)/(1+π) − 1 | 5%/3% → 1.94% |
| Income growth | Geometric growth; cumulative sum | 0% × 3 years → 3× |

## 7. Budget & planning

| Calculator | Formula | Tests (TIB) |
|---|---|---|
| Monthly budget | Remaining = income − expenses; savings rate = (planned savings + surplus) ÷ income | ✓ |
| 50/30/20 | Targets from user percentages (must total 100%); actual vs. target | rejects 110%; needs $2,500 |
| Net worth | Assets − liabilities; dated snapshots stored in integer cents | $110,000; snapshot cents exact (DB tests) |
| Savings goal | Completion %, gap, required monthly (PMT), estimated completion by simulation | 12 months → $1,000 |
| Subscriptions | Annual = amount × bills/year; monthly = annual ÷ 12 | $240/yr, $20/mo |
| Emergency budget | Runway = (cash − one-time) ÷ (expenses − reduced income); 0/10/20/30% cut scenarios | 4.0 months |

---

## 8. Validation & error handling
Every calculator runs through Zod schemas derived from its fields (`src/calculators/validation.ts`). Examples: "Enter home price.", "Enter a loan term greater than zero.", "Down payment cannot exceed the home price." Calculation-time conditions such as a payment below the interest charge, an undefined CAGR or an unsupported tax year throw `CalculationError` with a user-facing message. Any other error is replaced by a generic message, so raw JavaScript exceptions never reach the UI (REG, E2E).
