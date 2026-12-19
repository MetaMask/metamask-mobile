# Perps A/B tests

Perps A/B tests follow the shared Mobile standard.

- [A/B Testing Framework](https://consensyssoftware.atlassian.net/wiki/spaces/TL1/pages/400743989262/A+B+Testing+Framework), the Mobile and Extension framework
- [`docs/ab-testing.md`](../ab-testing.md), the source of truth for implementation, LaunchDarkly setup and analytics rules
- [`app/components/UI/Perps/abTestConfig.ts`](../../app/components/UI/Perps/abTestConfig.ts), the Perps test configuration

The Perps-local `usePerpsABTest` hook is gone. Perps uses the shared `useABTest` (TAT-3308).

## Active tests

| Flag key (Redux / `useABTest`)           | Variants               | Purpose                                                                   | Consume via                 |
| ---------------------------------------- | ---------------------- | ------------------------------------------------------------------------- | --------------------------- |
| `perpsTAT3793AbtestPerpsHomeExplore`     | `control`, `treatment` | Perps home Explore table replacing stacked market sections (TAT-3793)     | `usePerpsHomeExploreAbTest` |
| `perpsTAT4046AbtestFeeDisplayFormat`     | `control`, `treatment` | Order fee row as dollars or taker/maker percentages                       | `usePerpsFeeDisplayAbTest`  |
| `perpsTAT4267AbtestLiveTrades`           | `control`, `treatment` | Live trades tab first and default in the Social section (TAT-4267)        | `usePerpsLiveTradesAbTest`  |
| `perpsTAT3597AbtestPerpsSectionPriority` | `control`, `treatment` | Perps section above Tokens on wallet home for eligible traders (TAT-3597) | `Homepage`                  |
| `perpsTAT4876AbtestChartIndicators`      | `control`, `treatment` | Technical indicator bar on the market detail chart (TAT-4876)             | `usePerpsChartIndicators`   |

The `perpsTAT1937AbtestButtonColor`, `perpsTAT3938AbtestScreenVsBottomSheet` and `perpsTAT4021AbtestPerpsHeaderMarketList` experiments have concluded and no code reads them. Bottom sheets are the only Perps trade, close, TP/SL and margin presentation. Pro-mode Perps entry points (wallet-home section header and balance row, homepage Perps button, wallet actions sheet, trade menu, and the Lite-to-Pro switch in the mode chooser) always open the market list, on Watchlist when the watchlist feature is on and it is not empty, otherwise on All.

Code: `app/components/UI/Perps/abTestConfig.ts`; `app/components/UI/Perps/hooks/index.ts`; `app/components/Views/Homepage/abTestConfig.ts`; `app/hooks/useABTest.ts` `useABTest`

## Perps section priority (`perpsTAT3597AbtestPerpsSectionPriority`)

Places the Perps section above Tokens on wallet home for active Perps traders. Config lives in `app/components/Views/Homepage/abTestConfig.ts` because the homepage layout owns it.

### Reading the results

- The primary readout is intent to treat. `Homepage` calls `useABTest` for every assigned user on wallet home, so Experiment Viewed fires for users who are not eligible or have Perps off. They all get the control layout. Eligibility is activity-based and treatment can change it on later visits, so gating exposure on it would condition the population on an outcome.
- The eligible subgroup is a secondary cut on `perps_priority_eligible`. That property rides every `section_viewed` event, not only the Perps section's.
- Eligibility describes the person, not the selected account. `evaluateIsActivePerpsTrader` falls back to a wallet-wide recent-action timestamp when the selected account holds no positions or resting orders. Both arms are affected the same way.
- Eligibility is captured before section order is decided, through `useIsActivePerpsTrader` in `Homepage.tsx` and `PerpsPriorityEligibilityContext`. A user whose Perps data has not loaded and who has no recent Perps action stays in the control layout for that visit and is reported ineligible. This reduces treatment reach without moving users between arms. The hook refreshes on focus.

Code: `app/components/Views/Homepage/abTestConfig.ts`; `app/components/Views/Homepage/Homepage.tsx`; `app/components/Views/Homepage/hooks/useHomeViewedEvent.ts`; `app/components/UI/Perps/hooks/useIsActivePerpsTrader.ts` `evaluateIsActivePerpsTrader`; `app/components/UI/Perps/utils/perpsActivityStorage.ts`
