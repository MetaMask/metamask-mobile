import migrate, { migrationVersion } from './168';

describe(`Migration ${migrationVersion}: no-op test migration`, () => {
  it('reports migration version 168', () => {
    expect(migrationVersion).toBe(168);
  });

  it('returns the state unchanged', () => {
    const state = { user: { seedphraseBackedUp: true } };

    expect(migrate(state)).toBe(state);
  });
});
