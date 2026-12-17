# WalletConnect multichain adapter layer

This folder adapts WalletConnect (WC) non-EVM requests to the wallet's
multichain Snap stack. Each supported chain ships a `ChainAdapter` registered
in `registry.ts` behind a per-chain feature flag; the WC2 session classes only
talk to the registry barrel (`index.ts`), never to a chain directly.

## Request flow

```
WC dapp
  └─ WalletConnect2Session.handleRequest          (scope normalization, permission pre-check)
       └─ handleAdapterRequest
            └─ handleRequestByAdapter             (registry lookup by namespace)
                 └─ adapter.handleRequest         (maps WC format ⇄ Snap format)
                      └─ createSnapCaller         (multichain/router.ts)
                           └─ callMultichainEngine
                                └─ BackgroundBridge.handleMultichainRequest
                                     └─ multichain engine (per WC session)
                                          ├─ origin middleware      → origin = channel id
                                          ├─ multichainMethodCallValidatorMiddleware
                                          └─ createMultichainApiMethodMiddleware
                                               └─ wallet_invokeMethod
                                                    ├─ CAIP-25 scope/method check (channel id)
                                                    ├─ MultichainRoutingService:handleRequest → Snap
                                                    └─ Dapp Transaction Failed analytics on failure
```

Every WalletConnect bridge owns a `multichainEngine` (CAIP-25 JSON-RPC
pipeline, `BackgroundBridge.setupProviderEngineCaip`). Non-EVM requests do not
bypass it: the adapter maps the WalletConnect-shaped request to the Snap-spec
request, and the session sends it through the engine wrapped in
`wallet_invokeMethod`. The multichain API method middleware — the same code
path every other transport uses — then resolves the session's CAIP-25 scopes
against the channel id, routes to the `MultichainRoutingService`, and reports
`Dapp Transaction Failed` for failed transaction methods.

The EVM WalletConnect path is untouched: it keeps flowing through the session's
EIP-1193 provider engine (`eth_sendTransaction`, signatures, chain switching).

## Engine lifecycle

- The engine is built when the bridge is constructed (one per WC session).
  WalletConnect has no inpage provider stream for the CAIP-25 API, so the
  engine is driven programmatically via `BackgroundBridge.handleMultichainRequest`
  only. `wallet_notify` / `wallet_sessionChanged` over WalletConnect are not
  wired up yet, so no CAIP event subscriptions are installed for WC bridges.
- The engine is destroyed when the session tears down
  (`WalletConnect2Session.removeListeners` → `BackgroundBridge.onDisconnect`).
- MMSDK v1 keeps no multichain engine (unchanged); MMSDK v2 and browser
  bridges keep their streamed engine (unchanged).

## Origin resolution (`Dapp Transaction Failed`)

The WalletConnect CAIP-25 subject is the channel id — the pairing topic —
which must never enter analytics (`wc-analytics.ts`). Origins are therefore
resolved in two distinct roles:

1. **Request origin (Snap-visible).** Stamped inside the engine by its origin
   middleware: the unspoofable channel id, so every session remains a distinct
   principal. Never the dapp's self-reported URL.
2. **Metrics origin (analytics-visible).** The request also carries
   `originMetadata`, stamped right after the origin middleware by the WC
   bridge's origin-metadata middleware: `selfReportedOrigin` is
   `resolveSessionMetricsOrigin` (`multichain/router.ts`) applied to the
   dapp's self-reported URL (`scheme://host[:port]` only — path, query, and
   fragment are dropped), falling back to the session's hashed
   `remote_session_id` (`uuidv5(pairingTopic, WC_SESSION_ID_NAMESPACE)`), the
   same non-identifying stand-in every other WC analytics event uses. The
   `wallet_invokeMethod` handler reports `Dapp Transaction Failed` with
   `originMetadata?.selfReportedOrigin || request.origin`.

## Adapter contract

See `types.ts` (`ChainAdapter`, `MultichainEngineCaller`). Adapters receive
the request context (`scope`, `callMultichainEngine`) plus the WC-shaped
method/params, and are responsible for:

- mapping the request to the Snap spec and the response back (`tron/mapper.ts`),
- declaring the WC methods that redirect after handling (`redirectMethods`),
- enriching the CAIP-25 caveat at session approval (`enrichCaveatValue`),
- exposing the namespace slice for the WC session (`getScopedPermissions`).

## Temporary middleware patch

The `originMetadata` handling in `wallet_invokeMethod` comes from a
MetaMask/core change that is not published yet, so this repo carries a yarn
patch on `@metamask/multichain-api-middleware` (`.yarn/patches/`) mirroring
it. The patch is temporary: drop it once a core release (or preview build)
ships the change.
