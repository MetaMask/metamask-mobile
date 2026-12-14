# China access: automatic endpoint map

One build, two endpoint maps. The app picks a map on its own and uses it for
every user. There is no locale split and no settings switch.

- Plan and investigation record: [`endpoint-map-plan.md`](./endpoint-map-plan.md)
- Platform-agnostic core module: `@metamask/config-registry-controller/endpoint-map`
  (`EndpointMapService`, `ipClassifier`, `rewriteUrl`, `parseRemoteEndpointMap`,
  `fetchRemoteEndpointMap`, `endpointMapFetch`)
- Remote configuration source: `mm-config-registry` (`endpoint-map/china.json`),
  served via the Client Config API at `/v1/config/endpoint-map/china`
- Mobile wiring & bundled fallback: `app/core/EndpointMap/`
  (`bundledChinaMap.json`, `config.ts`, `endpointMapInstance.ts`,
  `dnsResolver.ts`, `triggers.ts`)
- Native DNS module: `ios/MetaMask/NativeModules/DnsResolver/DnsResolverModule.m`,
  `android/app/src/main/java/io/metamask/nativeModules/DnsResolver*.kt`

## How it works

| Step            | Behavior                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cold-start map  | Synchronously loads the China map in priority order: (1) last validated remote map cached in `StorageWrapper` (`MM_ENDPOINT_MAP_REMOTE_CACHE`), (2) bundled snapshot (`bundledChinaMap.json`), (3) optional local env overrides.                  |
| Trigger         | Launch, NetInfo transport change or reconnect, return to foreground, repeated network failures on a default-map host.                                                                                                                             |
| DNS             | The native module resolves `client-config.api.cx.metamask.io` and `accounts.api.cx.metamask.io` (A and AAAA, no `AI_ADDRCONFIG`).                                                                                                                 |
| Classify        | Forged = any AAAA in `2001::/32`, or any answer outside Cloudflare's published ranges (`ipClassifier.ts`). One clean name is enough for clean.                                                                                                    |
| Choose          | Clean: default map first, China map as fallback. Forged: China map only (the default map is never probed, so no connection to forged IPs). Inconclusive: default first, then China.                                                               |
| Confirm         | A real `200` with a JSON body from the probe URL, 2.5 s timeout. A failed probe moves to the other map.                                                                                                                                           |
| Remote refresh  | After confirmation, fetches `/v1/config/endpoint-map/china` with `If-None-Match` (ETag) via the canonical Client Config API (clean DNS) or `MM_ENDPOINT_MAP_BOOTSTRAP_URL` (forged DNS). Also synced from `ConfigRegistryController` post-unlock. |
| Security guard  | Every remote target host is validated against `MM_ENDPOINT_MAP_ALLOWED_DOMAINS` (default `din.dev`). Remote `enabled: false` acts as a remote kill switch.                                                                                        |
| Remember        | Persisted as `MM_ENDPOINT_MAP_CHOICE`. A cold start uses it at once and re-checks DNS in the background. The probe is skipped when the DNS class is unchanged and the choice is younger than 10 minutes.                                          |
| Failure trigger | While on the default map, 2 network-level failures on a mapped host within 10 s probe the default health URL, and only if that also fails, the China map. 30 s cooldown. Skipped when offline. There is no VPN-specific detection.                |
| Both fail       | The map stays as is and requests fail with the normal network error.                                                                                                                                                                              |

Requests to mapped hosts (all CX hosts, `mainnet.infura.io`, and MetaMask
infrastructure hosts configured in `endpoint-map/china.json`) wait up to 1.5 s
for an in-flight decision, then use the active map. All other hosts take the
unchanged `global.fetch` path.

## Covered transports (phase 1)

- `global.fetch` (nitro-fetch), including controller traffic and the Infura
  mainnet RPC (persisted network state keeps the `*.infura.io` URL).
- `expo/fetch` streams in `bridge-controller-init.ts`.
- WebSocket gateway and SDK relay (`NitroWebSocketSetup.ts`). The constructor
  is synchronous, so it uses the map active at that moment. Reconnects pick up
  a later switch.
- Startup prefetch registration uses the persisted map.

Not covered (phase 2): `static.cx.metamask.io` images loaded outside `fetch`,
the chart WebView, axios clients (Card, Perps outreach), native cold-start
prefetch in `AppDelegate.swift` and `MainApplication.kt`, passkey associated
domains.

## Configuration (build time)

See `.js.env.example`. The feature is OFF unless `MM_ENDPOINT_MAP_BOOTSTRAP_URL`,
a local override, or `MM_ENDPOINT_MAP_FORCE=china` is set.

| Variable                          | Purpose                                                                                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `MM_ENDPOINT_MAP_BOOTSTRAP_URL`   | China-reachable Client Config API URL serving `/v1/config/endpoint-map/china` (e.g. `https://bootstrap.din.dev/v1/config/endpoint-map/china`). |
| `MM_ENDPOINT_MAP_ALLOWED_DOMAINS` | Comma-separated allowlist of MetaMask-owned target domains (default: `din.dev`). Remote targets outside this list are rejected.                |
| `MM_EDGEONE_CX_SUFFIX`            | Optional local QA override replacing `.cx.metamask.io` ahead of remote/bundled rules.                                                          |
| `MM_EDGEONE_MAINNET_HOST`         | Optional local QA override replacing `mainnet.infura.io` ahead of remote/bundled rules.                                                        |
| `MM_ENDPOINT_MAP_PROBE_URL`       | Known-good anonymous URL on the default map that returns 200 on both maps. Default: the client-config flags URL.                               |
| `MM_ENDPOINT_MAP_DISABLED`        | `true` forces the default map (build-time kill switch).                                                                                        |
| `MM_ENDPOINT_MAP_FORCE`           | `china` or `default` skips detection (QA aid only).                                                                                            |

Babel inlines `process.env` at build time, so these are build constants.
`MM_ENDPOINT_MAP_BOOTSTRAP_URL` is not wired into `builds.yml` yet, because the
production EdgeOne zone and Client Config API route are pending rollout.

## Open items

- Finalize the production EdgeOne zone (`din.dev` or spare), update
  `mm-config-registry/endpoint-map/china.json` and `bundledChinaMap.json`, and
  wire `MM_ENDPOINT_MAP_BOOTSTRAP_URL` in `builds.yml`.
- Deploy the `/v1/config/endpoint-map/:region` route on the Client Config API
  Worker reading `endpoint-map/<region>.json` from the `mm-config-registry` R2
  bucket with `ETag` / `304` support.
- The mainnet mirror must accept the same `/v3/{projectId}` path and the
  `Infura-Source` header. The remaining 20 Infura mainnet chains are present in
  `endpoint-map/china.json` with `enabled: false` for instant remote activation
  if blocked later.
- Cloudflare range ownership: update `CLOUDFLARE_RANGES` in
  `@metamask/config-registry-controller` if CX leaves Cloudflare. A stale list
  costs speed only, because the probe confirms the choice.
- After a map switch, `NetworkController.lookupNetwork()` re-checks the selected
  network. The RPC circuit breaker keeps its cooldown, so mainnet can stay
  degraded for up to that cooldown after a failure-triggered switch.
- Native module tests (XCTest, JUnit) are not written. The JS side mocks the
  bridge.

## Manual verification matrix

Run against the live EdgeOne names before shipping, on iOS and Android.

1. Outside China, no VPN: DNS clean, default map; background Client Config API refresh updates ETag cache.
2. Outside China, VPN on: DNS clean, default map.
3. Inside China, no VPN (China Unicom, China Mobile, China Telecom): DNS forged, China map via bundled fallback or cached remote map, bootstrap refresh updates cache without waiting on a long timeout.
4. Inside China, VPN toggled on and off while the app is open: confirm the failure trigger moves a VPN-off session to the China map.
5. Remote kill switch (`enabled: false` in `endpoint-map/china.json`): confirm app reverts to default map on refresh.
6. Both maps unreachable: the normal network error appears.
7. Cold start with a persisted China choice, then move to a clean network.
8. Android Private DNS and an iOS DNS-over-HTTPS profile inside China.
