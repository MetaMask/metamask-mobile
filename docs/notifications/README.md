# Notifications Activation Architecture & Contracts

This document is the canonical reference for how MetaMask Mobile enables notifications, handles OS push permissions, syncs device tokens, and structures notification settings across all flows.

## 1. Canonical State Model

Keep these three concepts strictly separated:

1. **Master / in-app notifications (`NotificationServicesController.state.isNotificationServicesEnabled`)**:
   - Selector: `selectIsMetamaskNotificationsEnabled` (`app/selectors/notifications/index.tsx`).
   - Controls whether MetaMask notification triggers, inbox feed (`NotificationsView`), and AUS feature preferences are enabled for the wallet.
   - **Never blocked on OS push permission.** Refusing or revoking OS push must never disable or prevent enabling `isNotificationServicesEnabled`.

2. **Per-feature AUS channel preferences (`pushNotificationsEnabled`, `inAppNotificationsEnabled`)**:
   - Managed via `useNotificationStoragePreferences` (`AuthenticatedUserStorageService`).
   - `pushNotificationsEnabled` represents **cross-device user intent**, not live OS permission on the current device.
   - **Never force `pushNotificationsEnabled` to `false` solely because local OS push permission is denied.** When OS push is missing on the current device while `pushNotificationsEnabled` is `true`, Settings surfaces `PushPermissionWarning` so the user can recover OS permission without losing their intent or blocking in-app notifications.

3. **Live device push state (current device)**:
   - Redux selector: `selectIsDevicePushRegistered` (`isNotificationServicesEnabled && pushState.isPushEnabled && Boolean(pushState.fcmToken)`).
   - **Important (`@metamask/notification-services-controller@^29.0.3`)**: `NotificationServicesPushController.defaultState.isPushEnabled` defaults to `true` even before an FCM token exists. **Never check `pushState.isPushEnabled` alone** to infer that push is active — always use `selectIsDevicePushRegistered` (in Redux) and live `isPushPermissionGranted()` (at the OS boundary).
   - OS permission helpers (`app/util/notifications/services/NotificationService.ts`):
     - `isPushPermissionGranted()` → `true` only for `AUTHORIZED` or `PROVISIONAL`.
     - `canOsPromptForPushPermission()` → `false` on Android API `< 33`, `true` otherwise.
     - **Do not reintroduce** legacy `hasPushPermission()` / `getPushPermission()` / `getAllPermissions(false)` checks for permission gating (those treat iOS `NOT_DETERMINED` as `'authorized'`).

## 2. Activation & Prompting Rules

### Non-blocking activation everywhere

All explicit activation entry points must enable MetaMask notifications **even if the user declines OS push permission or returns from System Settings without granting it**:

- **Onboarding (`OnboardingNotificationPermission`)** and **Home pre-prompt (`PushNotificationOnboarding`)**:
  - Tapping **Turn on notifications** requests OS push (or routes to Settings when dialog cannot be shown) via `promptOnboardingOsPushPermission`, then runs `enableNotificationsInBackground(permissionEnabled, hasMarketingConsent)` non-blockingly (`registerPushNotifications: permissionEnabled`).
  - Tapping **Skip for now** / **Not now** records `setPushPrePromptAnswered()` and leaves MetaMask notifications off.
- **In-app feature flows** (`PerpsNotificationBottomSheet`, `useCliLoginPushNudge`, `useRewardsNotificationsNudge`, `FeatureNotificationsGateSheet`, `BasicFunctionalityModal`):
  - Must go through the shared `useEnableNotifications({ pushPromptMode })` orchestrator (`app/util/notifications/hooks/useNotifications.ts`) — **never duplicate `PermissionsAndroid`, `AppState`, or `openSystemSettings` retry loops in feature hooks**.
  - Default `pushPromptMode` is `'dialog-or-settings'` (prompts OS dialog if allowed, or shows Settings alert and awaits return via `waitForReturnFromSystemSettings()`, then invokes `enableNotificationsHelper({ ..., registerPushNotifications: isPushGranted })` in a single pass).
  - Non-interactive callers (`useNotificationsToggle`, `useRegisterAndFetchNotifications`, background auto-enable for already-granted OS permission) pass `pushPromptMode: 'none'`.
  - Passive auto-prompt fallback (`PushNotificationPermissionFallback`, when `prePushPromptEnabled` is off) passes `pushPromptMode: 'dialog-only'`.
- **Settings toggles** (`MainNotificationToggle`, `NotificationSettingsSectionContent`, `TradingSignalsSetupContent`):
  - Turning the master switch or any section's `Push` toggle ON persists immediately and triggers `usePromptOsPushPermission()` (`app/util/notifications/hooks/usePromptOsPushPermission.ts`) non-blockingly.

### Marketing consent decoupling

- Enabling notifications (including onboarding **Turn on notifications**, Home pre-prompt `NewUserSheet`, and in-app feature nudges) **never grants marketing consent** (`dataCollectionForMarketing`).
- Marketing consent is only changed by explicit marketing consent surfaces (`OptinMetrics`, `ChoosePassword`, Settings Security & Privacy, `ExistingUserSheet`, `MarketingConsentSheet`).
- Onboarding/pre-prompt setup forwards the user's current `selectDataCollectionForMarketingEnabled` value into `enableNotificationsInBackground(permissionEnabled, hasMarketingConsent)` so marketing AUS channels remain off when marketing consent is off.

## 3. Platform OS Permission Matrix

Always share `canShowOsPushPermissionDialog(hasRequestedOsPrompt)` and `promptOsPushPermissionIfNeeded(...)` (`app/util/notifications/utils/promptOsPushPermission.ts`):

| Platform                    | OS State                                           | `canShowOsPushPermissionDialog`         | Behavior on explicit enable / warning CTA                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------- | -------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **iOS**                     | `AUTHORIZED` / `PROVISIONAL`                       | — (already granted)                     | Registers push directly (`registerPushNotifications: true`).                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **iOS**                     | `NOT_DETERMINED`                                   | `true` (`isPushPermissionPromptable()`) | Shows native iOS permission dialog (`requestPushPermissions()` / `requestOnboardingPushPermission()`).                                                                                                                                                                                                                                                                                                                                                                                        |
| **iOS**                     | `DENIED`                                           | `false`                                 | Prompts Settings alert → `Linking.openSettings()` → awaits `waitForReturnFromSystemSettings()` → checks `isPushPermissionGranted()`.                                                                                                                                                                                                                                                                                                                                                          |
| **Android 13+ (API ≥ 33)**  | `AUTHORIZED`                                       | — (already granted)                     | Registers push directly.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Android 13+ (API ≥ 33)**  | Not granted & `!pushNotificationOsPromptRequested` | `true`                                  | Shows runtime `POST_NOTIFICATIONS` dialog (dispatches `markPushNotificationOsPromptRequested()`).                                                                                                                                                                                                                                                                                                                                                                                             |
| **Android 13+ (API ≥ 33)**  | Not granted & `pushNotificationOsPromptRequested`  | `false`                                 | Prompts Settings alert → `notifee.openNotificationSettings()` → awaits `waitForReturnFromSystemSettings()` → checks `isPushPermissionGranted()`. _(Notifee reports `DENIED` both before first ask and after permanent denial, so both UI warnings and prompt logic must pass Redux `selectPushNotificationOsPromptRequested`.)_                                                                                                                                                               |
| **Android < 13 (API < 33)** | `AUTHORIZED` (install default)                     | `false`                                 | No runtime OS dialog exists (`canOsPromptForPushPermission() === false`). Never call `requestPermission()`; register push directly. Onboarding/pre-prompt auto-enables when OS is already granted and marketing consent is already settled (`shouldAutoEnableNotifications`), or on `ExistingUserSheet` skip (`enableNotifications({ pushPromptMode: 'none' })`). Checklist Notifications step hides once `isMetamaskNotificationsEnabled` is `true` (`useWalletHomeOnboardingVisibleSteps`). |
| **Android < 13 (API < 33)** | `DENIED` (disabled in Android Settings)            | `false`                                 | Prompts Settings alert → `notifee.openNotificationSettings()` → awaits `waitForReturnFromSystemSettings()` → checks `isPushPermissionGranted()`.                                                                                                                                                                                                                                                                                                                                              |

## 4. Startup, Foreground Sync & Wallet Reset

- **Startup (`app/util/notifications/hooks/useStartupNotificationsEffect.ts`)**:
  - `useRegisterAndFetchNotifications()` runs on app start when unlocked, signed in, and `isNotificationServicesEnabled === true` to refresh FCM/trigger subscriptions every 24h (`RESUBSCRIBE_NOTIFICATIONS_EXPIRY`) and fetch the notification list.
  - **Do not silently auto-enable notifications on startup when OS push is ungranted.** Opt-in is driven by onboarding / pre-prompt / explicit feature or Settings surfaces (or already-granted OS permission during onboarding).
- **Foreground & focus sync (`useNotificationOsPermissionEffect` + `useOsPushPermissionMissing`)**:
  - `syncPushNotificationOsPermission()` (`app/util/notifications/utils/push-notification-os-permission-sync.ts`) runs on mount, `AppState` `'active'`, and `selectIsDevicePushRegistered` changes. Whenever `isNotificationServicesEnabled && osPermissionGranted && !isPushRegistered`, it calls `enablePushNotifications()` so granting permission in System Settings activates push in the same session without a restart, then emits `notifyOsPushPermissionChanged()` so `PushPermissionWarning` disappears immediately.
- **Wallet reset (`Authentication.deleteWallet` / `Engine.resetState`)**:
  - Notification activation state is wallet-scoped. Wallet reset must clear local notification keys (`PUSH_PRE_PROMPT_SHOWN`, `RESUBSCRIBE_NOTIFICATIONS_EXPIRY`, `PUSH_OS_PERMISSION_GRANTED_LAST_RESULT`, `BRAZE_PUSH_REGISTRATION_STATE`) alongside `pushNotificationOsPromptRequested` (`CLEAR_ONBOARDING`). Controller `resetState()` wiring lands after `@metamask/notification-services-controller` `30.x` is adopted.

## 5. Related Documentation

- [`docs/notifications/onboarding-permission-qa.md`](./onboarding-permission-qa.md) — Onboarding notification screen manual QA & test-layer coverage.
- [`docs/notifications/feature-notifications-gate.md`](./feature-notifications-gate.md) — `FeatureNotificationsGate` integration guide.
