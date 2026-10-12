/**
 * End-to-end-style test of the spec's sample user journey (§26) through the real
 * calculator screen, form, validation, calculation engine, and SQLite repositories.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { setDbForTesting } from '@/database/client';
import { migrate } from '@/database/migrations';
import { listSaved } from '@/database/repositories/savedCalculations';
import { createNodeSqliteDb } from '@/database/testing/nodeSqlite';

import { CalculatorScreen } from '../CalculatorScreen';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), replace: jest.fn() },
}));

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@/services/notifications/reminders', () => ({ scheduleSubscriptionReminders: jest.fn() }));
jest.mock('@/services/exports/share', () => ({ exportPdf: jest.fn(), exportCsv: jest.fn(), ExportError: class extends Error {} }));
jest.mock('@/components/ads/useRewardedUnlock', () => ({ useRewardedUnlock: (cb: () => void) => ({ request: cb, adRequired: false }) }));

let db: ReturnType<typeof createNodeSqliteDb>;

beforeEach(async () => {
  jest.useFakeTimers();
  db = createNodeSqliteDb();
  await migrate(db);
  setDbForTesting(db);
});

afterEach(() => {
  jest.useRealTimers();
  setDbForTesting(null);
  db.close();
});

const settle = async () => {
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
};

it('calculates, recalculates, and saves "My First House"', async () => {
  await render(<CalculatorScreen id="mortgage" />);
  await settle();

  // $400,000 home, $80,000 down, 6.5%, 30 years, $4,800 tax, $1,800 insurance, $100 HOA.
  expect(screen.getAllByText('$2,672.62').length).toBeGreaterThan(0);
  expect(screen.getByText('Example values — replace them with your own')).toBeTruthy();

  // Change the interest rate to 5.75%.
  const rate = screen.getByLabelText('Interest rate, percent');
  await fireEvent(rate, 'focus');
  await fireEvent.changeText(rate, '5.75');
  await settle();
  expect(screen.getAllByText('$2,517.43').length).toBeGreaterThan(0);

  // Save the scenario.
  await fireEvent.press(screen.getByLabelText('Save'));
  const name = screen.getByLabelText('Name');
  await fireEvent.changeText(name, 'My First House');
  jest.useRealTimers();
  await fireEvent.press(screen.getAllByLabelText('Save').at(-1)!);
  await waitFor(async () => expect(await listSaved()).toHaveLength(1));
  const saved = await listSaved();
  expect(saved).toHaveLength(1);
  expect(saved[0]!.name).toBe('My First House');
  expect(saved[0]!.inputs.annualRate).toBe(5.75);
  expect(saved[0]!.resultSnapshot.primary?.value).toBe(2517.43);
});

it('shows a friendly validation message instead of results for an invalid term', async () => {
  await render(<CalculatorScreen id="amortization" />);
  await settle();
  const chip = screen.getByLabelText('Loan term: Custom');
  await fireEvent.press(chip);
  await settle();
  expect(screen.getByText('Enter loan term.')).toBeTruthy();
  expect(screen.getByText(/Fix the highlighted field/)).toBeTruthy();
});

it('shows a not-found state for an unknown calculator', async () => {
  await render(<CalculatorScreen id="does-not-exist" />);
  expect(screen.getByText('Calculator not found')).toBeTruthy();
});
