# Collectibles API client

`CollectiblesApi.types.ts` owns the wire contracts. `createCollectiblesApiClient`
selects authenticated HTTP when `MM_COLLECTIBLES_API_URL` is configured, or the
static mock when it is absent. A configured server failure never falls back to
fixtures. The authentication callback obtains the existing MetaMask bearer token.

Reads and commands return API responses unchanged, with base-unit money and
opaque identifiers. Commands do not pass through read cache or retry policies.
The Snap remains responsible for transaction signing guards.

`CollectiblesApiCard.schema.ts` validates persisted offline snapshots only, not
HTTP responses. Mock responses are static, with signing disabled. Social remains
a separate client and is implemented in the remainder branch.

## Validation

Run `yarn jest -c jest.config.integration.js --runInBand --watchman=false
CollectiblesCommands.integration.test.ts` for authenticated command transport.
The service layer adds read, query cache and offline snapshot coverage.
