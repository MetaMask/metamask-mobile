[Mobile] Activity: show which exchange every trade, position and order is on

Demo: Activity rows show the exchange logo, and details open that exchange's explorer. Positions and orders on Perps home, in Pro, and on wallet home and token pages show the badge, and Pro's tabs list rows from both exchanges.

Merged on Nov 30, 2026: the Pro Positions and Orders rows moved here from TAT-4422. They use the same badge and the same per-exchange data as the rest of this ticket. TAT-4422 keeps only close-all and cancel-all per exchange, which wait on core's Lighter batch actions (TAT-4399).

Size: M–L (technical surface, not time).

Nov 18, 2026: the provider-aware explorer links moved here from TAT-4402, which was split. This ticket adds the provider to each row, so the explorer helper has a caller here.

Blockers updated Nov 30, 2026: the design gaps (TAT-4410) and per-exchange data (TAT-4407) are done. TAT-4392 was canceled; its work landed in TAT-4407. Only the provider badge (TAT-4386, in testing) is left.

Updated Dec 4, 2026: added the activity frames from the Ready for dev page, the activity screen scope and AC10–AC15 below. The Core history gaps (funding exchange tag, ledger from every exchange, partial failures, aggregateByTime on Lighter) are in TAT-4912, which now blocks this ticket.

What to build
Every row that can come from either venue names its provider:

The perps activity list: trades, orders, funding, deposits and withdrawals, each with the provider logo.

Transaction details: the provider name and the right explorer link for that venue.

Perps home positions and orders (the badge is in Review 5's home frames).

Pro's Positions and Orders tabs (from TAT-4422): rows from every provider with the badge, and tab counts that total every provider. Closing or cancelling a single row goes to that row's provider.

Wallet home and spot token detail positions, which are in V1 per the decision below.

Positions are never merged across venues.

Explorer links. The controller's getBlockExplorerUrl takes no provider, and in aggregated mode it always falls back to Hyperliquid. PerpsTransaction (types/transactionHistory.ts) still has no providerId on main as of Nov 30. Add it from the per-exchange account data (TAT-4407). Make hooks/usePerpsBlockExplorerUrl.ts take the row's provider, with a base URL per provider and Hyperliquid as the default for existing callers.

Activity screens
List: one list mixing both exchanges, grouped by date (newest first). Each row shows the market icon with the exchange badge, the action (for example "Opened long", "Closed long - liquidated"), the size and the amount.

Filters: the "Perps" and "Trades" dropdowns at the top of the list, as in the list frame.

"Aggregated" chip: see the open question below. Don't ship it until Design defines it.

Detail screens, per the Funding Fee, Open Position and Closed Position frames: a "Trade on" row with the exchange logo and name, status, date, and the type's own fields (funding: rate and funding fee; open: filled % and fee; close: close price, total fees and Net P&L). "View on block explorer" opens that exchange's explorer, and closed positions also have "Trade again", which opens the market on the same exchange.

Empty state: when neither exchange has activity for the selected filters. Needs a Design frame; none exists yet.

Error row: when one exchange's history fails to load, the list keeps the other exchange's rows and shows an error row for the failed one, never an empty list that reads as "no activity". Needs the partial-failure signal from TAT-4912.

Figma
Home positions with badges: Perps Lite / Main - Auto HL

Pro: exchange on each position and order row

Wallet home and token page: Lighter positions with the exchange badge (TAT-4410 handoff)

Activity (Ready for dev page, "BALANCE & ACTIVITY"): Perps Activity / Default (list), Funding Fee, Open Position, Closed Position

Repos
metamask-mobile: the perps activity and transaction detail views, PerpsPositionCard, PerpsCard, PerpsProMarketView and its positions and orders panels, hooks/usePerpsBlockExplorerUrl.ts, types/transactionHistory.ts. Fills, orders and positions tagged with their provider come from TAT-4407.

Pre-conditions: Presets "both venues funded" and "only one venue funded" (TAT-4387); positions and open orders on both venues; Lite and Pro mode.

Acceptance criteria

AC1 [state] PerpsTransaction carries the row's provider for trades, orders, funding, deposits and withdrawals.

AC2 [visual] Every activity row shows the provider logo, and its detail view names the provider.

AC3 [mixed] Explorer links open the right explorer for the row's provider; Hyperliquid links are unchanged.

AC4 [visual] Perps home positions and orders show the provider badge.

AC5 [visual] Wallet home and token detail show Lighter positions with the provider badge, per the decision below.

AC6 [visual] Pro's Positions and Orders tabs show rows from every provider with the badge, and the counts are totals across providers.

AC7 [state] Closing or cancelling a single row, in Lite or Pro, routes to that row's provider.

AC8 [mixed] With Lighter disabled by flag, the badge isn't shown on Hyperliquid-only data, and Pro behaves as today except that open Lighter positions follow close-only (TAT-4394).

AC9 [state] View tests cover a mixed-provider activity list and Pro tabs with both venues (TAT-4387 presets).

AC10 [visual] The activity list mixes both exchanges, grouped by date, and each row shows the exchange badge (list frame).

AC11 [mixed] The Perps and Trades filters narrow the list across both exchanges.

AC12 [visual] Funding, open position and closed position details match their frames: a "Trade on" row naming the exchange, status, date, fee, close price and Net P&L where shown, "View on block explorer" for that exchange, and "Trade again" on closed positions opening the same exchange.

AC13 [visual] With no activity for the selected filters, the empty state from Design shows.

AC14 [mixed] If one exchange's history fails, the other exchange's rows still show and an error row names the failed exchange.

AC15 [state] The "Aggregated" chip ships only once the open question is answered, and Lighter rows are never dropped when it is on.
Blocked by
TAT-4386 (provider badge), in testing

TAT-4912 (Core: Lighter activity history in the aggregated provider: funding exchange tag, ledger from every exchange, partial failures, aggregateByTime on Lighter, funding explorer target)

Done: TAT-4410 (design), TAT-4407 (provider-tagged account data). Related: TAT-4422 (close-all and cancel-all per exchange, builds on these rows).

Decisions
Decided on Nov 3, 2026. If an owner overrules one, update it here.

Wallet home and spot token detail. The epic lists Lighter positions there; the scope doc doesn't. Decided: show them in V1 with the provider badge, since hiding them breaks the venue-scoped promise. It widens the scope doc, and the frames come from TAT-4410. Owner: PM.

Open question
What does "Aggregated" mean? Design needs to define the chip on the activity list: merge fills by time (like the Web Terminal's aggregate toggle, TAT-4469), or combine both exchanges in one list. Note that Core's Lighter getOrderFills throws on aggregateByTime today, and the aggregated provider would drop Lighter's fills silently; TAT-4912 fixes that. Owner: Design, with PM.

Out of scope
Lighter deposit and withdrawal transaction types in the activity lists and transaction details (perpsLighterDeposit, perpsLighterDepositAndOrder, perpsLighterWithdraw): handled by CONF-2295 / metamask-mobile #41291.
