# Onboarding notification permission

"Turn on notifications" records an answer before asking the OS. Onboarding uses the OS dialog's actual result (or redirects to System Settings and checks live permission on return when the OS dialog cannot be shown, such as Android `< 13` or previously denied iOS permission); it does not use the legacy helper's undecided/test-build authorization shortcut. Only an allowed OS result registers device push (`registerPushNotifications: true`), while denying the OS prompt (or returning from Settings without granting) still enables MetaMask in-app notifications non-blockingly (`registerPushNotifications: false`) so features stay usable and OS push can be recovered later in Settings. Marketing consent is never changed here: if the user accepted marketing earlier, both marketing push and in-app notifications are enabled; if they declined, marketing consent stays off and `hasMarketingConsent` / `productAnnouncementEnabled` stay `false`. Skip preserves existing notification and marketing settings. Already-granted or previously-denied OS permission still presents the screen: OS permission alone is not new consent to MetaMask notifications, and previously denied users can recover via System Settings.

"Turn on notifications" requires an unlocked wallet. After explicit "Turn on notifications" and OS acceptance, it completes sign-in if needed (automatic sign-in waits for completed onboarding), then the setup hook rechecks live unlocked/signed-in readiness and stops if either is missing. Failed setup keeps the screen open, shows a retry message, and leaves marketing consent unchanged. Skip remains available while setup is not ready.

Both answers persist `setPushPrePromptAnswered`; rendering the screen does not. Home pre-prompt eligibility and the fallback respect that answer, and notifications are never silently auto-enabled on startup for ungranted users (even when returning from deep links/funding). Explicit Settings actions and refreshing already-enabled notifications remain available. The onboarding screen replaces the first-session home ask for users who answer it.

## Test layer placement

- Component-view: real Redux, setup, storage, and marketing hooks; Engine/native boundaries mocked. iOS and Android cases cover existing OS grant → explicit "Turn on notifications" with marketing accepted and declined (including a declined social-login wallet that must not call the auth server), Skip, wallet locked, OS denial, and setup failure → retry.
- Unit: setup hook readiness guard, default-enable and fallback suppression, answer timing/double tap, analytics attribution, and existing navigation contracts. Existing narrowly mocked onboarding tests remain for callback timing and OS-result contracts; CV supplies actual setup/consent behavior.
- Appium: explicit "Turn on notifications" during a built-app SRP import journey, as requested in review. CV and integration cannot validate native module linkage and the built app's onboarding transition. The smoke driver grants/accepts permissions by default, so this is not proof of a real denial. Real system-dialog behavior remains in the manual matrix below.

## Manual QA matrix

Run on **non-test iOS and Android builds** (test overrides and automatic alert acceptance can mask OS behavior). For each scenario, exercise SRP create, SRP import, Google login, and Apple login where supported. Start each consent case with MetaMask notifications off and marketing set as the scenario states; repeat denial/Skip with existing settings on to verify they are preserved. Reset app/OS permission between undecided cases using a disposable test wallet.

```gherkin
Feature: Notification consent during onboarding
  Background:
    Given I am onboarding a test wallet on iOS or Android
    And notification features and basic functionality are enabled

  Scenario Outline: Accept native permission
    Given I onboard using <method> with undecided OS notification permission
    When I tap "Turn on notifications" and allow the native prompt
    Then MetaMask notifications are enabled once
    And marketing notifications follow the marketing choice I made earlier
    And I advance to the questionnaire or wallet home
    And home does not present a second notification prompt
    Examples:
      | method       |
      | SRP create   |
      | SRP import   |
      | Google login |
      | Apple login  |

  Scenario Outline: Marketing was declined
    Given I declined marketing consent on the MetaMetrics step using <method>
    And OS notification permission is undecided
    When I tap "Turn on notifications" and allow the native prompt
    Then MetaMask product notifications are enabled
    And marketing consent stays off
    And both marketing push and in-app notifications stay off
    And social-login marketing consent is not sent to the auth server
    And I advance to the questionnaire or wallet home
    Examples:
      | method       |
      | SRP create   |
      | SRP import   |
      | Google login |
      | Apple login  |

  Scenario: Deny the native prompt
    Given OS notification permission is undecided
    When I tap "Turn on notifications" and deny the native prompt
    Then MetaMask in-app notifications are enabled with push registration skipped
    And marketing consent remains unchanged from my earlier choice
    And social-login marketing consent is not sent to the auth server
    And I advance to the questionnaire or wallet home
    And home does not prompt or auto-enable notifications

  Scenario: Skip then visit home
    Given the notification consent screen is visible
    When I tap "Skip for now" and finish any questionnaire
    Then no OS permission prompt appears
    And existing notification and marketing settings remain unchanged
    And home does not show the pre-prompt or fallback or auto-enable notifications
    And relaunching the app does not silently override my answer

  Scenario: Permission already granted
    Given OS notification permission is granted but MetaMask notifications are off
    When I reach the notification consent screen
    Then MetaMask notifications remain off until I choose "Turn on notifications"
    When I tap "Turn on notifications"
    Then setup completes without a new OS dialog
    And marketing consent is unchanged from my earlier choice

  Scenario: Permission previously denied and no longer promptable
    Given the OS cannot display another permission prompt
    When onboarding reaches the notification step
    Then the notification consent screen is still presented
    When I tap "Turn on notifications"
    Then the Settings prompt opens device notification settings
    And returning with permission granted enables notifications and registers push
    And returning without granting still enables MetaMask in-app notifications non-blockingly

  Scenario Outline: Ineligible configuration
    Given <configuration>
    When onboarding reaches the notification step
    Then it continues without a notification prompt or new consent
    Examples:
      | configuration                     |
      | notification build flag is off    |
      | assetsNotificationsEnabled is off |
      | basic functionality is disabled   |

  Scenario Outline: Home prompt flag combinations
    Given I answered "Turn on notifications" or Skip during onboarding
    And prePushPromptEnabled is <flag>
    When I finish onboarding and reach home
    Then neither a second prompt nor background auto-enable runs
    Examples:
      | flag |
      | on   |
      | off  |

  Scenario: Notification services are not ready
    Given authentication is still completing after vault creation
    When I reach notification consent
    Then an explicit "Turn on notifications" finishes authentication before notification setup
    And a failure shows a retry message with marketing consent unchanged
    And Skip remains available

  Scenario: Concurrent enable attempts
    Given another entry point is enabling notifications
    When onboarding attempts to enable notifications
    Then controller enable calls never overlap
    And an unsuccessful onboarding attempt can be retried

  Scenario: Setup fails after OS acceptance
    Given notification setup will fail once
    When I tap "Turn on notifications" and allow OS permission
    Then a retry message appears and marketing consent remains unchanged
    When I retry after services recover
    Then setup completes and I advance
```
