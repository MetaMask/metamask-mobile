import migrate, { migrationVersion } from './169';

describe(`Migration ${migrationVersion}: no-op test migration`, () => {
  it('reports migration version 169', () => {
    expect(migrationVersion).toBe(169);
  });

  it('returns the state unchanged', () => {
    const state = { user: { seedphraseBackedUp: true } };

    expect(migrate(state)).toBe(state);
  });
});
