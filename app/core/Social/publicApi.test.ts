describe('Social public API', () => {
  it('requires explicit exports, including type-only exports', () => {
    const { readFileSync } =
      jest.requireActual<typeof import('node:fs')>('node:fs');

    const source = readFileSync(`${__dirname}/index.ts`, 'utf8');

    expect(source).not.toMatch(/\bexport\s+(?:type\s+)?\*/u);
    expect(source).not.toMatch(/from\s+['"]\.\/testUtils\b/u);
  });
});
