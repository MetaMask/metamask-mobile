# Rotate Kalshi deposit keys

If you suspect a compromise, [revoke the key](#revoke-a-key-in-an-incident). If a flag change broke deposits, [roll it back](#roll-back-a-bad-change).

LaunchDarkly sets which Kalshi keys mobile trusts. It cannot set the deposit address. The [build selects the Predict API host](../../config/predictClusterUrls.ts), which supplies the Funding Plan. Mobile checks the address and other payment details against Kalshi's signed response. See [ADR-0006](../adr/0006-kalshi-deposit-response-keys.md).

## Before you change the flag

- [ ] Sign in to LaunchDarkly with SSO. Open **Flags > predictConfig** and select the environment. Check who receives the JSON variation and save its current value and version.
- [ ] Change only `predictConfig.venues.kalshi.allowedKeys`. For the first key, also set `venues.kalshi.aud` to the exact Kalshi ISV admin ID for that environment. See the [flag contract](../active-venue.md#kalshi-deposit-signing-keys).
- [ ] Ask a peer to check the environment, audience and key changes. Production requires peer approval and logs each change.

For code changes, [CODEOWNERS](../../../../../../.github/CODEOWNERS) lists `@MetaMask/predict` for `app/components/UI/PredictNext/` and `**/Predict/**`.

## Check a public key

- [ ] Ask Kalshi for the public JWK in strict JSON. Confirm the environment, key ID, audience, validity dates and signing schedule. Reject private key material, duplicate fields and curly quotes.
- [ ] Save the public JWK as `key.json`. For a local test, use the synthetic key below. It does not belong to Kalshi. Never add it to a flag.

```json
{
  "kid": "example-only-01",
  "kty": "EC",
  "crv": "P-256",
  "alg": "ES256",
  "use": "sig",
  "x": "Idaq6xRognGB4C32tAsX96KptFJ5lrvo55rdQ-S6tnI",
  "y": "-oxQRNX2HQkTfdVfYFaoqOF8UIZ3cZ7tFCrSw1mZubE"
}
```

- [ ] Run the check with Node 24. Stop on any error. Each coordinate must encode 32 bytes as 43 unpadded base64url characters. Node checks that the point lies on P-256. The [RFC 7638](https://www.rfc-editor.org/rfc/rfc7638) thumbprint covers only `crv`, `kty`, `x` and `y`, in that order, without whitespace.

```sh
node <<'NODE'
const assert = require('node:assert/strict');
const { createHash, createPublicKey } = require('node:crypto');
const key = JSON.parse(require('node:fs').readFileSync('key.json', 'utf8'));
const { crv, kty, x, y, kid, alg, use } = key;
assert(typeof kid === 'string' && kid.trim() && !('d' in key));
assert(kty === 'EC' && crv === 'P-256' && alg === 'ES256');
assert(use === undefined || use === 'sig');
for (const value of [x, y]) {
  assert.match(value, /^[A-Za-z0-9_-]{43}$/);
  const bytes = Buffer.from(value, 'base64url');
  assert(bytes.length === 32 && bytes.toString('base64url') === value);
}
createPublicKey({ key: { crv, kty, x, y }, format: 'jwk' });
const thumbprint = createHash('sha256')
  .update(JSON.stringify({ crv, kty, x, y })).digest('base64url');
console.log(kid, thumbprint);
NODE
```

The synthetic key should produce this output.

```text
example-only-01 RDWNYVsiE5nEH12D3dCSDTiRPOqlGyMrMDJyWzH2roY
```

- [ ] Use a different channel to reach a known Kalshi contact. Ask them to confirm the full thumbprint, `kid`, environment and `aud`. Stop if anything differs. A hash sent with the key cannot prove who sent it.
- [ ] Copy `kid`, `alg`, `kty`, `crv`, `x` and `y` into the flag entry. Add the verified `thumbprint` and set `revoked` to `false`.
- [ ] If Kalshi confirms validity dates, add them in UTC. Mobile accepts the key starting at `notBefore` and rejects it at `expiresAt`.

## Add the first production key

**Production is pending.** Kalshi has not issued a key or confirmed the audience. Keep `allowedKeys` empty and omit `aud`. Production builds resolve their Predict API host from `MM_API_ENV=prod`.

- [ ] [Check the production key](#check-a-public-key) with Kalshi. Confirm the release build uses the approved production host.
- [ ] Test in dev, then on the Exp build. Check the API host and flag environment first. Predict defines `dev`, `uat`, and `prod`, not `Exp`. If Exp does not use UAT, [test UAT separately](../active-venue.md#kalshi-deposit-signing-keys). Use each environment's own key and audience. Stop if either is unknown.
- [ ] With a sandbox account, open **Predict > Add funds**, enter an amount and tap **Continue**. Check that both the original and refreshed plans verify against the expected `kid` and MetaMask Auth profile.
- [ ] Repeat in the sandbox with only the returned address changed. Mobile must reject the plan without reporting a transfer.
- [ ] Submit the production key and audience for approval. After the device receives the update, verify a production plan with the expected `kid` before expanding the rollout. Do not authorize a payment.

## Rotate with overlap

The [selector](../../selectors/predictConfig.ts) keeps multiple active keys but drops all valid entries that share a `kid`. The [verifier](../../funding/deposit/verifyKalshiDepositSignature.ts) uses only the key named in the protected JWS header. It never tries a second key.

- [ ] [Check the new key](#check-a-public-key). It needs a new `kid` and the same `aud`. Mobile accepts one audience per environment.
- [ ] Publish both keys with `revoked` set to `false`. Confirm the device sees both and still accepts a plan signed with the old key.
- [ ] Ask Kalshi to switch keys. For a fresh Deposit, check the new `kid` in memory and confirm the verifier returns `verified`. If it fails, keep the old key and ask Kalshi to pause the switch.
- [ ] Wait until all old tokens expire. If you don't know the latest `exp`, allow the full 15 minutes from the last `iat` that Kalshi confirms. Restart the wait if Kalshi uses the old key again.
- [ ] Remove only the old key with peer approval. After the device receives the change, verify a fresh Deposit.

## Revoke a key in an incident

- [ ] Open an incident. Notify the Predict mobile and API on-call engineers, Security and Kalshi. Ask Kalshi to stop signing with the affected `kid`.
- [ ] In every affected environment, request immediate approval to set `revoked` to `true`. Apply the change without waiting for a replacement. If no trusted key remains, leave deposits blocked.
- [ ] Confirm the test device received the change. Try an unexpired plan signed with the revoked key. Expect `unverified` and no transfer, even on resume. If another key remains active, verify a plan signed with it too.
- [ ] Work with Kalshi and the API team to block misuse and review affected operations. Devices can restore cached flags after a restart. Without `expiresAt`, a device that misses the update can trust the key indefinitely.
- [ ] Verify a replacement before restoring service. Never restore a suspect key.

## Roll back a bad change

Mobile drops malformed keys. If no usable key or audience remains, mobile logs `PredictNext: Kalshi deposit signing config unavailable`.

| Verifier result     | What to check                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `no-usable-keys`    | No active key remains. Mobile blocks all Kalshi deposits. Check the key fields, dates and revocations. |
| `missing-audience`  | The flag lacks a usable `aud`.                                                                         |
| `audience-mismatch` | The configured `aud` differs from the signed audience.                                                 |
| `unknown-kid`       | Other keys remain, but none matches the signed `kid`. Check for revocation or duplicate IDs.           |

- [ ] Confirm which key Kalshi uses. Compare the variation with the last working version in the flag's change history.
- [ ] With peer approval, restore only the incorrect fields. Keep later revocations and unrelated edits. If no safe version matches the signer, keep deposits blocked and escalate to Security.
- [ ] Confirm the device received the corrected value. Verify a fresh plan and check that failures subside.

## Record each change

- [ ] Record the UTC time, environment, build, flag versions and audit link. Name the operator and approver.
- [ ] Include the `kid`, public thumbprint, independent confirmation, test results and any incident or rollback reference. Never record JWTs, profile IDs, raw plans or transfer data.

## If Kalshi publishes a JWKS

Mobile does not fetch keys. After Security verifies the source, a job could fetch public keys, compute thumbprints and prepare flag changes. Keep peer approval, audience checks, overlap and revocation. Never let the job restore a revoked key. Use this manual process if the job fails.
