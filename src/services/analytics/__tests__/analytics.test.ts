import { screenNameForPath, track, trackScreen } from '../analytics';

describe('screenNameForPath', () => {
  it('keeps route names', () => {
    expect(screenNameForPath('/')).toBe('/');
    expect(screenNameForPath('/calculator/mortgage')).toBe('/calculator/mortgage');
    expect(screenNameForPath('/settings/about')).toBe('/settings/about');
  });

  it('replaces record ids so saved items are not identifiable', () => {
    expect(screenNameForPath('/saved/3f2b8c1e-9a4d-4b7e-8f21-0c9d6e5a1b23')).toBe('/saved/:id');
    expect(screenNameForPath('/saved/1733734400000')).toBe('/saved/:id');
    expect(screenNameForPath('/planning/0f1e2d3c4b5a69788796a5b4')).toBe('/planning/:id');
  });
});

describe('without Firebase in the build', () => {
  it('never throws', () => {
    expect(() => track({ name: 'export_completed', params: { format: 'pdf' } })).not.toThrow();
    expect(() => trackScreen('/')).not.toThrow();
  });
});
