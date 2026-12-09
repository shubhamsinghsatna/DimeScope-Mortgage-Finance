import { decideStoreUpdate } from '../updateDecision';

const config = (minVersionCode: number, latestVersionCode: number) => ({ minVersionCode, latestVersionCode, title: '', message: '' });

describe('decideStoreUpdate', () => {
  it('does nothing when Remote Config has no update values', () => {
    expect(decideStoreUpdate(2, config(0, 0), 0)).toBeNull();
  });

  it('requires an update below the minimum version code', () => {
    expect(decideStoreUpdate(2, config(3, 3), 0)).toBe('required');
    // "Not now" on an optional prompt never skips a required update.
    expect(decideStoreUpdate(2, config(3, 4), 4)).toBe('required');
  });

  it('offers an optional update below the latest version code', () => {
    expect(decideStoreUpdate(2, config(0, 3), 0)).toBe('optional');
    expect(decideStoreUpdate(2, config(2, 3), 0)).toBe('optional');
  });

  it('offers each optional version only until it is dismissed', () => {
    expect(decideStoreUpdate(2, config(0, 3), 3)).toBeNull();
    expect(decideStoreUpdate(2, config(0, 4), 3)).toBe('optional');
  });

  it('does nothing for up-to-date or newer builds', () => {
    expect(decideStoreUpdate(3, config(3, 3), 0)).toBeNull();
    expect(decideStoreUpdate(5, config(3, 4), 0)).toBeNull();
  });

  it('ignores an unknown build version', () => {
    expect(decideStoreUpdate(Number(undefined), config(3, 3), 0)).toBeNull();
    expect(decideStoreUpdate(0, config(3, 3), 0)).toBeNull();
  });
});
