import { CALCULATORS, CATEGORIES } from '@/calculators/registry';
import type { AnyCalculator } from '@/calculators/types';

/**
 * Offline calculator search. Matches titles, keywords, category names, common US
 * synonyms, and tolerates small typos (Damerau–Levenshtein distance on word prefixes).
 */

const SYNONYMS: Record<string, string[]> = {
  house: ['home', 'mortgage', 'property'],
  home: ['house', 'mortgage'],
  car: ['auto', 'vehicle'],
  truck: ['auto', 'vehicle'],
  auto: ['car', 'vehicle'],
  refi: ['refinance'],
  payoff: ['pay off', 'extra payments', 'debt'],
  debt: ['loan', 'credit card', 'payoff'],
  cc: ['credit card'],
  card: ['credit card'],
  salary: ['income', 'wage', 'pay'],
  paycheck: ['take home', 'salary'],
  wage: ['salary', 'hourly'],
  tax: ['taxes', 'irs', 'federal', 'state'],
  taxes: ['tax'],
  invest: ['investment', 'returns', 'stocks'],
  stocks: ['investment', 'dividend'],
  retire: ['retirement', '401k', 'ira'],
  pension: ['retirement'],
  saving: ['savings'],
  save: ['savings'],
  interest: ['compound interest', 'apy', 'rate'],
  budget: ['budgeting', 'spending', 'expenses'],
  rent: ['rent vs buy', 'rental'],
  equity: ['home equity', 'heloc'],
  apy: ['savings', 'cd'],
  emergency: ['emergency fund', 'rainy day'],
  kids: ['college'],
  tuition: ['college'],
  school: ['college', 'student loan'],
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(k\)/g, 'k')
    .replace(/[^a-z0-9%/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const cur = new Array<number>(b.length + 1).fill(0);
  let prevPrev: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = cur[0]!;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, (prevPrev[j - 2] ?? v) + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prevPrev = [...prev];
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j]!;
  }
  return prev[b.length]!;
}

interface IndexEntry {
  calculator: AnyCalculator;
  title: string;
  words: string[];
  haystack: string;
}

const INDEX: IndexEntry[] = CALCULATORS.map((c) => {
  const category = CATEGORIES.find((x) => x.id === c.category);
  const haystack = normalize([c.title, c.shortTitle, c.description, ...c.keywords, category?.title ?? '', ...(category?.keywords ?? [])].join(' '));
  return { calculator: c, title: normalize(`${c.title} ${c.shortTitle}`), words: Array.from(new Set(haystack.split(' '))), haystack };
});

const tokenScore = (token: string, entry: IndexEntry): number => {
  const titleWords = entry.title.split(' ');
  if (titleWords.includes(token)) return 8;
  if (entry.words.includes(token)) return 7;
  if (titleWords.some((w) => w.startsWith(token))) return 6;
  if (entry.haystack.includes(token)) return 3;
  if (token.length >= 4) {
    const max = token.length >= 7 ? 2 : 1;
    for (const w of entry.words) {
      if (w.length < 3) continue;
      const prefix = w.slice(0, Math.max(token.length, Math.min(w.length, token.length + 1)));
      if (editDistance(token, prefix, max) <= max || editDistance(token, w, max) <= max) return 2;
    }
  }
  return 0;
};

export function searchCalculators(query: string, limit = 30): AnyCalculator[] {
  const q = normalize(query);
  if (!q) return [];
  const tokens = q.split(' ').filter(Boolean);
  const scored = INDEX.map((entry) => {
    let score = 0;
    if (entry.haystack.includes(q)) score += 8;
    for (const t of tokens) {
      let best = tokenScore(t, entry);
      for (const syn of SYNONYMS[t] ?? []) best = Math.max(best, entry.haystack.includes(normalize(syn)) ? 2 : 0);
      if (best === 0) return { entry, score: 0 };
      score += best;
    }
    if (entry.calculator.popular) score += 0.5;
    return { entry, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.calculator.title.localeCompare(b.entry.calculator.title));
  return scored.slice(0, limit).map((s) => s.entry.calculator);
}
