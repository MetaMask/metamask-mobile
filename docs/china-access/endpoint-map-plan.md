---
name: 'Auto endpoint map switching'
overview: 'Feasible in one build, but it needs a new native DNS-lookup module. Everything else reuses existing hooks: a host-rewrite layer in NitroFetchSetup, generic NetInfo and AppState triggers, and a small state machine. There is no VPN-specific detection: a VPN toggle is handled by the generic network-change trigger plus a request-failure fallback to the China map. Phase 1 covers global.fetch, Infura mainnet RPC, expo/fetch and the gateway WebSocket.'
todos:
  - id: 'dns-native'
    content: 'Native DNS resolveHost module for iOS (getaddrinfo AF_UNSPEC) and Android (InetAddress.getAllByName). No native path-change or VPN events'
    status: pending
  - id: 'endpoint-map'
    content: 'EndpointMap module: map types, host mapping config, pure rewriteUrl, default and China maps'
    status: pending
  - id: 'classifier'
    content: 'Forged-DNS classifier (2001::/32, non-Cloudflare, bogons) with unit tests'
    status: pending
  - id: 'service'
    content: 'EndpointMapService state machine: triggers (launch, generic NetInfo change, AppState active, default-map request failure), debounce, epoch, probe with 200 check, fallback to China map, persistence, kill switch'
    status: pending
  - id: 'fetch-gate'
    content: 'Integrate gate and rewrite in NitroFetchSetup global.fetch, including Infura mainnet host rewrite and map-aware STARTUP_PREFETCHES'
    status: pending
  - id: 'other-transports'
    content: 'Apply rewrite to expo/fetch wrapper in bridge-controller-init and NitroWebSocketSetup gateway URL'
    status: pending
  - id: 'switch-handling'
    content: 'Post-switch refresh of NetworkController and latency epoch reset; verify circuit breaker and banner behaviour'
    status: pending
  - id: 'tests'
    content: 'Unit tests for rewrite, classifier, state machine, fetch gate, WS wrapper; native module tests'
    status: pending
  - id: 'manual-matrix'
    content: 'Run four-way manual matrix against live EdgeOne names (incl. Unicom, VPN toggle with app open) on iOS and Android; confirm the failure-triggered fallback covers a VPN-off toggle'
    status: pending
isProject: false
---

# Auto-selecting endpoint map (default vs China/EdgeOne)

I pulled the latest `main` (HEAD `6696db893ec`, up to date with `origin/main`) and made no code changes.

## Verdict: feasible, with one new native piece and several external dependencies

| Requirement piece                                        | Verdict                         | Basis                                                                                                                                                                                                                           |
| -------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check DNS answers for a CX name (A/AAAA, `2001::`)       | Feasible, needs new native code | No DNS API from JS today. `react-native-nitro-fetch` 1.5.1 exposes no resolver or connect-override. No `react-native-dns` or UDP lib.                                                                                           |
| Re-check on network change                               | Feasible, generic only          | `@react-native-community/netinfo` 11.5.2 events plus AppState `active`. No VPN-specific detection (iOS NetInfo never reports `vpn` anyway). A VPN toggle that fires no event is caught by the request-failure trigger below.    |
| Switch hosts without a rebuild                           | Feasible                        | Almost all controller traffic goes through `global.fetch`, which `app/core/NitroFetchSetup.ts` already replaces. A hostname rewrite there also covers hosts hardcoded inside `@metamask/*` packages.                            |
| Infura mainnet to a new hostname                         | Feasible via rewrite            | The persisted URL is only a placeholder. `@metamask/network-controller` builds the real URL from `networkClientId` and `MM_INFURA_PROJECT_ID`, then calls `globalThis.fetch`. State and the `*.infura.io` regex stay untouched. |
| Confirm with a real 200, then fall back to the other map | Feasible                        | JS state machine plus a probe `fetch` with `AbortController`.                                                                                                                                                                   |
| Remember the choice                                      | Feasible                        | In-memory value plus a persisted value for fast cold start.                                                                                                                                                                     |

## Key findings that shape the design

- **Single choke point.** `NitroFetchSetup.installProductionNitroFetch()` sets `global.fetch`. Sentry wraps it from outside (`app/util/sentry/outgoingRequestContext.ts`), so spans keep the original URL. The rewrite belongs inside the nitro wrapper.
- **Not covered by a `global.fetch` rewrite:**
  - `expo/fetch` in `bridge-controller-init.ts` (quote streams)
  - axios in the Card and Perps outreach services
  - `static.cx.metamask.io` images loaded natively
  - the chart WebView bundle (`chartLogicString.ts`)
  - WebSockets, including `wss://gateway.api.cx.metamask.io` (see `NitroWebSocketSetup.ts`)
  - native cold-start prefetches in `ios/MetaMask/AppDelegate.swift` and `android/.../MainApplication.kt`
- **Pre-JS native prefetches.** On cold start they hit the default hosts before any decision exists. Under forged DNS they just fail. They should be made map-aware or dropped for the China map.
- **Stale analytics identity.** Because state keeps `*.infura.io`, `rpc_domain` analytics, `isPublicEndpointUrl` and the `infura.io` entry in the basic-functionality blocklist (`AppConstants.ts`) behave as before. This is a benefit of rewriting at request time rather than mutating state.
- **Existing hooks to reuse.** `app/util/deviceCapability/latencyStore.ts` already does the same NetInfo plus AppState re-probe pattern. Copy its structure.

## Design

```mermaid
flowchart TD
  trigger["Trigger: launch, NetInfo change, AppState active, or default-map request failure"] --> debounce["Debounce 300-500ms, bump epoch"]
  debounce --> dns["Native DNS lookup of 1-2 CX names, A and AAAA"]
  dns --> classify{"Forged?"}
  classify -->|"clean"| pickDefault["Candidate = default map"]
  classify -->|"forged"| pickCN["Candidate = China map, never connect to forged IPs"]
  pickDefault --> confirm["Probe: 200 from health or digest path, ~2-3s timeout"]
  pickCN --> confirm
  confirm -->|"200"| commit["Commit map, persist, open gate"]
  confirm -->|"fail"| other["Probe the other map"]
  other -->|"200"| commit
  other -->|"fail"| bothFail["Both failed: normal network error, retry on next trigger"]
```

1. **`EndpointMap` module** (new, e.g. `app/core/EndpointMap/`):
   - Types: `EndpointMapId = 'default' | 'china'`, a `HostMapping` table (`default` is identity), and `rewriteUrl(url, mapId)`.
   - The China map is a config object. The EdgeOne hostnames are not defined yet (see Open items).
   - Update: the China map is now loaded from the mm-config-registry `endpoint-map` type through client-config or bundled bootstrap names, with a persisted last good copy and a bundled snapshot. See "Where the China map comes from" in [`README.md`](./README.md).
   - `rewriteUrl` is a pure function: exact-host table, then optional path prefix, and unknown hosts pass through unchanged.
2. **Native DNS module** (new, small):
   - iOS: `getaddrinfo` with `AF_UNSPEC` and no `AI_ADDRCONFIG`, so AAAA answers are not filtered.
   - Android: `InetAddress.getAllByName`.
   - API: `resolveHost(hostname): { a: string[], aaaa: string[] }`, with a short timeout.
   - Follow the pattern of `ios/MetaMask/NativeModules/*` and `android/.../nativeModules/*`, or a Nitro hybrid, since `react-native-nitro-modules` is already a dependency.
   - No native path-change or VPN events (dropped to reduce complexity).
3. **Classifier** (pure TS, heavily unit tested):
   - Forged = any AAAA in `2001::/32`, or any answer outside the Cloudflare CIDR list, or any bogon, loopback or unspecified address.
   - The Cloudflare ranges are bundled with a documented update procedure.
   - The classifier only picks the first candidate. The confirmation probe is the safety net, so a stale list degrades speed, not correctness.
4. **Controller/state machine** (`EndpointMapService`):
   - States: `unknown`, `probing`, `decided`, `failed`.
   - Epoch counter to drop stale results.
   - Coalesced concurrent triggers.
   - **Request-failure trigger (replaces VPN detection):** while on the default map, a network-level failure on a CX or Infura host (connect error, timeout, reset; not an HTTP 4xx/5xx) reports to the service. The service runs one coalesced probe of the China map and switches if it returns 200. Rate-limit this (for example once per 30 s, and only after 2 failures in a short window) so a plain offline state does not flip the map. When the device is offline per NetInfo, do nothing.
   - Switching China to default is handled only by the DNS re-check on a network change or app foreground, not by failures.
   - Persisted `{ mapId, decidedAt }`.
   - On cold start, optimistically use the persisted map and re-verify via DNS in the background. DNS is cheap, so the HTTP probe can be skipped when the DNS classification is unchanged and recent.
   - Reset the latency sample epoch when the map changes.
5. **Gate in `NitroFetchSetup`:**
   - Wrap `global.fetch` so requests await a `mapReady` promise, capped at roughly 300-1000 ms, then apply `rewriteUrl`.
   - Never send a request to a default CX host while DNS is classified as forged.
   - Apply the same hook to the `expo/fetch` wrapper in `bridge-controller-init.ts` and to `NitroWebSocketSetup.ts` for `gateway.api.cx.metamask.io`.
6. **Map-aware startup prefetch:**
   - `STARTUP_PREFETCHES` URLs in `NitroFetchSetup.ts` are derived from the persisted map.
   - Native cold-start prefetches in `AppDelegate.swift` and `MainApplication.kt` stay default-only. Verify that a failed prefetch has no side effects.
7. **Switch handling.** After a map change, refresh `NetworkController` (for example `lookupNetwork`) so RPC circuit breakers and the network-connection banner do not stay degraded from requests that failed mid-switch.
8. **Kill switch.** A bundled constant plus an optional remote flag (via `validatedVersionGatedFeatureFlag`) disables the feature and forces the default map. The remote flag cannot gate the very first fetch, because flags are fetched from a CX host.

## Phasing (agreed scope)

- **Phase 1:** map module, native DNS module, state machine, `global.fetch` rewrite, Infura mainnet rewrite, `expo/fetch`, gateway WebSocket, map-aware prefetch, tests and manual matrix.
- **Phase 2 (explicitly out of scope now):**
  - `static.cx.metamask.io` image URLs
  - chart WebView base URL
  - axios clients (Card, Perps outreach)
  - native prefetch parity
  - passkey associated-domain alignment (`MetaMask.entitlements` lists `authentication.*.cx`)

## Open items (blocking or risky, owners outside the app)

- **EdgeOne host layout is undefined.** Infra must provide the per-service hostname or path mapping, its TLS certificates, and the new mainnet hostname.
- **Mainnet RPC mirror.** It must accept the same `/v3/{projectId}` path and the `Infura-Source` header. Confirm the project key policy, and whether other Infura chains (`linea-mainnet`, `polygon-mainnet`, and so on) are also blocked and need mirrors. The requirement names only mainnet.
- **Health or digest endpoint.** Pick one path that returns 200 on both maps, for example under `digest.api` or `client-config.api`. It must be cheap and anonymous.
- **Cloudflare range ownership.** If CX ever moves off Cloudflare, every user falls to the China map first. They then rely on the probe to go back. Define who updates the list and where it lives.
- **Android Private DNS and iOS DNS-over-HTTPS profiles.** These return clean answers in China, so those users take the default path. The confirmation probe covers them, but include them in the test matrix.
- **VPN toggle (simplified).** No VPN detection. VPN off in China: default requests start failing, and the failure trigger probes the China map and switches. VPN on in China: the app stays on the China map, which still works. Residual gap: with a VPN on and forged DNS, default hosts may answer without reaching the real Cloudflare origin, but the app is already on the China map from the earlier DNS check, so this only matters if the app first launches with the VPN already on and the DNS check is clean. Accepted.
- **Failure-trigger false positives.** Request failures from a flaky or offline network must not flip the map. The probe-before-switch rule limits this, since a switch only happens if the China map answers 200.
- **Connection reuse.** Check that Cronet or URLSession keep-alive and QUIC sessions do not outlive a map switch in a way that sends traffic to forged addresses. Switching hostnames should avoid it, but verify on device.
- **Telemetry and consent.** If the chosen map is reported in analytics, route it through the existing analytics rules.

## Testing (per `mms-mobile-testing`)

- **Unit tests:**
  - classifier table tests (clean Cloudflare, `2001::`, mixed, empty, bogon)
  - `rewriteUrl` (every mapped host, passthrough, path handling)
  - state machine with fake timers: debounce, stale epoch, probe fallback, both-fail, cached cold start
  - `NitroFetchSetup` gate and rewrite
  - the WebSocket and `expo/fetch` wrappers
- **Native module:** XCTest and JUnit for `resolveHost` parsing and timeout. Manual verification with a hosts or DNS spoof.
- **No Appium test.** Appium cannot simulate the GFW, so it is not a useful layer here.
- **Manual pre-ship matrix** (as the requirement states), against live EdgeOne names:
  1. Outside China, no VPN.
  2. Outside China, VPN on.
  3. Inside China, no VPN, including Unicom, Mobile and Telecom.
  4. Inside China, VPN toggled on and off while the app is open, on both iOS and Android.
  5. Both maps unreachable.
  6. A cold start with a persisted China choice, moving to a clean network.

## Risk summary

- **High:** undefined EdgeOne layout and mainnet mirror. These block integration but not the framework work.
- **Medium:** failure-trigger tuning (avoid map flapping) and in-flight request handling during a switch.
- **Medium:** package or app code that bypasses `global.fetch` stays on default hosts until phase 2.
- **Low:** the classifier and rewrite are plain TS with good testability.
