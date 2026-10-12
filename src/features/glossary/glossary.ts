/** Plain-English definitions for US personal-finance terms used in the app. */
export interface GlossaryTerm {
  id: string;
  term: string;
  definition: string;
}

export const GLOSSARY: GlossaryTerm[] = [
  { id: 'principal', term: 'Principal', definition: 'The amount you borrowed (or still owe), not counting interest. Each loan payment reduces principal by whatever is left after interest is covered.' },
  { id: 'interest', term: 'Interest', definition: 'What a lender charges you for borrowing money — or what a bank pays you for deposits. It is usually stated as an annual percentage rate.' },
  { id: 'apr', term: 'APR (Annual Percentage Rate)', definition: 'The yearly cost of a loan including the interest rate plus certain fees, expressed as a percentage. Because it includes fees, a loan’s APR is usually higher than its interest rate. APR and interest rate are not the same thing.' },
  { id: 'apy', term: 'APY (Annual Percentage Yield)', definition: 'What a savings account or CD actually earns in a year, including the effect of compounding. A 5.00% rate compounded monthly is about a 5.12% APY. Banks advertise APY for deposits.' },
  { id: 'amortization', term: 'Amortization', definition: 'Paying off a loan with regular, equal payments. Early payments are mostly interest; later payments are mostly principal. An amortization schedule shows that split for every payment.' },
  { id: 'pmi', term: 'PMI (Private Mortgage Insurance)', definition: 'Insurance that protects the lender — not you — on a conventional loan when you put less than 20% down. You can usually request cancellation once you reach 20% equity, and it ends automatically at 22% equity if you are current. FHA loans have their own mortgage insurance (MIP) with different rules.' },
  { id: 'ltv', term: 'LTV (Loan-to-Value)', definition: 'Your loan balance divided by the home’s value. A $320,000 loan on a $400,000 home is 80% LTV. Combined LTV (CLTV) includes every loan secured by the home.' },
  { id: 'dti', term: 'DTI (Debt-to-Income Ratio)', definition: 'Your monthly debt payments divided by your gross (pre-tax) monthly income. Lenders use it to judge how much more debt you can handle; each lender and loan program sets its own limits.' },
  { id: 'closing-costs', term: 'Closing costs', definition: 'Fees and charges paid when a mortgage closes — such as origination, appraisal, title, and recording fees — plus prepaid items like insurance and interest. They are separate from your down payment.' },
  { id: 'escrow', term: 'Escrow', definition: 'An account your mortgage servicer uses to collect part of each payment for property taxes and homeowners insurance, then pays those bills for you. Escrow amounts change when taxes or insurance change.' },
  { id: 'equity', term: 'Equity', definition: 'The part of your home you actually own: its value minus everything you owe on it. Equity grows as you pay down the loan and if the home’s value rises.' },
  { id: 'refinancing', term: 'Refinancing', definition: 'Replacing your current loan with a new one, often to get a lower rate, change the term, or take cash out. Refinancing has closing costs, so it pays off only if you keep the new loan long enough.' },
  { id: 'heloc', term: 'HELOC (Home Equity Line of Credit)', definition: 'A revolving credit line secured by your home. You can borrow during a draw period (often interest-only), then repay principal and interest during a repayment period. Rates are usually variable.' },
  { id: 'inflation', term: 'Inflation', definition: 'The general rise in prices over time, which reduces what a dollar can buy. If inflation is 3% a year, something that costs $100 today costs about $103 next year.' },
  { id: 'cagr', term: 'CAGR (Compound Annual Growth Rate)', definition: 'The steady yearly growth rate that would take an investment from its starting value to its ending value. It smooths over ups and downs, so it does not show volatility.' },
  { id: 'roi', term: 'ROI (Return on Investment)', definition: 'Your gain or loss as a percentage of what you put in. Simple ROI does not account for how long you invested or when money went in or out.' },
  { id: 'compound-interest', term: 'Compound interest', definition: 'Earning interest on your interest. Each period’s interest is added to the balance, so the next period earns interest on a larger amount. The more often interest compounds, the faster balances grow.' },
  { id: 'taxable-income', term: 'Taxable income', definition: 'The income your federal tax is calculated on: your adjusted gross income minus the standard deduction or your itemized deductions (and certain other deductions).' },
  { id: 'marginal-tax-rate', term: 'Marginal tax rate', definition: 'The rate applied to your last dollar of taxable income — your highest bracket. Moving into a higher bracket only taxes the dollars above that threshold at the higher rate.' },
  { id: 'effective-tax-rate', term: 'Effective tax rate', definition: 'Your total tax divided by your income: the average rate you actually pay. It is always lower than or equal to your marginal rate.' },
];

export const getGlossaryTerm = (id: string) => GLOSSARY.find((g) => g.id === id);
