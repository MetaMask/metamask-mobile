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

3. **Cached device registration and live OS permission**:
   - Redux selector: `selectIsDevicePushRegistered` (`isNotificationServicesEnabled && pushState.isPushEnabled && Boolean(pushState.fcmToken)`).
   - This is local evidence only. v29 can retain an old token on disable, store a token after a failed backend link, and finish registration after activation resolves. The selector cannot prove delivery or detect a permission revoked outside the app. Never use it as a substitute for an AUS channel preference.
   - **Important (`@metamask/notification-services-controller@^29.0.3`)**: `NotificationServicesPushController.defaultState.isPushEnabled` defaults to `true` even before an FCM token exists. **Never check `pushState.isPushEnabled` alone** to infer that push is active — always use `selectIsDevicePushRegistered` (in Redux) and live `isPushPermissionGranted()` (at the OS boundary).
   - OS permission helpers (`app/util/notifications/services/NotificationService.ts`):
     - `isPushPermissionGranted()` → `true` only for `AUTHORIZED` or `PROVISIONAL`.
     - `canOsPromptForPushPermission()` → `false` on Android API `< 33`, `true` otherwise.
     - **Do not reintroduce** legacy `hasPushPermission()` / `getPushPermission()` / `getAllPermissions(false)` checks for permission gating (those treat iOS `NOT_DETERMINED` as `'authorized'`).

## 2. Activation & Prompting Rules

### Non-blocking activation everywhere

All explicit activation entry points must enable MetaMask notifications **even if the user declines OS push permission or returns from System Settings without granting it**:

- **Onboarding (`OnboardingNotificationPermission`)** and **Home pre-prompt (`PushNotificationOnboarding`)**:
  - **Turn on notifications** resolves OS permission via `promptOnboardingOsPushPermission`, then runs `enableNotificationsInBackground(permissionEnabled, hasMarketingConsent)`. Onboarding waits for setup and records the answer on success; failures allow retry. Home dismisses the sheet and finishes setup in the background.
  - Home feedback reflects setup, not just the native response. After setup succeeds, a native denial shows that notifications are on with a hint to allow push in device settings. Dismissing the Settings alert does not repeat that hint. Setup failure shows an error even if the OS granted permission.
  - **Skip for now** / **Not now** on the push question records an answer without changing master or channel settings. This differs from declining the OS dialog after choosing **Turn on**.
- **In-app feature flows** (`PerpsNotificationBottomSheet`, `useCliLoginPushNudge`, `useRewardsNotificationsNudge`, `FeatureNotificationsGateSheet`, `BasicFunctionalityModal`):
  - For an explicit feature opt-in, use [`useEnableFeatureNotifications(feature)`](../../app/components/Views/Settings/NotificationsSettings/hooks/useEnableFeatureNotifications.ts). It delegates initial setup to `useEnableNotifications`, or uses `usePromptOsPushPermission` for an already initialized wallet. It saves both channels for the requested section and skips redundant writes. Use `useEnableNotifications({ pushPromptMode })` directly for master-only setup. Do not duplicate OS prompts or Settings retry loops in consumers.
  - Default `pushPromptMode` is `'dialog-or-settings'` (prompts OS dialog if allowed, or shows Settings alert and awaits return via `waitForReturnFromSystemSettings()`, then invokes `enableNotificationsHelper({ ..., registerPushNotifications: isPushGranted })` in a single pass).
  - Non-interactive callers (`useNotificationsToggle`, `useRegisterAndFetchNotifications`, background auto-enable for already-granted OS permission) pass `pushPromptMode: 'none'`.
  - The passive fallback (`prePushPromptEnabled` off) uses `dialog-only` and never opens Settings. It skips answered prompts, an active checklist, and an already-enabled master. It passes the resolved OS action to activation so a Settings-only result skips setup, while a native dialog denial still allows in-app setup.
- **Settings toggles** (`MainNotificationToggle`, `NotificationSettingsSectionContent`, `TradingSignalsSetupContent`):
  - Turning the master switch or any section's `Push` toggle ON saves the change before calling `usePromptOsPushPermission()`. If the save fails, restore the prior switch value and do not prompt. An OS denial does not undo a successful save. In-app-only and OFF actions never prompt.

### Consumer decisions

- **Inbox, unread badges, account menus and Settings visibility** use the wallet master switch. **Wallet Home checklist** hides the notification step after a native request or once master is on. Neither needs an FCM token.
- **Price Alerts and Trading Signals:** master plus either AUS channel is sufficient. The gate CTA requests both channels even on OS denial. The Price Alerts host checks OS permission only for an already-enabled push channel, never alongside the sheet. See [gate behavior](./feature-notifications-gate.md).
- **Perps first order and Agentic CLI login:** [`shouldShowFeatureNotificationNudge`](../../app/util/notifications/utils/shouldShowFeatureNotificationNudge.ts) offers setup if master, registration or OS permission is missing. Even on a ready device it offers setup when neither channel is enabled for that feature. One enabled channel is sufficient on a ready device. A failed AUS read alone does not trigger a nudge.
  - **Turn on** explicitly enables both Push and In-app for `perps` (Trading activity) or `agenticCli` (Agent wallet), including previously disabled channels. Declining OS permission still saves this cross-device choice. Other sections, watchlists and marketing consent are unchanged. Dismissing the sheet or choosing **Not now** does not write preferences.
  - Perps waits for the eligibility check and consumes the first order once per network. CLI rechecks on every successful QR login, including after a dismissal or OS denial; it has no cooldown.
- **Perps Chase** posts local notifications. It needs master, the Perps AUS push preference and live OS permission, not remote registration.
- **Rewards navigator and campaign reminders** check master. Once enabled, a deferred reminder subscription can run even if OS permission was denied. The campaign subscription is independent of the master switch.
- **Basic Functionality** continues notification setup only when enabled from the Notifications caller. Other callers do not opt the user in.
- **General Settings language changes** refresh the locale of an existing device registration only. **Braze** uses the same registration check plus the actual token, signed-in identity and pending unregistration guard. Neither is a permission prompt.

### Marketing consent decoupling

- Enabling notifications (including onboarding **Turn on notifications**, Home pre-prompt `NewUserSheet`, and in-app feature nudges) **never grants marketing consent** (`dataCollectionForMarketing`).
- Marketing consent is only changed by explicit marketing consent surfaces (`OptinMetrics`, `ChoosePassword`, Settings Security & Privacy, `ExistingUserSheet`, `MarketingConsentSheet`).
- `selectDataCollectionForMarketingEnabled` supplies both first-time marketing channel defaults. With existing AUS preferences, onboarding and the Home push CTA enable both marketing channels only when consent is already true; otherwise they leave those preferences unchanged. Regular activation does not rewrite an existing AUS row.
- On the separate Home **marketing** sheet, consent is granted only by confirming. Declining or dismissing can still initialize non-marketing notifications because OS permission was already granted.

## 3. Platform OS Permission Matrix

`resolveOsPushPermissionAction()` selects the current grant, native dialog, or Settings path for onboarding, Home fallback and explicit activation. Onboarding wraps its native request with analytics. The warning banner shares dialog eligibility but opens Settings directly rather than showing a second alert.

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
  - Funding, unlocking and relaunching are not opt-in signals. Eligible, unanswered Home setup can still activate when OS permission and marketing consent are already granted, without a marketing sheet. v29 persists `isMetamaskNotificationsFeatureSeen` on activation, even after disable. A previously activated wallet with master now off is not eligible for first-time Home setup.
- **Foreground & focus sync (`useNotificationOsPermissionEffect` + `useOsPushPermissionMissing`)**:
  - `syncPushNotificationOsPermission()` (`app/util/notifications/utils/push-notification-os-permission-sync.ts`) runs on mount, `AppState` `'active'`, and `selectIsDevicePushRegistered` changes. When notifications are enabled and the OS grants permission, it calls `enablePushNotifications()` if registration is missing and no FCM token update is in progress. If `isUpdatingFCMToken` is true, sync still refreshes permission listeners and can retry missing registration on the next sync.
  - Foreground revocation updates analytics and permission listeners, not master or AUS. At Engine initialization the raw push flag is used only to decide whether a live OS denial requires controller cleanup. It does not establish readiness.
- **Wallet reset (`Authentication.deleteWallet` / `Engine.resetState`)**:
  - Notification activation state is wallet-scoped. Wallet reset must clear local notification keys (`PUSH_PRE_PROMPT_SHOWN`, `RESUBSCRIBE_NOTIFICATIONS_EXPIRY`, `PUSH_OS_PERMISSION_GRANTED_LAST_RESULT`, `BRAZE_PUSH_REGISTRATION_STATE`) alongside `pushNotificationOsPromptRequested` (`CLEAR_ONBOARDING`). Controller `resetState()` wiring lands after `@metamask/notification-services-controller` `30.x` is adopted.

## 5. Related Documentation

- [`docs/notifications/onboarding-permission-qa.md`](./onboarding-permission-qa.md) — Onboarding notification screen manual QA & test-layer coverage.
- [`docs/notifications/feature-notifications-gate.md`](./feature-notifications-gate.md) — `FeatureNotificationsGate` integration guide.
