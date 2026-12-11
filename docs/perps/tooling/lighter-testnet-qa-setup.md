# Set up a Lighter testnet wallet for Mobile recipe QA

This runbook ends when the current Mobile branch can authenticate a funded Lighter testnet wallet and the venue confirms the registered API key slot. It does not place trades or run the full QA suite. Run the setup from the **target checkout**, not whichever checkout already has a working simulator.

## 1. Identify the checkout, simulator, and wallet

```sh
cd "$HOME/dev/metamask/metamask-mobile-2"  # or metamask-mobile-3
export TARGET="$PWD"
export PERPS_LIBRARY="$HOME/dev/metamask/experimental-metamask-recipe-perps"
git status --short --branch
git rev-parse HEAD
command -v mm-harness
xcrun simctl list devices available
mm-harness status --target "$TARGET"
```

- Use the checkout's installed dependencies and iOS dev build. If this checkout has not been built, follow [native environment setup](../../readme/environment.md) (`yarn setup`), then use the harness's `launch ios --build` option for the chosen simulator. Do not treat the binary from another branch as proof of native changes.
- Set `DEVICE` to the UDID of a dedicated simulator and `PORT` to the target checkout's assigned Metro port as reported by the harness. Do not assume another checkout uses `8061`, and do not stop another checkout's Metro to free a port. In the verified run, iOS 27.2 worked; `mm-1` on iOS 26.2 had a native WebKit crash.
- Use an approved, testnet-only wallet fixture assigned to this checkout. Do not share one account across concurrent mutating QA sessions. If transferring an existing fixture, coordinate exclusive use first. Use the protected fixture file directly; never print its contents, include them in recipe parameters, or commit them.
- Record the fixture's expected **public** EVM address, display name (for example `Primary`), and intended API key slot. Make sure the target Metro configuration enables Lighter (`MM_PERPS_LIGHTER_PROVIDER_ENABLED=true` where required) and uses the intended `MM_PERPS_LIGHTER_API_KEY_INDEX`. Do not carry over an unrelated `MM_PERPS_LIGHTER_ACCOUNT_INDEX_TESTNET` override. Relaunch Metro through the checkout's setup if bundle-time settings changed; shell exports do not change an already-running Metro. Check `app/components/UI/Perps/adapters/mobileInfrastructure.ts` for the branch's defaults.

```sh
export DEVICE='<target simulator UDID>'
export PORT='<target checkout Metro port>'
export FIXTURE_ADDRESS='<approved fixture public EVM address>'
export ACCOUNT_NAME='Primary'  # use the actual fixture display name
export KEY_SLOT='<configured API key index>'
export LIGHTER_API='https://api.testnet.lighter.xyz'
```

## 2. Check funding and the slot before any mutation

```sh
curl --silent --show-error --max-time 10 --get "$LIGHTER_API/api/v1/account" \
  --data-urlencode 'by=l1_address' \
  --data-urlencode "value=$FIXTURE_ADDRESS" \
  --data-urlencode "_=$(date +%s)" |
  jq '{code, message, accounts: [.accounts[]? | {l1_address, account_index, available_balance, collateral}]}'
```

Confirm the returned address, account index, and balance. If the approved wallet is missing (`21100`), follow the Perps library's `docs/mobile-lighter-proof.md` **Initial testnet funding** section only with funding authority. For an already funded wallet, do not call the faucet. Set `ACCOUNT_INDEX` from the fresh venue response; a testnet reset can change it.

```sh
export ACCOUNT_INDEX='<verified Lighter testnet account index>'
curl --silent --show-error --max-time 10 --get "$LIGHTER_API/api/v1/apikeys" \
  --data-urlencode "account_index=$ACCOUNT_INDEX" \
  --data-urlencode "api_key_index=$KEY_SLOT" |
  jq '{code, message, slots: [(.api_keys // .apikeys // [])[] | {account_index, api_key_index, hasPublicKey: (.public_key != null)}]}'
```

`21109` means the queried key is absent. An existing key can be reused if it matches the one Mobile derives for the fixture. Never overwrite a mismatching key or pick an unapproved slot to work around it.

## 3. Launch and restore the approved wallet

```sh
xcrun simctl boot "$DEVICE"  # skip if already booted
xcrun simctl bootstatus "$DEVICE" -b
mm-harness launch ios --target "$TARGET" --device "$DEVICE" \
  --watcher-port "$PORT" --verify --heal off

curl -fsS --max-time 5 "http://127.0.0.1:$PORT/json/list" | jq -r '.[].title'
```

Allow the launch command its full verification window. Expect `Mobile bridge ready` and a Metro inspector target for the intended simulator. A target listing alone does not prove the bridge responds. If a later verification step hangs, record the distinction and verify wallet application against the explicit device before proceeding.

If this checkout lacks the canonical fixture, initialize it once from the approved protected file. Skip `init` if the checkout already has the correct canonical fixture. Do not use `--dev`, `--force`, or `reset` as a shortcut.

```sh
mm-harness fixtures init --adapter mobile --target "$TARGET" --from "$APPROVED_FIXTURE_FILE"
# In either case, explicitly apply the checkout's canonical fixture:
mm-harness fixtures set --adapter mobile --target "$TARGET" --device "$DEVICE"
```

Require `Wallet Ready` and compare the **selected** account's address with `FIXTURE_ADDRESS` before attempting registration. Stop on a mismatch.

## 4. Initialize the signer and prove readiness

Use an operator-registered Perps library; otherwise the harness may refuse to load its domain hooks. Use a checkout-local config for this standalone setup instead of changing the user's global config:

```sh
mkdir -p "$TARGET/temp/recipe/runtime"
export MM_HARNESS_CONFIG="$TARGET/temp/recipe/runtime/lighter-testnet-harness-config.json"
(umask 077; jq -n --arg path "$PERPS_LIBRARY" '{libraries: {perps: $path}}' > "$MM_HARNESS_CONFIG")

mm-harness run perps.ensure-venue-start-state \
  "account=$ACCOUNT_NAME" provider=lighter network=testnet \
  market=BTC market_mode=lite ready_to_trade=true min_spendable_usd=20 \
  --target "$TARGET" --adapter mobile --device "$DEVICE" --unbound --hud hide --json
```

**This step can register a key in an empty testnet slot.** Run it only with authorization for the fixture and slot. It preserves positions and orders; it does not place a test order. Pass the account **display name**: the tested recipe selected and authenticated the correct wallet when given an address, but its final name assertion compared the address to `Primary` and failed after registration.

Require all of the following:

1. Recipe status `pass`; in the returned `tracePath`, the `start` node reports `readyToTrade.ready: true`, `activeProvider: lighter`, and `authenticatedAddress` matches `FIXTURE_ADDRESS` case-insensitively. The network check passes for testnet and the trace shows sufficient spendable balance.
2. Repeat the slot readback from step 2. Require API `code: 200` and a public key on the exact `ACCOUNT_INDEX` and `KEY_SLOT`.
3. Record the checkout SHA, device UDID, public address, account index, slot, spendable balance, timestamp, and trace path in a local manifest. For `perps.assert-lighter-fixtures`, use its documented manifest schema: `{"network":"lighter-testnet","accounts":[{"wallet":"Primary","address":"<public address>","accountIndex":646,"apiKeyIndex":20}]}`. The numbers shown are examples from one fixture, not defaults for other checkouts.

## 5. Hand off to `mms-recipe-qa`

Use the current branch's PR or explicitly frozen HEAD and the Perps domain. Follow the installed `mms-recipe-qa` and `mms-recipe-cook` skills (`qa/default`), using the same checkout, device, and fixture manifest. If the QA scope includes Lighter cases, run the library's read-only `perps.assert-lighter-fixtures` setup gate before them. The standalone readiness trace is setup evidence, not a completed QA proof. Keep task-bound runs bound to their QA task; `--unbound` above is for standalone setup only.

## If setup fails

- **`CDP_TIMEOUT`:** Check the correct Metro port and explicitly selected device. Probe the same harness broker with a read-only runtime call before trying registration again. Do not attach a second debugger while the console forwarder owns the inspector. A timeout is not proof that registration failed; read back the slot before retrying.
- **`Lighter signer is unavailable after repeated WebView load failures`:** Correlate the app console with `~/Library/Logs/DiagnosticReports/com.apple.WebKit.WebContent-*.ips` and confirm the report's simulator UDID. On the failing iOS 26.2 simulator, `EXC_BAD_ACCESS (SIGBUS)` in `DyldSharedCache::getUUID` during `_dyld_sim_prepare` confirmed WebKit died before signer code ran. A separate iOS 27.2 simulator worked. Preserve the original simulator and avoid changing the signer or re-funding to work around a native loader crash.
- **Only the final account-name assertion failed:** Inspect the `start` node and venue slot before doing anything else. If registration and readiness succeeded, rerun with the verified display name, not the address.
