# Embedded signer provenance

`wasm-wrapper.standalone.html` embeds the official
[elliottech/lighter-go](https://github.com/elliottech/lighter-go) v1.0.16 web
signer, rebuilt from source and byte-identical to the release. The upstream
release calls this artifact `lighter-signer-web.wasm` (`web-wasm/main.wasm` in
the source tree). Core's E2E signer and Terminal pin the same artifact.

| Input                    | Pinned value                                                       |
| ------------------------ | ------------------------------------------------------------------ |
| Release                  | `v1.0.16`                                                          |
| Release commit           | `b1223ce99731ece71137cfaa21c210a8f38e31f0`                         |
| Manifest’s source commit | `eb6db2175f28767a900229ef40a05ee406d83542`                         |
| Source-tree SHA-256      | `a915f1f5b8b87ffb51e55c65d9911f5d34a5ef87ac8a6ec12bd3aa63861ebc00` |
| Go toolchain             | `go1.26.8`                                                         |
| WASM SHA-256             | `a079dffac5af1752e301f62a369c62a2bb76c5afe10205277fb8b3fdb6977c64` |
| WASM size                | 8,015,413 bytes                                                    |
| `wasm_exec.js` SHA-256   | `0c949f4996f9a89698e4b5c586de32249c3b69b7baadb64d220073cc04acba14` |

The upstream [release manifest](https://github.com/elliottech/lighter-go/blob/b1223ce99731ece71137cfaa21c210a8f38e31f0/web-wasm/main.manifest.json)
records the source-tree hash and maps it to the published artifacts. The
upstream [build script](https://github.com/elliottech/lighter-go/blob/b1223ce99731ece71137cfaa21c210a8f38e31f0/web-wasm/build.py)
defines the digest inputs and compiler settings. The build uses `GOOS=js`,
`GOARCH=wasm`, `CGO_ENABLED=0`, clears `GOFLAGS`, `GOWASM` and
`GOEXPERIMENT`, and passes `-mod=readonly -buildvcs=false -trimpath '-ldflags=-s -w'`
for `./web-wasm` at the release commit.

The page's first script installs the network denial. The second is Go's
`lib/wasm/wasm_exec.js` from go1.26.8, unmodified. The third holds the WASM
as base64 and the operation allowlist. The fourth dispatches messages.
`scripts/lighter-wasm-wrapper.test.ts` checks the runtime script and the
decoded WASM against the two SHA-256 pins above.

To verify the embedded binary, rebuild it with Core's
`packages/perps-controller/tests/e2e/lighter/build-wasm.sh`, which pins the
same release, or with the upstream build script, and compare its `main.wasm`
and `wasm_exec.js` digests with the table.

## Signer exports

v1.0.16 keeps the Schnorr API key exports and their argument order. Each export
returns a bound function whose call returns a Promise, as before. Mobile allows
only these operations: `_createClient`, `_signChangePubKey`, `_signCreateOrder`,
`_signCreateGroupedOrders`, `_signModifyOrder`, `_signCancelOrder`,
`_signUpdateLeverage`, `_signUpdateMargin`, `_signWithdraw`,
`_getTransferTransaction`, `_signTransfer`, `_getApproveIntegratorTransaction`,
`_signApproveIntegrator` and `_createAuthToken`. Any other export is refused
before it reaches the signer.

v1.0.16 also exports an ECDSA API key path (`_createECDSAClient`,
`_createECDSAClientByPrv`, `_signChangeECDSAPubKey`, `_signRevokeECDSAPubKey`,
`_getChangeECDSAPubKeyTransaction`, `_getRevokeECDSAPubKeyTransaction`) and
`_createClientByPrv`. Mobile does not allow them. Every client constructor
(`_createClient`, `_createClientByPrv`, `_createECDSAClient`,
`_createECDSAClientByPrv`) returns the private key as `prv`. The page removes
`prv` from every result and refuses a result that still holds it. Native
rejects any signer result that carries `prv`.

`_signCreateOrder`, `_signCreateGroupedOrders` and `_signModifyOrder` now
accept optional integrator arguments after `nonce`: the MetaMask fee
collector's account index plus the per-side fee ticks, all three together or
none. From `@metamask/perps-controller` 29.1.0 (MetaMask/core#12077) core
appends the three when it attaches the MetaMask integrator fee and none
otherwise, so a fee-free order signs exactly as before; Mobile accepts the
exact base count or the base count plus the three fee arguments.

`_getApproveIntegratorTransaction` builds the `Approve Integrator` plaintext
the user's L1 account signs (core dispatches it with nine parameters: account
index, nonce, API-key index, integrator account index, perps taker/maker fee
maxima, perps-only spot maxima of zero, and the approval expiry in
milliseconds); `_signApproveIntegrator` takes the same tuple with the
65-byte hex L1 signature inserted after the account index. Core drives the
whole approval flow — it reads the account's `approvedIntegrators[]`, sizes
the maxima from the venue's `systemConfig` caps, signs the plaintext through
the wallet's keyring, and submits transaction type 45 — so the page only
validates and forwards.

## Registration binding

The pinned signer remains trusted for cryptography and public-key derivation.
Mobile accepts only the exact `Register Lighter Account` plaintext binding the
returned 40-byte public key, requested nonce, account index, and API-key index.
v1.0.16 produces this plaintext unchanged for the Schnorr path. Arbitrary text
or mismatched fields are rejected before the controller receives the result.
Supported chain IDs are checked and key storage is chain-scoped. The protocol's
EIP-191 plaintext contains no chain ID; its L2 transaction signature carries
the chain binding. This is not a claim of chain-domain separation in the L1
plaintext itself.

## Content security policy

The HTML content security policy permits only the four embedded scripts by
SHA-256 hash and allows WASM compilation. It does not permit arbitrary inline
scripts. `scripts/lighter-wasm-wrapper.test.ts` checks these hashes against the
actual script contents; update the hashes whenever an embedded script changes.

## Native ModifyOrder

Native ModifyOrder uses seven arguments: account index, market index,
decimal-string order index, numeric scaled base amount, numeric scaled price,
trigger price and nonce. There is no expiry or order-version argument. Mobile
bounds the integer fields before Go can truncate or wrap them and accepts only
positive size/price with zero trigger price for Core's ordinary resting-limit
edit contract. These bounds are a subset of v1.0.16's own validation. The
wrapper tests exercise the actual dispatcher with Core's public tuple type and
a substituted Go engine; they do not sign or submit transactions.

## Grouped orders

Grouped signing accepts exactly two orders for OCO or OTO and three for OTOCO.
The bridge validates the grouping/count pair, every wire field and the nonce
before invoking the signer. Offline checks of this binary on chains 300 and 304
sign a parent plus one or two zero-size reduce-only children. They do not
establish venue acceptance, child activation or cancellation. Attached
placement remains unavailable until the controller ownership lifecycle and
testnet validation are complete.

## Validation

Offline, with network globals removed and a disposable key, this binary
accepted Mobile's wire tuples on chains 300 and 304. It created the client,
produced the auth token and transfer plaintext, and signed create, cancel,
modify, leverage, margin, withdraw and grouped orders. The orders used testnet
markets 4095 and 4096, and the modify used an order ID above JavaScript's safe
integer range. `_signChangePubKey` and `_signTransfer` need a wallet signature
and were not run offline. On Lighter testnet, Mobile iOS loaded the binary,
matched a previously registered API key slot, and placed and canceled a resting
limit order. Mainnet financial compatibility has not been validated.

Offline against the embedded binary (chain 300, disposable key), the
approve-integrator path ran end to end: `_getApproveIntegratorTransaction`
returned the `Approve Integrator` plaintext binding integrator account
768706, and `_signApproveIntegrator` returned a signed type-45 transaction
whose wire carries `IntegratorAccountIndex: 768706`. A fifteen-argument
`_signCreateOrder` signed with `L2TxAttributes {"1":768706,"2":1000,"3":1000}`
(collector index plus per-side fee ticks) while the twelve-argument form
signed with null attributes, byte-for-byte the fee-free shape. These checks
do not establish venue acceptance of the approval or of fee-bearing orders;
that requires the testnet verification below.
