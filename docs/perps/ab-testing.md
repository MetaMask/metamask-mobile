# Perps A/B tests

Perps A/B tests follow the shared Mobile standard.

- [A/B Testing Framework](https://consensyssoftware.atlassian.net/wiki/spaces/TL1/pages/400743989262/A+B+Testing+Framework), the Mobile and Extension framework
- [`docs/ab-testing.md`](../ab-testing.md), the source of truth for implementation, LaunchDarkly setup and analytics rules
- [`app/components/UI/Perps/abTestConfig.ts`](../../app/components/UI/Perps/abTestConfig.ts), the Perps test configuration

The Perps-local `usePerpsABTest` hook is gone. Perps uses the shared `useABTest` (TAT-3308).

## Active tests

| Flag key (Redux / `useABTest`)            | Variants               | Purpose                                                                            | Consume via                     |
| ----------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------- | ------------------------------- |
| `perpsTAT3793AbtestPerpsHomeExplore`      | `control`, `treatment` | Perps home Explore table replacing stacked market sections (TAT-3793)              | `usePerpsHomeExploreAbTest`     |
| `perpsTAT4046AbtestFeeDisplayFormat`      | `control`, `treatment` | Order fee row as dollars or taker/maker percentages                                | `usePerpsFeeDisplayAbTest`      |
| `perpsTAT4267AbtestLiveTrades`            | `control`, `treatment` | Live trades tab first and default in the Social section (TAT-4267)                 | `usePerpsLiveTradesAbTest`      |
| `perpsTAT4021AbtestPerpsHeaderMarketList` | `control`, `treatment` | Pro entry points open the market list instead of the last-viewed market (TAT-4021) | `usePerpsHeaderEntryNavigation` |
| `perpsTAT3597AbtestPerpsSectionPriority`  | `control`, `treatment` | Perps section above Tokens on wallet home for eligible traders (TAT-3597)          | `Homepage`                      |
| `perpsTAT4876AbtestChartIndicators`       | `control`, `treatment` | Technical indicator bar on the market detail chart (TAT-4876)                      | `usePerpsChartIndicators`       |

The `perpsTAT1937AbtestButtonColor` and `perpsTAT3938AbtestScreenVsBottomSheet` experiments have concluded and no code reads them. Bottom sheets are the only Perps trade, close, TP/SL and margin presentation.

Code: `app/components/UI/Perps/abTestConfig.ts`; `app/components/UI/Perps/hooks/index.ts`; `app/components/Views/Homepage/abTestConfig.ts`; `app/hooks/useABTest.ts` `useABTest`

## Pro entry market list (`perpsTAT4021AbtestPerpsHeaderMarketList`)

In treatment, these Pro-mode entries open the market list:

- the wallet-home Perps section header, balance-breakdown row and homepage Perps button
- the wallet actions sheet and the trade menu
- the Lite-to-Pro switch in the mode chooser

The list starts on Watchlist when the watchlist feature is on and the watchlist is not empty, otherwise on All. Control keeps the last-viewed market, or BTC.

Exposure works as follows.

- The hook always reads the assignment.
- `trackExposure` defaults to Pro-mode eligibility, so Lite users are not enrolled and keep their navigation.
- For Pro users, Experiment Viewed fires when an entry component mounts, not on tap. That covers the Perps section, balance breakdown, homepage Perps button, wallet actions sheet and trade menu.
- The mode chooser passes `trackExposure` as state that starts `false`, and arms it only after the user commits to Pro.

Deeplinks, discovery pills, position/order cards and the market-details switcher stay out of scope and use `getPerpsHomeNavigationTarget`. Missing or invalid flags fall back to control. `PERPS_UI_INTERACTION`, `PERPS_SCREEN_VIEWED` and `PERPS_TRADE_TRANSACTION` are enriched only when `perps_mode` is `pro`.

Code: `app/components/UI/Perps/hooks/usePerpsHeaderEntryNavigation.ts` `usePerpsHeaderEntryNavigation`, `getProSwitchTarget`; `app/components/UI/Perps/abTestConfig.ts` `PERPS_HEADER_AB_TEST_ANALYTICS_MAPPING`; `app/components/Views/Homepage/Sections/Perpetuals/hooks/usePerpsNavigationHandlers.ts`; `app/components/Views/Homepage/components/HomepageActionButtonsGrid/buttons/PerpsButton.tsx`; `app/components/Views/WalletActions/WalletActions.tsx`; `app/components/Views/TradeWalletActions/TradeWalletActions.tsx`; `app/components/UI/Perps/Views/PerpsModeSelectionView/PerpsModeSelectionView.tsx`

## Perps section priority (`perpsTAT3597AbtestPerpsSectionPriority`)

Places the Perps section above Tokens on wallet home for active Perps traders. Config lives in `app/components/Views/Homepage/abTestConfig.ts` because the homepage layout owns it.

### Reading the results

- The primary readout is intent to treat. `Homepage` calls `useABTest` for every assigned user on wallet home, so Experiment Viewed fires for users who are not eligible or have Perps off. They all get the control layout. Eligibility is activity-based and treatment can change it on later visits, so gating exposure on it would condition the population on an outcome.
- The eligible subgroup is a secondary cut on `perps_priority_eligible`. That property rides every `section_viewed` event, not only the Perps section's.
- Eligibility describes the person, not the selected account. `evaluateIsActivePerpsTrader` falls back to a wallet-wide recent-action timestamp when the selected account holds no positions or resting orders. Both arms are affected the same way.
- Eligibility is captured before section order is decided, through `useIsActivePerpsTrader` in `Homepage.tsx` and `PerpsPriorityEligibilityContext`. A user whose Perps data has not loaded and who has no recent Perps action stays in the control layout for that visit and is reported ineligible. This reduces treatment reach without moving users between arms. The hook refreshes on focus.

Code: `app/components/Views/Homepage/abTestConfig.ts`; `app/components/Views/Homepage/Homepage.tsx`; `app/components/Views/Homepage/hooks/useHomeViewedEvent.ts`; `app/components/UI/Perps/hooks/useIsActivePerpsTrader.ts` `evaluateIsActivePerpsTrader`; `app/components/UI/Perps/utils/perpsActivityStorage.ts`
