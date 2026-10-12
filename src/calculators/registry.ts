import { budgetCalculators } from './definitions/budget';
import { incomeCalculators } from './definitions/income';
import { retirementCalculators, savingsCalculators } from './definitions/investments';
import { loanCalculators } from './definitions/loans';
import { mortgageCalculators } from './definitions/mortgage';
import type { AnyCalculator, CategoryDefinition, CategoryId } from './types';

export const CATEGORIES: CategoryDefinition[] = [
  { id: 'mortgage', title: 'Mortgage & Home', description: 'Payments, payoff, refinancing, affordability, and real estate', icon: 'house', keywords: ['home', 'house', 'real estate', 'property'] },
  { id: 'loans', title: 'Loans & Debt', description: 'Auto, personal, student loans, credit cards, and payoff plans', icon: 'creditCard', keywords: ['debt', 'loan', 'credit card'] },
  { id: 'savings', title: 'Savings & Investments', description: 'Compound interest, investing, CDs, and savings goals', icon: 'trendingUp', keywords: ['invest', 'save', 'interest', 'growth'] },
  { id: 'retirement', title: 'Retirement', description: 'Retirement planning, 401(k), IRA, and FIRE', icon: 'sun', keywords: ['retire', 'pension', '401k', 'ira'] },
  { id: 'income', title: 'Income & Taxes', description: 'Salary, take-home pay, and tax estimates', icon: 'landmark', keywords: ['tax', 'salary', 'paycheck', 'income'] },
  { id: 'budget', title: 'Budget & Planning', description: 'Budgets, net worth, goals, and subscriptions', icon: 'wallet', keywords: ['budget', 'plan', 'goals', 'spending'] },
];

export const CALCULATORS: AnyCalculator[] = [...mortgageCalculators, ...loanCalculators, ...savingsCalculators, ...retirementCalculators, ...incomeCalculators, ...budgetCalculators];

const byId = new Map(CALCULATORS.map((c) => [c.id, c]));

export const getCalculator = (id: string): AnyCalculator | undefined => byId.get(id);
export const getCategory = (id: string): CategoryDefinition | undefined => CATEGORIES.find((c) => c.id === id);
export const calculatorsInCategory = (id: CategoryId): AnyCalculator[] => CALCULATORS.filter((c) => c.category === id);
export const popularCalculators = (): AnyCalculator[] => CALCULATORS.filter((c) => c.popular);

/** Quick-access shortcuts shown on the home screen. */
export const QUICK_ACCESS_IDS = ['mortgage', 'extra-payments', 'refinance', 'loan', 'compound-interest', 'retirement'];
