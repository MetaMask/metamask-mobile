# Kalshi KYC flow from Predict Home

How Predict Home turns the Kalshi KYC state into the verification card, the wallet activation card and the portfolio block, and how a tap on a card leads back to Home.

## Scope

This document covers the PredictNext side only: what Home reads, what it renders, where a tap goes, and when it reads again.

It treats these as black boxes:

- `VendorOnboardingController` (from `@metamask/kyc-controller`) and kyc-api. Predict only calls `refreshStep({ vendor: 'kalshi' })` and reads the Redux mirror at `engine.backgroundState.VendorOnboardingController.vendors.kalshi` (`step`, `status`, `reasons`).
- The KYC onboarding screens behind the `PredictNextKalshiOnboarding` route (`KYC/Kalshi/KalshiOnboarding`). Predict navigates there and gets the user back when the flow pops.
- predict-api's Kalshi onboarding routes (`/v1/venues/kalshi/onboarding/*`). Predict reads the onboarding status and asks for wallet activation.

## The pieces

| Piece                                                                                                                                                   | Role                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`PredictHome`](../views/PredictHome/PredictHome.tsx)                                                                                                   | Owns the one onboarding status read and passes it to the card. Renders the balance slot, the card and the portfolio actions.                         |
| [`GetStartedBanner`](../views/PredictHome/internal/GetStartedBanner.tsx)                                                                                | The verification card. Picks the card state, renders `HomeBannerRow`, or swaps in the wallet activation card.                                        |
| [`useKalshiBannerState`](../../KYC/Kalshi/kalshiBannerState.ts)                                                                                         | Maps the KYC `status`, `reasons` and `step` to a `KalshiBannerState`. Calls `refreshStep` on every Home focus.                                       |
| [`useHomeKalshiActivationStatus`](../walletActivation/useHomeKalshiActivationStatus.ts)                                                                 | Predict's own onboarding status read (predict-api `getStatus`). Reads on focus, and polls while KYC is `approved` and the answer is not settled.     |
| [`accountReadiness`](../accountReadiness/accountReadiness.ts)                                                                                           | Holds the last onboarding status read in a module store (outside Redux) and maps KYC + that read to `KalshiOnboardingState` and `account_readiness`. |
| [`usePredictAccountReadiness`](../accountReadiness/usePredictAccountReadiness.ts)                                                                       | Account Readiness for Home: `readiness` plus `check` (`settled`, `checking`, `failed`, `unavailable`).                                               |
| [`getHomePortfolioMode`](../views/PredictHome/internal/homePortfolioMode.ts) and [`HomeBalanceSlot`](../views/PredictHome/internal/HomeBalanceSlot.tsx) | Decide whether Home shows the balance and actions, a skeleton, "account status unavailable", or nothing (the card speaks for the account).           |
| [`KalshiWalletActivationCard`](../walletActivation/KalshiWalletActivationCard.tsx)                                                                      | Replaces the verified card while the payout wallet is not active. Opens the activation sheet.                                                        |
| [`useVerificationCardAnalytics`](../views/PredictHome/internal/useVerificationCardAnalytics.ts)                                                         | Sends `Predict Account Setup` (`prompted`, `started`, `dismissed`, `returned`) for the card.                                                         |
| [`useVenueActionGuard`](../venueRestrictions/useVenueActionGuard.tsx)                                                                                   | Wraps every card tap as the `setup` action. Where the Venue is restricted, it shows the unavailable sheet instead of the flow.                       |

## Overview

Home has two sources for the account's state. KYC says where the identity check is. Predict's own onboarding read says whether an approved user's payout wallet is active, which KYC cannot see.

```mermaid
flowchart LR
  subgraph External["Black boxes"]
    VOC["VendorOnboardingController<br/>and kyc-api"]
    PAPI["predict-api<br/>Kalshi onboarding routes"]
    KYCUI["KalshiOnboarding<br/>KYC screens"]
  end

  subgraph Stores["App state"]
    REDUX[("Redux mirror<br/>vendors.kalshi<br/>step, status, reasons")]
    REC[("Recorded onboarding read<br/>module store, per primary keyring<br/>state + read phase")]
  end

  subgraph Home["PredictHome"]
    BANNER["GetStartedBanner"]
    BSTATE["useKalshiBannerState"]
    ACT["useHomeKalshiActivationStatus"]
    READY["usePredictAccountReadiness"]
    MODE["getHomePortfolioMode"]
    SLOT["HomeBalanceSlot"]
    ACTIONS["PortfolioActions"]
    CARD["KalshiWalletActivationCard"]
  end

  BSTATE -- "refreshStep on focus" --> VOC
  VOC -. "mirrors state" .-> REDUX
  REDUX --> BSTATE
  BSTATE --> BANNER

  ACT -- "getStatus on focus and poll" --> PAPI
  REDUX -- "status = approved enables poll" --> ACT
  ACT -- "records state and phase" --> REC
  ACT -- "activationStatus" --> BANNER

  REDUX --> READY
  REC --> READY
  READY --> MODE
  MODE --> SLOT
  MODE --> ACTIONS

  BANNER -- "verified and approved" --> CARD
  CARD -- "activate, then getStatus" --> PAPI
  BANNER -- "tap: navigate" --> KYCUI
```

## What Home reads, and when

Every time Home gains focus (first open, back from the KYC flow, back from another screen):

1. `useKalshiBannerState` calls `VendorOnboardingController.refreshStep({ vendor: 'kalshi' })`. A user who finished on another device, before a reinstall, or in the flow they just left sees where they really are. A failed refresh is logged and the card keeps the last mirrored state.
2. `useVerificationCardAnalytics` joins the same `refreshStep` (kyc-api is asked once) and waits for its answer before it sends any analytics.
3. `useHomeKalshiActivationStatus` reads predict-api's onboarding status, when the Venue is Kalshi, the venue auth profile resolves, and the user is signed in and unlocked. Otherwise the read phase is `unavailable`.

Leaving Home aborts an in-flight onboarding read and resets the poll budget, so the next focus starts fresh.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Home as PredictHome
  participant Banner as GetStartedBanner
  participant VOC as VendorOnboardingController
  participant Redux as Redux mirror
  participant Act as useHomeKalshiActivationStatus
  participant Rec as Recorded onboarding read
  participant API as predict-api

  User->>Home: Home gains focus
  par KYC step
    Banner->>VOC: refreshStep(kalshi)
    VOC-->>Redux: step, status, reasons
    Redux-->>Banner: re-render with banner state
  and Onboarding status
    Act->>Rec: read phase = reading
    Act->>API: getStatus (20 s deadline, 40 s on slow cellular)
    alt answered
      API-->>Act: state
      Act->>Rec: state, read phase = idle
    else failed or timed out
      Act->>Rec: read phase = failed
      Note over Act: keeps a recorded approved or active answer
    end
  end
  Rec-->>Home: Account Readiness re-renders
  Note over Home: Leaving Home aborts the read and resets the poll budget
```

## Card states

`getKalshiBannerState` maps the KYC mirror to one of eleven card states. The step only matters when the status is `none`. Retry reasons go through `planKalshiRetry`, which collapses them to one retry screen, and `edd_required` marks a step-up.

```mermaid
flowchart TD
  S{"KYC status"}
  S -- "null or unset" --> GS["getStarted"]
  S -- "none" --> STEP{"step"}
  STEP -- "no step, mfa, terms" --> GS
  STEP -- "any other step" --> NMI["needMoreInfo"]
  S -- "retry" --> PLAN{"planKalshiRetry(reasons)"}
  PLAN -- "edd_required present" --> RSU["retryStepUp"]
  PLAN -- "one identity group" --> RI["retryIdentity"]
  PLAN -- "one selfie group" --> RS["retrySelfie"]
  PLAN -- "one details group" --> RD["retryDetails"]
  PLAN -- "no known group" --> RG["retryGeneric"]
  PLAN -- "several groups" --> RL["retryList"]
  S -- "pending" --> V["verifying"]
  S -- "rejected" --> CV["cantVerify"]
  S -- "approved" --> VER["verified"]
```

What each state renders and what a tap does:

| Card state      | Title                                  | Button      | Tap                                                       | Closable |
| --------------- | -------------------------------------- | ----------- | --------------------------------------------------------- | -------- |
| `getStarted`    | Get started in a few steps             | Get started | KYC onboarding                                            | No       |
| `needMoreInfo`  | Finish verifying your identity         | Continue    | KYC onboarding (resumes)                                  | No       |
| `retryStepUp`   | Kalshi needs to confirm it's still you | Continue    | KYC onboarding, `skipRetryScreen: true`                   | No       |
| `retryIdentity` | One more step to verify                | Continue    | KYC onboarding, `skipRetryScreen: true`                   | No       |
| `retrySelfie`   | One more step to verify                | Continue    | KYC onboarding, `skipRetryScreen: true`                   | No       |
| `retryDetails`  | Check your details                     | Continue    | KYC onboarding, `skipRetryScreen: true`                   | No       |
| `retryGeneric`  | Let's finish verifying                 | Continue    | KYC onboarding, `skipRetryScreen: true`                   | No       |
| `retryList`     | Let's fix a few things                 | Continue    | KYC onboarding, on the retry screen that names the groups | No       |
| `verifying`     | Verifying your identity                | None        | Not pressable                                             | No       |
| `cantVerify`    | Kalshi couldn't verify your identity   | None        | Not pressable. Final.                                     | No       |
| `verified`      | Identity verified                      | None        | Not pressable                                             | Yes      |

`skipRetryScreen` sends the user straight to SumSub because the card already said what to redo. The list card only counts the groups, so its tap keeps the retry screen.

Closing the `verified` card dispatches `dismissBanner('predict-kalshi-kyc-verified')` to the persisted `banners` slice. It stays closed across visits and restarts. A closed id only hides that one state, so a later state still shows.

### The verified card and wallet activation

KYC approval does not mean the user can trade. Kalshi also needs a payout wallet. While the onboarding read says `approved` (wallet not active), `GetStartedBanner` renders `KalshiWalletActivationCard` in place of the verified card:

```text
showsActivationCard =
  bannerState === 'verified'
  && useKalshiActivationSetup() is defined   // signed in, unlocked, payout mode and address known
  && activationStatus.status === 'approved'
```

The activation card has no close button and ignores a closed verified card, so it stays the way back into setup until the wallet is active.

## Tapping a card

Every tap goes through `useVenueActionGuard().guard('setup', ...)`. Where the Venue is restricted, the guard shows the unavailable sheet and sends `Predict Blocked`. Nothing else happens, and `started` is never sent.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Banner as GetStartedBanner
  participant Guard as useVenueActionGuard
  participant Analytics as useVerificationCardAnalytics
  participant Nav as Navigation
  participant KYC as KalshiOnboarding
  participant Home as PredictHome

  User->>Banner: tap card
  Banner->>Guard: guard('setup', openOnboarding)
  alt Venue restricted
    Guard-->>User: VenueUnavailableSheet
  else allowed
    Guard->>Analytics: trackStarted()
    Note over Analytics: sends started and marks the KYC trip
    alt step-up or single-group retry
      Guard->>Nav: navigate(KALSHI_ONBOARDING, skipRetryScreen: true)
    else any other pressable state
      Guard->>Nav: navigate(KALSHI_ONBOARDING)
    end
    Nav->>KYC: open KYC flow
    Note over KYC: black box: KYC screens and controller
    KYC-->>Nav: flow exits
    Nav->>Home: Home gains focus
    Home->>Home: refreshStep + onboarding read
    Analytics->>Analytics: sends returned with kyc_result
  end
```

## From KYC approval to a trade-ready account

When KYC turns `approved` while Home is focused, `pollEnabled` flips on and Home reads the onboarding status at once, then on a backoff until the answer settles.

- Poll pace matches the KYC decision wait: every 5 s for the first minute, every 15 s for the next six minutes, then every 30 s. Each step doubles on slow cellular.
- The poll runs only while Home is focused, the app is active and the network tier is not `NONE`.
- It stops on `approved`, `active` or `unavailable` (`unsupported`, `cancelled`), after 5 consecutive failures, or after 10 minutes of one focused visit. The next focus starts a new budget.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Redux as Redux mirror
  participant Act as useHomeKalshiActivationStatus
  participant API as predict-api
  participant Banner as GetStartedBanner
  participant Card as KalshiWalletActivationCard
  participant Sheet as KalshiWalletActivationSheet

  Redux-->>Act: KYC status = approved, pollEnabled
  loop until approved, active or unavailable
    Act->>API: getStatus
    API-->>Act: kyc_review, approved, active, ...
  end
  Act-->>Banner: status = approved
  Banner->>Card: render instead of verified card
  User->>Card: tap
  Card->>Card: guard('setup')
  Card->>Sheet: open
  User->>Sheet: confirm wallet
  Sheet->>API: activate(wallet, network, idempotency key)
  loop every 2 s (5 s on low-end or slow network), up to 60 s
    Sheet->>API: getStatus
  end
  API-->>Sheet: active
  Sheet->>Sheet: invalidate Kalshi portfolio queries
  User->>Sheet: close
  Sheet->>Act: confirmActive()
  Act-->>Banner: status = active, card goes away
```

The idempotency key and destination are pinned on the first `activate`. A retry reuses them. A non-retryable failure (`wallet_invalid`, `unsupported`, policy error) drops the pin, so the next attempt starts fresh.

`confirmActive` records `active` without another read. It runs as soon as activation is confirmed if the sheet is already closed, or when the user closes the sheet on its done step.

## The user journey

The card journey, as the user sees it on Home. Transitions marked "KYC" happen in the black box; Home sees them on its next focus or `refreshStep`.

```mermaid
stateDiagram-v2
  [*] --> getStarted
  getStarted --> needMoreInfo: KYC started, not finished
  getStarted --> verifying: KYC submitted
  needMoreInfo --> verifying: KYC submitted
  verifying --> retry: KYC asks for more
  retry --> verifying: KYC resubmitted
  verifying --> cantVerify: KYC rejected
  verifying --> verified: KYC approved
  verified --> activation: onboarding read = approved
  verified --> trade_ready: onboarding read = active
  activation --> trade_ready: wallet activated
  trade_ready --> retryStepUp: Kalshi re-checks the user
  retryStepUp --> verifying: KYC resubmitted
  cantVerify --> [*]

  state retry {
    [*] --> retryIdentity
    [*] --> retrySelfie
    [*] --> retryDetails
    [*] --> retryGeneric
    [*] --> retryList
  }

  note right of activation: KalshiWalletActivationCard
  note right of trade_ready: Verified card (closable) or none, balance and actions shown
```

## Account Readiness and the portfolio block

The card and the portfolio block read the same sources but answer different questions. The card follows the KYC state. Account Readiness decides whether Home shows the balance and portfolio actions.

### KYC step to onboarding state

`getKalshiOnboardingStateFromKyc` maps the KYC step (not the card state) to `KalshiOnboardingState`. KYC cannot see the payout wallet, so an approved decision needs Predict's own read to tell `approved` from `active`.

| KYC step                                                         | KYC status | Recorded onboarding read | Onboarding state |
| ---------------------------------------------------------------- | ---------- | ------------------------ | ---------------- |
| `terms`, `mfa`                                                   | any        | any                      | `none`           |
| `kalshi_email_link`, `kalshi_mfa_challenge`, `kalshi_phone_link` | any        | any                      | `link_pending`   |
| `sumsub`                                                         | any        | any                      | `kyc_pending`    |
| `decision`                                                       | `approved` | `approved` or `active`   | that state       |
| `decision`                                                       | `approved` | anything else or none    | `undefined`      |
| `decision`                                                       | `rejected` | any                      | `unsupported`    |
| `decision`                                                       | other      | any                      | `kyc_review`     |
| `error`                                                          | any        | any                      | `inconsistent`   |
| none or unknown                                                  | any        | any                      | `undefined`      |

### Onboarding state to readiness

| Onboarding state                                        | `account_readiness` |
| ------------------------------------------------------- | ------------------- |
| `none`, `cancelled`                                     | `setup_required`    |
| `link_pending`, `kyc_pending`, `kyc_review`, `approved` | `setup_in_progress` |
| `active`                                                | `ready`             |
| `inconsistent`, `undefined`                             | `unknown`           |
| `unsupported`, anything else                            | `ineligible`        |

`check` is `settled` except when readiness is `unknown` because KYC approved and the onboarding read has not said which state. Then it follows the read phase: `checking` while reading or before the first answer, `failed` after a failed read, `unavailable` when the read cannot run.

### Readiness to portfolio block

```mermaid
flowchart TD
  A{"readiness = ready<br/>or the account holds funds?"}
  A -- yes --> READY["ready<br/>balance + PortfolioActions"]
  A -- no --> B{"readiness = ineligible?"}
  B -- yes --> INEL["ineligible<br/>nothing; the card speaks"]
  B -- no --> C{"check"}
  C -- checking --> CHK["checking<br/>balance skeleton"]
  C -- "failed or unavailable" --> FAIL["check_failed<br/>AccountStatusUnavailable"]
  C -- settled --> SETUP["setup<br/>nothing; the card speaks"]
```

Money wins over readiness: an account whose Portfolio Summary holds any value is `ready`, so a wrong KYC or onboarding answer never hides funds. A regional block replaces the balance slot whatever the mode.

`AccountStatusUnavailable` offers Retry only after a failed read and while online. Retry calls the same `refresh()` the focus read uses.

## Analytics

`useVerificationCardAnalytics` sends `Predict Account Setup` with `trigger_action: 'get_started_banner'` and the visit's `kyc_flow_id`. It waits until kyc-api has answered this focus and Redux matches the controller, so `banner_state`, `kyc_result` and `account_readiness` come from the same step.

| `status`    | When                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `prompted`  | Once per card state per visit, while the card is shown.                                                                              |
| `started`   | The user tapped a pressable card and the guard allowed it.                                                                           |
| `dismissed` | The user closed the verified card.                                                                                                   |
| `returned`  | Once, on the first settled focus after the user comes back from the KYC flow. Carries the trip's own `kyc_flow_id` and `kyc_result`. |

`banner_state` collapses the five retry screens to `need_more_info` and the step-up to `step_up` (see `PREDICT_BANNER_STATE` in [`analytics/accountSetup.ts`](../analytics/accountSetup.ts)). The activation card is not tracked here.

## Invariants

- Home owns the one onboarding status read. Account Readiness and the activation card only read what it recorded.
- The recorded read is keyed by the primary keyring id. KYC follows the primary Secret Recovery Phrase, so switching accounts keeps it, and a wallet reset or a different phrase starts over.
- A refresh keeps a settled status while it is in flight. Dropping `approved` to `loading` would unmount the activation card and lose its pinned idempotency key.
- A transient read failure keeps the last recorded `approved` or `active` answer.
- Entering Home never opens the activation sheet or the KYC flow. Only a card tap does.
- No KYC values, OTPs or tokens enter Redux from Predict, logs, analytics or fixtures. Predict reads only `step`, `status` and `reasons`.
