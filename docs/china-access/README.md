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
| Security guard  | Every remote target host is validated against `MM_ENDPOINT_MAP_ALLOWED_DOMAINS` (default `cirrusway.com`). Remote `enabled: false` acts as a remote kill switch.                                                                                  |
| Remember        | Persisted as `MM_ENDPOINT_MAP_CHOICE`. A cold start uses it at once and re-checks DNS in the background. The probe is skipped when the DNS class is unchanged and the choice is younger than 10 minutes.                                          |
| Failure trigger | While on the default map, 2 network-level failures on a mapped host within 10 s probe the default health URL, and only if that also fails, the China map. 30 s cooldown. Skipped when offline. There is no VPN-specific detection.                |
| Both fail       | The map stays as is and requests fail with the normal network error.                                                                                                                                                                              |

Requests to mapped hosts (all CX hosts, `mainnet.infura.io`, and MetaMask
infrastructure hosts configured in `endpoint-map/china.json`) wait up to 1.5 s
for an in-flight decision, then use the active map. All other hosts take the
unchanged `global.fetch` path.

## China edge hosts (cirrusway.com)

The China map targets the `cirrusway.com` edge
([cn-edge-infra#4](https://github.com/consensys/cn-edge-infra/pull/4)). Only
the hostname changes; paths and query strings stay the same.

| Default host                 | China host                                                 |
| ---------------------------- | ---------------------------------------------------------- |
| `<label>.api.cx.metamask.io` | `<label>-cx.cirrusway.com` (e.g. `token-cx.cirrusway.com`) |
| `static.cx.metamask.io`      | `static-cx.cirrusway.com`                                  |
| Other `<name>.metamask.io`   | `<name with dots as dashes>-mm.cirrusway.com`              |
| `mainnet.infura.io/v3/<id>`  | `mainnet-rpc.cirrusway.com/v3/<id>`                        |

The map lists each host explicitly, so only hosts the edge serves are
rewritten. These hosts are in the map with `enabled: false` until the edge
serves them:

- `developer.metamask.io`: its login cookies are scoped to `.metamask.io`.
- `geolocation.api.cx.metamask.io` and `compliance.api.cx.metamask.io`: the
  edge would see Cloudflare's location instead of China, pending sign-off.
- `api.metaswap.codefi.network`: not on the edge yet.
- Infura chains other than Ethereum mainnet.

Only `tx-sentinel-ethereum-mainnet` is set up on the edge; other tx-sentinel
networks keep their default host.

The edge does not rewrite response bodies, so absolute URLs inside responses
(for example icons on `static.cx.metamask.io`) still depend on the client-side
map. Images loaded outside `fetch` are phase 2 (see below).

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

See `.js.env.example`. The feature is OFF unless `MM_ENDPOINT_MAP_BOOTSTRAP_URL`
or `MM_ENDPOINT_MAP_FORCE=china` is set.

| Variable                          | Purpose                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MM_ENDPOINT_MAP_BOOTSTRAP_URL`   | China-reachable Client Config API URL serving `/v1/config/endpoint-map/china` (`https://client-config-cx.cirrusway.com/v1/config/endpoint-map/china`). |
| `MM_ENDPOINT_MAP_STUB_REMOTE`     | `true` serves `bundledChinaMap.json` for `/v1/config/endpoint-map/*` refreshes (QA only; use while the Client Config API route is not live).           |
| `MM_ENDPOINT_MAP_ALLOWED_DOMAINS` | Comma-separated allowlist of MetaMask-owned target domains (default: `cirrusway.com`). Remote targets outside this list are rejected.                  |
| `MM_ENDPOINT_MAP_PROBE_URL`       | Known-good anonymous URL on the default map that returns 200 on both maps. Default: the client-config flags URL.                                       |
| `MM_ENDPOINT_MAP_DISABLED`        | `true` forces the default map (build-time kill switch).                                                                                                |
| `MM_ENDPOINT_MAP_FORCE`           | `china` or `default` skips detection (QA aid only). `china` uses the cached remote or bundled China map.                                               |
| `MM_ENDPOINT_MAP_REQUEST_LOG`     | `true` logs each mapped request: timestamp, DNS classification, active map, original vs rewritten URL, and HTTP status.                                |

Babel inlines `process.env` at build time, so these are build constants.
`MM_ENDPOINT_MAP_BOOTSTRAP_URL` is not wired into `builds.yml` yet, because the
Client Config API `/v1/config/endpoint-map/china` route is pending rollout.

### Local testing without the Client Config API

Until `client-config-cx.cirrusway.com` serves `/v1/config/endpoint-map/china`,
enable the bundled stub so remote refresh does not wait on a failing HTTP call:

```bash
export MM_ENDPOINT_MAP_BOOTSTRAP_URL="https://client-config-cx.cirrusway.com/v1/config/endpoint-map/china"
export MM_ENDPOINT_MAP_STUB_REMOTE="true"
export MM_ENDPOINT_MAP_FORCE="china"          # optional: skip DNS detection
export MM_ENDPOINT_MAP_REQUEST_LOG="true"     # optional: log rewrites
```

Cold start still loads `bundledChinaMap.json` (or a prior remote cache). With
`MM_ENDPOINT_MAP_STUB_REMOTE=true`, background refresh applies that same
bundled payload as if the API returned 200.

## Open items

- Wire `MM_ENDPOINT_MAP_BOOTSTRAP_URL` in `builds.yml` once the Client Config
  API route is live behind `client-config-cx.cirrusway.com`.
- Enable `developer`, `geolocation`, `compliance`, more tx-sentinel networks,
  and other Infura chains in `mm-config-registry/endpoint-map/china.json` and
  `bundledChinaMap.json` as the edge adds them.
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

Run against the live `cirrusway.com` names before shipping, on iOS and Android.

1. Outside China, no VPN: DNS clean, default map; background Client Config API refresh updates ETag cache.
2. Outside China, VPN on: DNS clean, default map.
3. Inside China, no VPN (China Unicom, China Mobile, China Telecom): DNS forged, China map via bundled fallback or cached remote map, bootstrap refresh updates cache without waiting on a long timeout.
4. Inside China, VPN toggled on and off while the app is open: confirm the failure trigger moves a VPN-off session to the China map.
5. Remote kill switch (`enabled: false` in `endpoint-map/china.json`): confirm app reverts to default map on refresh.
6. Both maps unreachable: the normal network error appears.
7. Cold start with a persisted China choice, then move to a clean network.
8. Android Private DNS and an iOS DNS-over-HTTPS profile inside China.
