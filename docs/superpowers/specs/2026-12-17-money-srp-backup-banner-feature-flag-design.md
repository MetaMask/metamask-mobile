# Money SRP Backup Banner Feature Flag

## Goal

Gate the Money SRP backup banner behind a version-gated remote feature flag
with a local development fallback.

## Design

- Add `selectIsMoneySrpBackUpBannerEnabled` to the Money feature-flag
  selectors.
- Read remote flag `moneyAccountMoneySrpBackUpBannerEnabled` as a
  `VersionGatedFeatureFlag`.
- Evaluate it with `validatedVersionGatedFeatureFlag`.
- Fall back to `MM_MONEY_SRP_BACKUP_BANNER_ENABLED === 'true'` when the remote
  flag is missing or invalid. Default the local fallback to `false`.
- Document the local fallback beside existing Money flags in
  `.js.env.example`.
- Register the remote flag in the feature-flag registry.

## Eligibility Flow

`useMoneySrpBackupBannerEligibility` reads the selector through `useSelector`
and passes the resulting boolean into `isMoneySrpBackupBannerEligible`.
The pure eligibility function requires the flag to be enabled in addition to
its existing account, wallet, funding, dismissal, and MFA criteria.

Keeping the flag in the pure eligibility contract ensures every caller gets
the same answer and avoids coupling the gate to `MoneyHomeView`.

## Test Layer Placement

- Selector behavior belongs in the existing collocated unit test because
  selectors are pure logic. Cover remote enabled, remote disabled, local
  fallback enabled, and both sources unavailable.
- Eligibility composition belongs in the existing hook helper unit test.
  Cover an otherwise eligible account with the feature flag disabled.
- Screen visibility belongs in the existing Money Home component-view test.
  Drive the disabled remote flag through real Redux state and assert that the
  banner is absent.
- No integration or Appium coverage is needed because no controller, external
  I/O, native runtime, or device boundary is involved.

## Performance and Error Handling

The memoized selector adds one primitive boolean dependency. It does not add
effects, polling, API calls, or unstable references, so it should not cause
unnecessary rerenders.

Invalid or unavailable remote configuration visibly follows the documented
local fallback. No placeholder data or silent alternate behavior is added.
