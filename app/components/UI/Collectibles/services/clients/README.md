# Collectibles API client

`CollectiblesApi.types.ts` owns the wire contracts. `createCollectiblesApiClient`
selects authenticated HTTP when `MM_COLLECTIBLES_API_URL` is configured, or the
static mock when it is absent. A configured server failure never falls back to
fixtures. The transport obtains the current MetaMask bearer token for each request.
The API uses it for admission and caller quotas. Receipt reads always specify the
wallet. An operation ID fetches one receipt, while a cursor pages through pending
receipts. Recovery can look up the same receipt after the token changes without
signing or submitting again.

Reads and commands return API responses unchanged, with base-unit money and
opaque identifiers. Commands do not pass through read cache or retry policies.
The Snap remains responsible for transaction signing guards.

`CollectiblesApiCard.schema.ts` validates persisted offline snapshots only, not
HTTP responses. Mock responses are static, with signing disabled. Social remains
a separate client and is implemented in the remainder branch.

## Temporary mock artwork

The three pack images in `fixtures/devnet.json` use public raw GitHub URLs pinned
to Mobile commit `d07880b76c3d3c36f4f1950068c236656db409a3` on
`0xEdouardEth/collectibles-assets-preview`. That branch copies the assets from
[collectibles-assets PR #1](https://github.com/MetaMask/collectibles-assets/pull/1)
and must remain unmerged; the assets are not included in the Mobile build.
Keep the preview branch while fixtures reference it. Once CDN publication is
ready, restore `https://static.cx.metamask.io/collectibles/packs/pack_partner/`
in those fixture URLs. Production API responses retain their CDN `imageUrl`;
Mobile displays the URL it receives without deriving a path.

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
