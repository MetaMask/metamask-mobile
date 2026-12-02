import { glassHeaderClassName } from './glassHeaderClassName';

describe('glassHeaderClassName', () => {
  it('uses px-4 when the caller passes no classes', () => {
    expect(glassHeaderClassName()).toBe('px-4');
    expect(glassHeaderClassName('')).toBe('px-4');
    expect(glassHeaderClassName(undefined, undefined)).toBe('px-4');
  });

  it('keeps caller classes and lets px-4 win over horizontal padding', () => {
    expect(glassHeaderClassName('min-h-14 h-auto px-2 bg-default')).toBe(
      'min-h-14 h-auto px-2 bg-default px-4',
    );
  });

  it('keeps the merge order of multiple class strings', () => {
    expect(glassHeaderClassName('bg-default', 'bg-muted')).toBe(
      'bg-default bg-muted px-4',
    );
  });
});
