/**
 * A calculation that cannot produce a meaningful result for the given inputs
 * (e.g. a payment that never covers interest). The message is user-facing, so
 * write it in plain English and tell the user what to change.
 */
export class CalculationError extends Error {
  readonly field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.name = 'CalculationError';
    this.field = field;
  }
}

export const isCalculationError = (error: unknown): error is CalculationError =>
  error instanceof CalculationError || (error instanceof Error && error.name === 'CalculationError');
