import { glassHeaderClassName } from './glassHeaderClassName';

describe('glassHeaderClassName', () => {
  it('uses px-4 when the caller passes no classes', () => {
    expect(glassHeaderClassName()).toBe('px-4');
    expect(glassHeaderClassName('')).toBe('px-4');
    expect(glassHeaderClassName(undefined, undefined)).toBe('px-4');
  });

  it('puts px-4 first and keeps caller layout classes after it', () => {
    expect(glassHeaderClassName('min-h-14 h-auto bg-default')).toBe(
      'px-4 min-h-14 h-auto bg-default',
    );
  });

  it('lets a caller px-* come after the px-4 default', () => {
    expect(glassHeaderClassName('px-6')).toBe('px-4 px-6');
  });

  it('keeps the merge order of multiple class strings', () => {
    expect(glassHeaderClassName('bg-default', 'bg-muted')).toBe(
      'px-4 bg-default bg-muted',
    );
  });
});
