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

Requests to mapped hosts (hosts matched by a China map rule) wait up to 1.5 s
for an in-flight decision, then use the active map. All other hosts take the
unchanged `global.fetch` path.

## Where the China map comes from

The China hostnames are not built into the app. They come from the
`endpoint-map` config type in mm-config-registry, which the client-config
Worker serves at `GET /v1/config/endpoint-map` (`{ "data": <map> }`, ETag,
5 minute cache). Tencent forwards the China names at layer 4, so TLS stays end
to end.

| Step       | Behavior                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cold start | The newer (by `timestamp`) of the persisted last good map (`MM_ENDPOINT_MAP_REMOTE`, re-validated) and the bundled snapshot (`endpointMapSnapshot.json`). No network wait.                                                                                                                                                                                        |
| Fetch      | `startEndpointMap()` (from `NitroFetchSetup`) loads the map once, then on foreground every 6 h (5 min after a failure). It does not go through ConfigRegistryController, which only polls after unlock. It uses the raw transport, so the map gate and rewrite never apply to it.                                                                                 |
| Hosts      | Clean DNS: `client-config.api.cx.metamask.io`, then the bootstrap names. Inconclusive: bootstrap names first. Forged: bootstrap names only. 5 s timeout per host. `If-None-Match` is sent, and a 304 keeps the current map.                                                                                                                                       |
| Validate   | Schema major `1`, known rule fields, at most one rule per match, targets under `.metamask.io` but not `.cx.metamask.io` or `mainnet.infura.io`, `probeUrl` on a `*.cx.metamask.io` host. Once public keys are bundled, an Ed25519 signature is required. A document older than the current one is rejected (replay). A rejected document keeps the last good map. |
| Apply      | `EndpointMapService.updateConfig()` swaps the map at runtime. Turning the map off returns to the default map. A changed China map re-announces the switch to listeners while it is active.                                                                                                                                                                        |

The China map always starts with a pinned rule that sends
`client-config.api.cx.metamask.io` to the bootstrap name that last served the
map, so flags and the probe keep working there. The registry cannot override
it. `enabled: false` in the registry is the remote kill switch, and the app
keeps fetching while it is off so it can be turned back on.

### Signing

The registry pipeline signs the map with Ed25519 over canonical JSON (keys
sorted at every level, no whitespace) of the document without `keyId` and
`signature`. Mobile verifies it with `@noble/curves` against
`ENDPOINT_MAP_PUBLIC_KEYS` in `config.ts`, keyed by `keyId`. The list is empty
until security issues a key, so signatures are not enforced yet. To enable:

1. Generate a key pair and store the private PEM as the registry secret
   `ENDPOINT_MAP_SIGNING_PRIVATE_KEY`, and the key id as the variable
   `ENDPOINT_MAP_SIGNING_KEY_ID`.
2. Add the raw public key (`node scripts/endpoint-map-utils.js public-key <pem>`
   in the registry) to `ENDPOINT_MAP_PUBLIC_KEYS` and ship the app.
3. Set `ENDPOINT_MAP_REQUIRE_SIGNATURE=true` in the registry, so an unsigned
   deploy fails.

Both sides test the same vector (`endpointMapSignature.test.ts` here,
`endpoint-map-pipeline.test.js` in the registry), so the canonical form
cannot drift silently. Rotate keys by adding the new key before removing the
old one.

### Bundled snapshot

`yarn endpoint-map:snapshot` refreshes `endpointMapSnapshot.json` from the
Worker. `yarn endpoint-map:snapshot --check` exits 1 when it is stale. Run it
before a release branch is cut.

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

See `.js.env.example`. The feature is OFF until the registry map is enabled
(or an `MM_EDGEONE_*` override is set).

| Variable                          | Purpose                                                                                                                                                   |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MM_ENDPOINT_MAP_BOOTSTRAP_HOSTS` | Comma-separated China names serving the client-config Worker (two are bundled). Used to load the map when client-config is blocked. `*.metamask.io` only. |
| `MM_EDGEONE_CX_SUFFIX`            | Dev/QA override. Replaces `.cx.metamask.io`, and the registry map is ignored. CX subdomains keep their leading labels.                                    |
| `MM_EDGEONE_MAINNET_HOST`         | Dev/QA override. Replaces `mainnet.infura.io`, and the registry map is ignored. The `/v3/<project id>` path is kept.                                      |
| `MM_ENDPOINT_MAP_PROBE_URL`       | Known-good anonymous URL on the default map that returns 200 on both maps. Default: the registry `probeUrl`, else the client-config flags URL.            |
| `MM_ENDPOINT_MAP_DISABLED`        | `true` forces the default map (build-time kill switch).                                                                                                   |
| `MM_ENDPOINT_MAP_FORCE`           | `china` or `default` skips detection (QA aid only).                                                                                                       |

Babel inlines `process.env` at build time, so these are build constants. The
bootstrap names are not wired into `builds.yml` yet, because they are not
defined.

## Open items

- Bootstrap names and China hostnames: Tencent L4 forwarding, certificates,
  Worker routes for the bootstrap names, and the new mainnet hostname (infra).
- An Ed25519 signing key from security (see Signing).
- Deploy the registry `endpoint-map` type and the Worker route before enabling
  the map.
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
