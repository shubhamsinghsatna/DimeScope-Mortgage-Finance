import { roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { fixedRateSchedule } from './amortization';
import { ltvPercent, monthlyFromAnnualRate, pmiMilestones } from './mortgage';

/** Monthly rate equivalent to an annual compound rate. Supports negative rates above −100%. */
export const monthlyFromAnnual = (annualPercent: number): number => (1 + annualPercent / 100) ** (1 / 12) - 1;

/**
 * Internal rate of return for evenly spaced cash flows (bisection on NPV).
 * Returns null when no sign change exists (IRR undefined).
 */
export function irr(cashFlows: number[]): number | null {
  const npv = (rate: number) => cashFlows.reduce((sum, cf, t) => sum + cf / (1 + rate) ** t, 0);
  let lo = -0.9999;
  let hi = 10;
  let fLo = npv(lo);
  const fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-9) return mid;
    if (fLo * fMid < 0) hi = mid;
    else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

/* -------------------------------------------------------------------------- */
/*                         7.12  Rent vs. buy                                 */
/* -------------------------------------------------------------------------- */

export interface RentVsBuyInput {
  monthlyRent: number;
  rentIncrease: number;
  rentersInsuranceMonthly: number;
  homePrice: number;
  downPayment: number;
  annualRate: number;
  termYears: number;
  propertyTaxRate: number;
  insuranceAnnual: number;
  hoaMonthly: number;
  maintenanceRate: number;
  pmiRate: number;
  appreciation: number;
  costInflation: number;
  investmentReturn: number;
  buyingClosingCostPercent: number;
  sellingCostPercent: number;
  years: number;
  startDate: string;
}

export interface RentVsBuyYear {
  year: number;
  rentPaidCumulative: number;
  ownerOutflowCumulative: number;
  homeValue: number;
  mortgageBalance: number;
  buyerNetWorth: number;
  renterNetWorth: number;
  advantage: number;
}

export interface RentVsBuyResult {
  totalRentPaid: number;
  ownerCashOutflow: number;
  upfrontCost: number;
  closingCosts: number;
  homeValueAtEnd: number;
  remainingBalance: number;
  equity: number;
  saleProceedsAfterCosts: number;
  opportunityCostOfDownPayment: number;
  buyerNetWorth: number;
  renterNetWorth: number;
  netPosition: number;
  breakEvenYear: number | null;
  firstMonthOwnerCost: number;
  firstMonthRent: number;
  years: RentVsBuyYear[];
  sensitivity: { label: string; netPosition: number }[];
}

function simulateRentVsBuy(input: RentVsBuyInput): Omit<RentVsBuyResult, 'sensitivity'> {
  const months = Math.round(input.years * 12);
  const loan = Math.max(0, input.homePrice - input.downPayment);
  const termMonths = Math.round(input.termYears * 12);
  const schedule = fixedRateSchedule({ principal: loan, annualRate: input.annualRate, termPeriods: termMonths, frequency: 'monthly', firstPaymentDate: input.startDate });
  const originalLtv = ltvPercent(loan, input.homePrice);
  const pmiMonthly = originalLtv > 80 ? monthlyFromAnnualRate(loan, input.pmiRate) : 0;
  const pmiMonths = pmiMonthly > 0 ? pmiMilestones(schedule.rows, input.homePrice, termMonths).monthsCharged : 0;

  const closingCosts = roundMoney((input.homePrice * input.buyingClosingCostPercent) / 100);
  const upfront = input.downPayment + closingCosts;
  const mr = monthlyFromAnnual(input.investmentReturn);
  const appreciationMonthly = monthlyFromAnnual(input.appreciation);

  let renterPortfolio = upfront;
  let buyerPortfolio = 0;
  let rentPaid = 0;
  let ownerOutflow = upfront;
  let firstMonthOwnerCost = 0;
  let firstMonthRent = 0;
  const years: RentVsBuyYear[] = [];
  let breakEvenYear: number | null = null;
  let balance = loan;
  let value = input.homePrice;

  for (let m = 1; m <= months; m++) {
    const yearIdx = Math.floor((m - 1) / 12);
    const growth = (1 + input.costInflation / 100) ** yearIdx;
    const rent = input.monthlyRent * (1 + input.rentIncrease / 100) ** yearIdx + input.rentersInsuranceMonthly * growth;
    const row = schedule.rows[m - 1];
    const pi = row ? row.totalPayment : 0;
    const pmi = m <= pmiMonths ? pmiMonthly : 0;
    const tax = (value * input.propertyTaxRate) / 100 / 12;
    const insurance = (input.insuranceAnnual * growth) / 12;
    const hoa = input.hoaMonthly * growth;
    const maintenance = (value * input.maintenanceRate) / 100 / 12;
    const ownerCost = pi + pmi + tax + insurance + hoa + maintenance;
    if (m === 1) {
      firstMonthOwnerCost = ownerCost;
      firstMonthRent = rent;
    }
    rentPaid += rent;
    ownerOutflow += ownerCost;
    // Whoever spends less each month invests the difference at the assumed return.
    const diff = ownerCost - rent;
    renterPortfolio = renterPortfolio * (1 + mr) + Math.max(0, diff);
    buyerPortfolio = buyerPortfolio * (1 + mr) + Math.max(0, -diff);
    value *= 1 + appreciationMonthly;
    balance = row ? row.closingBalance : 0;

    if (m % 12 === 0 || m === months) {
      const buyerNetWorth = value * (1 - input.sellingCostPercent / 100) - balance + buyerPortfolio;
      const renterNetWorth = renterPortfolio;
      const year = Math.ceil(m / 12);
      if (breakEvenYear === null && buyerNetWorth >= renterNetWorth) breakEvenYear = year;
      years.push({
        year,
        rentPaidCumulative: roundMoney(rentPaid),
        ownerOutflowCumulative: roundMoney(ownerOutflow),
        homeValue: roundMoney(value),
        mortgageBalance: roundMoney(balance),
        buyerNetWorth: roundMoney(buyerNetWorth),
        renterNetWorth: roundMoney(renterNetWorth),
        advantage: roundMoney(buyerNetWorth - renterNetWorth),
      });
    }
  }
  const saleNet = value * (1 - input.sellingCostPercent / 100);
  const buyerNetWorth = saleNet - balance + buyerPortfolio;
  return {
    totalRentPaid: roundMoney(rentPaid),
    ownerCashOutflow: roundMoney(ownerOutflow),
    upfrontCost: roundMoney(upfront),
    closingCosts,
    homeValueAtEnd: roundMoney(value),
    remainingBalance: roundMoney(balance),
    equity: roundMoney(value - balance),
    saleProceedsAfterCosts: roundMoney(saleNet - balance),
    opportunityCostOfDownPayment: roundMoney(upfront * ((1 + input.investmentReturn / 100) ** input.years - 1)),
    buyerNetWorth: roundMoney(buyerNetWorth),
    renterNetWorth: roundMoney(renterPortfolio),
    netPosition: roundMoney(buyerNetWorth - renterPortfolio),
    breakEvenYear,
    firstMonthOwnerCost: roundMoney(firstMonthOwnerCost),
    firstMonthRent: roundMoney(firstMonthRent),
    years,
  };
}

export function calculateRentVsBuy(input: RentVsBuyInput): RentVsBuyResult {
  if (input.homePrice <= 0) throw new CalculationError('Enter a home price greater than zero.', 'homePrice');
  if (input.downPayment > input.homePrice) throw new CalculationError('Down payment cannot exceed the home price.', 'downPayment');
  if (input.years <= 0) throw new CalculationError('Enter how many years you expect to stay.', 'years');
  const base = simulateRentVsBuy(input);
  const variant = (label: string, patch: Partial<RentVsBuyInput>) => ({ label, netPosition: simulateRentVsBuy({ ...input, ...patch }).netPosition });
  const sensitivity = [
    variant(`Appreciation ${input.appreciation - 2}%`, { appreciation: input.appreciation - 2 }),
    variant(`Appreciation ${input.appreciation + 2}%`, { appreciation: input.appreciation + 2 }),
    variant(`Rent growth ${input.rentIncrease - 1}%`, { rentIncrease: input.rentIncrease - 1 }),
    variant(`Rent growth ${input.rentIncrease + 1}%`, { rentIncrease: input.rentIncrease + 1 }),
    variant(`Investment return ${input.investmentReturn - 2}%`, { investmentReturn: input.investmentReturn - 2 }),
    variant(`Investment return ${input.investmentReturn + 2}%`, { investmentReturn: input.investmentReturn + 2 }),
  ];
  return { ...base, sensitivity };
}

/* -------------------------------------------------------------------------- */
/*                     7.18  Rental property investment                       */
/* -------------------------------------------------------------------------- */

export interface RentalInput {
  purchasePrice: number;
  downPayment: number;
  closingCosts: number;
  annualRate: number;
  termYears: number;
  monthlyRent: number;
  otherMonthlyIncome: number;
  vacancyRate: number;
  propertyTaxAnnual: number;
  insuranceAnnual: number;
  maintenanceRate: number; // % of gross rent
  managementRate: number; // % of collected income
  capexRate: number; // % of gross rent
  hoaMonthly: number;
  otherMonthlyExpenses: number;
  appreciation: number;
  rentGrowth: number;
  expenseGrowth: number;
  holdYears: number;
  sellingCostPercent: number;
  startDate: string;
}

export interface RentalYear {
  year: number;
  grossIncome: number;
  vacancyLoss: number;
  operatingExpenses: number;
  noi: number;
  debtService: number;
  cashFlow: number;
  principalPaid: number;
  propertyValue: number;
  loanBalance: number;
  equity: number;
}

export interface RentalResult {
  grossScheduledIncome: number;
  effectiveGrossIncome: number;
  operatingExpenses: number;
  noi: number;
  monthlyNoi: number;
  debtService: number;
  monthlyPayment: number;
  annualCashFlow: number;
  monthlyCashFlow: number;
  capRate: number;
  cashOnCash: number | null;
  dscr: number | null;
  initialInvestment: number;
  loanAmount: number;
  expenseBreakdown: { label: string; value: number }[];
  years: RentalYear[];
  totalCashFlow: number;
  saleProceeds: number;
  equityGrowthFromPaydown: number;
  equityGrowthFromAppreciation: number;
  totalReturn: number;
  irr: number | null;
}

export function calculateRental(input: RentalInput): RentalResult {
  if (input.purchasePrice <= 0) throw new CalculationError('Enter a purchase price greater than zero.', 'purchasePrice');
  if (input.downPayment > input.purchasePrice) throw new CalculationError('Down payment cannot exceed the purchase price.', 'downPayment');
  const loan = Math.max(0, input.purchasePrice - input.downPayment);
  const schedule = fixedRateSchedule({ principal: loan, annualRate: input.annualRate, termPeriods: Math.round(input.termYears * 12), frequency: 'monthly', firstPaymentDate: input.startDate });
  const hold = Math.max(1, Math.round(input.holdYears));
  const initialInvestment = input.downPayment + input.closingCosts;

  const years: RentalYear[] = [];
  let value = input.purchasePrice;
  let totalCashFlow = 0;
  const flows: number[] = [-initialInvestment];
  let year1Breakdown: { label: string; value: number }[] = [];

  for (let y = 1; y <= hold; y++) {
    const rg = (1 + input.rentGrowth / 100) ** (y - 1);
    const eg = (1 + input.expenseGrowth / 100) ** (y - 1);
    const grossRent = input.monthlyRent * 12 * rg;
    const gross = grossRent + input.otherMonthlyIncome * 12 * rg;
    const vacancy = (gross * input.vacancyRate) / 100;
    const egi = gross - vacancy;
    const breakdown = [
      { label: 'Property taxes', value: input.propertyTaxAnnual * eg },
      { label: 'Insurance', value: input.insuranceAnnual * eg },
      { label: 'Maintenance', value: (grossRent * input.maintenanceRate) / 100 },
      { label: 'Property management', value: (egi * input.managementRate) / 100 },
      { label: 'CapEx reserves', value: (grossRent * input.capexRate) / 100 },
      { label: 'HOA', value: input.hoaMonthly * 12 * eg },
      { label: 'Other expenses', value: input.otherMonthlyExpenses * 12 * eg },
    ];
    if (y === 1) year1Breakdown = breakdown.map((b) => ({ label: b.label, value: roundMoney(b.value) }));
    const opex = breakdown.reduce((s, b) => s + b.value, 0);
    const noi = egi - opex;
    const rows = schedule.rows.slice((y - 1) * 12, y * 12);
    const debtService = rows.reduce((s, r) => s + r.totalPayment, 0);
    const principalPaid = rows.reduce((s, r) => s + r.principal + r.extra, 0);
    const balance = rows.length ? rows[rows.length - 1]!.closingBalance : y * 12 <= schedule.rows.length ? loan : 0;
    value *= 1 + input.appreciation / 100;
    const cashFlow = noi - debtService;
    totalCashFlow += cashFlow;
    years.push({
      year: y,
      grossIncome: roundMoney(gross),
      vacancyLoss: roundMoney(vacancy),
      operatingExpenses: roundMoney(opex),
      noi: roundMoney(noi),
      debtService: roundMoney(debtService),
      cashFlow: roundMoney(cashFlow),
      principalPaid: roundMoney(principalPaid),
      propertyValue: roundMoney(value),
      loanBalance: roundMoney(balance),
      equity: roundMoney(value - balance),
    });
    flows.push(cashFlow);
  }

  const last = years[years.length - 1]!;
  const saleProceeds = last.propertyValue * (1 - input.sellingCostPercent / 100) - last.loanBalance;
  flows[flows.length - 1] = (flows[flows.length - 1] ?? 0) + saleProceeds;
  const y1 = years[0]!;
  const monthlyPayment = schedule.rows[0]?.payment ?? 0;
  return {
    grossScheduledIncome: y1.grossIncome,
    effectiveGrossIncome: roundMoney(y1.grossIncome - y1.vacancyLoss),
    operatingExpenses: y1.operatingExpenses,
    noi: y1.noi,
    monthlyNoi: roundMoney(y1.noi / 12),
    debtService: y1.debtService,
    monthlyPayment,
    annualCashFlow: y1.cashFlow,
    monthlyCashFlow: roundMoney(y1.cashFlow / 12),
    capRate: (y1.noi / input.purchasePrice) * 100,
    cashOnCash: initialInvestment > 0 ? (y1.cashFlow / initialInvestment) * 100 : null,
    dscr: y1.debtService > 0 ? y1.noi / y1.debtService : null,
    initialInvestment: roundMoney(initialInvestment),
    loanAmount: roundMoney(loan),
    expenseBreakdown: year1Breakdown,
    years,
    totalCashFlow: roundMoney(totalCashFlow),
    saleProceeds: roundMoney(saleProceeds),
    equityGrowthFromPaydown: roundMoney(loan - last.loanBalance),
    equityGrowthFromAppreciation: roundMoney(last.propertyValue - input.purchasePrice),
    totalReturn: roundMoney(totalCashFlow + saleProceeds - initialInvestment),
    irr: initialInvestment > 0 ? irr(flows) : null,
  };
}
