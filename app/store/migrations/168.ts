/**
 * Migration 168: TEST ONLY, do not merge to a release.
 *
 * A no-op migration used to test the OTA rollback safety check. It bumps the
 * persisted state version and returns the state unchanged. Because it adds a
 * file under `app/store/migrations/`, an OTA that includes it is flagged as
 * unsafe to roll back.
 */
export const migrationVersion = 168;

const migration = (state: unknown): unknown => state;

export default migration;
