# China access: automatic endpoint map

One build, two endpoint maps. The app picks a map on its own and uses it for
every user. There is no locale split and no settings switch.

- Plan and investigation record: [`endpoint-map-plan.md`](./endpoint-map-plan.md)
- Code: `app/core/EndpointMap/`
- Native DNS module: `ios/MetaMask/NativeModules/DnsResolver/DnsResolverModule.m`,
  `android/app/src/main/java/io/metamask/nativeModules/DnsResolver*.kt`

## How it works

| Step            | Behavior                                                                                                                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger         | Launch, NetInfo transport change or reconnect, return to foreground, repeated network failures on a default-map host.                                                                                                              |
| DNS             | The native module resolves `client-config.api.cx.metamask.io` and `accounts.api.cx.metamask.io` (A and AAAA, no `AI_ADDRCONFIG`).                                                                                                  |
| Classify        | Forged = any AAAA in `2001::/32`, or any answer outside Cloudflare's published ranges (`ipClassifier.ts`). One clean name is enough for clean.                                                                                     |
| Choose          | Clean: default map first, China map as fallback. Forged: China map only (the default map is never probed, so no connection to forged IPs). Inconclusive: default first, then China.                                                |
| Confirm         | A real `200` with a JSON body from the probe URL, 2.5 s timeout. A failed probe moves to the other map.                                                                                                                            |
| Remember        | Persisted as `MM_ENDPOINT_MAP_CHOICE`. A cold start uses it at once and re-checks DNS in the background. The probe is skipped when the DNS class is unchanged and the choice is younger than 10 minutes.                           |
| Failure trigger | While on the default map, 2 network-level failures on a mapped host within 10 s probe the default health URL, and only if that also fails, the China map. 30 s cooldown. Skipped when offline. There is no VPN-specific detection. |
| Both fail       | The map stays as is and requests fail with the normal network error.                                                                                                                                                               |

Requests to mapped hosts (CX hosts, and `mainnet.infura.io` when its China
host is configured) wait up to 1.5 s for an in-flight decision, then use the
active map. All other hosts take the unchanged `global.fetch` path.

## Covered transports (phase 1)

- `global.fetch` (nitro-fetch), including controller traffic and the Infura
  mainnet RPC (persisted network state keeps the `*.infura.io` URL).
- `expo/fetch` streams in `bridge-controller-init.ts`.
- WebSocket gateway (`NitroWebSocketSetup.ts`). The constructor is synchronous,
  so it uses the map active at that moment. Reconnects pick up a later switch.
- Startup prefetch registration uses the persisted map.

Not covered (phase 2): `static.cx.metamask.io` images, the chart WebView,
axios clients (Card, Perps outreach), native cold-start prefetch in
`AppDelegate.swift` and `MainApplication.kt`, passkey associated domains.

## Configuration (build time)

See `.js.env.example`. The feature is OFF unless a China host is set.

| Variable                    | Purpose                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `MM_EDGEONE_CX_SUFFIX`      | Replaces `.cx.metamask.io`. CX subdomains keep their leading labels.                                             |
| `MM_EDGEONE_MAINNET_HOST`   | Replaces `mainnet.infura.io`. The `/v3/<project id>` path is kept.                                               |
| `MM_ENDPOINT_MAP_PROBE_URL` | Known-good anonymous URL on the default map that returns 200 on both maps. Default: the client-config flags URL. |
| `MM_ENDPOINT_MAP_DISABLED`  | `true` forces the default map (kill switch).                                                                     |
| `MM_ENDPOINT_MAP_FORCE`     | `china` or `default` skips detection (QA aid only).                                                              |

Babel inlines `process.env` at build time, so these are build constants. The
EdgeOne values are not wired into `builds.yml` yet, because the hostnames are
not defined.

## Open items

- EdgeOne hostnames, certificates and the new mainnet hostname (infra).
- A health or digest path that returns 200 on both maps (set
  `MM_ENDPOINT_MAP_PROBE_URL` if the default is not right).
- The mainnet mirror must accept the same `/v3/{projectId}` path and the
  `Infura-Source` header. Other Infura chains are not mapped.
- Cloudflare range ownership: update `CLOUDFLARE_RANGES` if CX leaves Cloudflare.
  A stale list costs speed only, because the probe confirms the choice.
- After a map switch, `NetworkController.lookupNetwork()` re-checks the selected
  network. The RPC circuit breaker keeps its cooldown, so mainnet can stay
  degraded for up to that cooldown after a failure-triggered switch.
- Native module tests (XCTest, JUnit) are not written. The JS side mocks the
  bridge.

## Manual verification matrix

Run against the live EdgeOne names before shipping, on iOS and Android.

1. Outside China, no VPN: DNS clean, default map.
2. Outside China, VPN on: DNS clean, default map.
3. Inside China, no VPN (China Unicom, China Mobile, China Telecom): DNS forged, China map, no wait on a long timeout.
4. Inside China, VPN toggled on and off while the app is open: confirm the failure trigger moves a VPN-off session to the China map.
5. Both maps unreachable: the normal network error appears.
6. Cold start with a persisted China choice, then move to a clean network.
7. Android Private DNS and an iOS DNS-over-HTTPS profile inside China.
