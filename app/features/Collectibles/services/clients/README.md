# Collectibles API client

`CollectiblesApi.types.ts` owns the wire contracts. `createCollectiblesApiClient`
selects authenticated HTTP when `MM_COLLECTIBLES_API_URL` is configured, or the
fixture client when it is absent. A configured server failure never falls back to
fixtures. The transport obtains the current MetaMask bearer token for each request.
The API uses it for admission and caller quotas. Receipt reads always specify the
wallet. An operation ID fetches one receipt, while a cursor pages through pending
receipts. Recovery can look up the same receipt after the token changes without
signing or submitting again.

Reads and commands return API responses unchanged, with base-unit money and
opaque identifiers. Commands do not pass through read cache or retry policies.
The Snap remains responsible for transaction signing guards.

`CollectiblesApiCard.schema.ts` validates persisted offline snapshots only, not
HTTP responses. Mock signing is disabled. Social remains
a separate client and is implemented in the remainder branch.

## Temporary mock artwork

The pack images and published category icons in `fixtures/devnet.json` and
`fixtures/walletCards.json` use public raw GitHub URLs pinned to commit
`db7a6e23f32d29a41063474fe3ddb79c6d4f44b0` on `0xEdouardEth/collectibles-assets-preview`.
Anime, Dragon Ball Z, Soccer and Others use
[Tabler Icons](https://github.com/tabler/tabler-icons/tree/v3.44.0) under the MIT license.
Keep the preview branch while the fixtures reference it. After
CDN publication, update the mock URLs to the corresponding paths under
`https://static.cx.metamask.io/collectibles/`. Mobile displays the asset URLs
provided in the API response.

The static catalogue contains 18 packs across Pokémon, One Piece, Dragon Ball Z,
Sports, Lorcana and Riftbound. The counts include 19,999, 20,000 and three higher values to exercise
the trending badge. These are illustrative UI data. Catalogue, detail, statistics and category reads share this fixture.
`usePackTypes` exposes the same catalogue through the data service; no mock data
is generated in hooks. The client filters and ranks local samples. Catalogue counters represent
one seven-day snapshot regardless of the requested window.

## Preview scenarios

- My Collection has nine cards. The first six have offers with 35 minutes to
  nearly 72 hours remaining at startup. Detail reads keep the same expiry.
- Just Opened shows 20 pulls on its first page, including older openings
  outside the wallet history. Polling reveals three more at five-second
  intervals. Restart the mock client to repeat the sequence. Greatest Hits
  ranks the same data by insured value.
- Wallet history includes a completed buyback. The leaderboard, Pokédex,
  Epic intervals and card stats have populated examples. A category without
  matching artwork has an empty pool.
- Commands never produce signable transactions or pending recovery records.
  Only known fixture packs resolve to an opened receipt.

## Validation

Run `yarn jest -c jest.config.integration.js --runInBand --watchman=false
CollectiblesCommands.integration.test.ts` for authenticated command transport.
The service layer adds read, query cache and offline snapshot coverage.

Unit tests in `collectiblesApiRequest.test.ts` cover URL policy, authentication,
query/body encoding, cancellation, timeout and cleanup. Tests in
`createCollectiblesApiClient.test.ts` cover HTTP/mock selection and ensure a
configured server failure never falls back to fixtures. These are narrow
transport contracts without a screen or native boundary; the command integration
suite above covers their use by the real client.

Run `yarn lint-staged` before the final test run: ESLint auto-fixes can change
async test ordering. Re-run affected tests on the exact staged code before pushing.

`CollectiblesApiClient.test.ts` checks each read endpoint's path, filters and
unchanged response. Snapshot-schema tests reject incompatible persisted cards;
scope tests verify API/fixture cache isolation. Mock tests cover disabled signing
and the different feed/ranking response shapes, without duplicating static data.
