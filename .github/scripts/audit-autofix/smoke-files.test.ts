import { pickSmokeFile } from './smoke-files.ts';

describe('pickSmokeFile', () => {
  const files = [
    'README.md',
    'app/a.test.ts',
    'app/types.d.ts',
    'app/__mocks__/b.ts',
    'app/Foo.stories.tsx',
    'app/util/c.ts',
    'app/components/D.tsx',
  ];

  it('picks the first app source file of each extension', () => {
    expect(pickSmokeFile(files, '.ts')).toBe('app/util/c.ts');
    expect(pickSmokeFile(files, '.tsx')).toBe('app/components/D.tsx');
  });

  it('returns undefined when nothing matches', () => {
    expect(pickSmokeFile(['app/x.test.tsx'], '.tsx')).toBeUndefined();
  });
});
