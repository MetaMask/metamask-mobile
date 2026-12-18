# PredictNext glossary

PredictNext is the prediction-markets context in MetaMask Mobile. This file defines the canonical product language for people, venues, events, markets, outcomes, orders, positions, funding, and settlement.

## People and accounts

**Predict User.** The person using Predict. One Predict User may control multiple MetaMask wallet accounts and still remain one person for venues with person-level identity and verification.
_Avoid:_ Address, wallet, account, owner.

**Funding Wallet.** The MetaMask wallet account selected to authorize or receive wallet-side Deposits and Withdraws. It is execution context, not proof of the Predict User's identity.
_Avoid:_ User, Venue Account, Predict account.

**Venue Account.** The venue-side account holding a Predict User's Orders, Positions, and Balance. It may be person-scoped, as with a Kalshi ISV sub-account, or wallet-scoped, as with some Polymarket models.
_Avoid:_ Provider account, Predict address, account.

**Venue Session.** Internal authentication, eligibility, readiness, and Venue Account context for one Predict User at one Venue. It is operational context, not product state.
_Avoid:_ Auth cache, API key, session object passed through product modules.

**Predict Client.** The session-bound handle for account-scoped operations at one Venue for one Predict User. Public market discovery does not require one.
_Avoid:_ Provider, raw venue client, public market-data client.

**Account Readiness.** Whether a Predict User can trade through a Venue Account at a Venue. It covers setup, eligibility, verification, and venue availability, and is distinct from Balance and Venue Status.
_Avoid:_ Account state, wallet status, setup flags, portfolio-derived readiness.

**Account Setup.** The resumable workflow that moves an unready Predict User to a trade-ready Venue Account.
_Avoid:_ Readiness, portfolio setup.

**Proxy Wallet.** A smart contract wallet created for a Venue to hold user funds and execute Orders.
_Avoid:_ Venue Account, sub-wallet.

## Core data model

**Feed.** A product-owned, ordered selection of Events for navigation, such as a Category, curated collection, or supported filter combination.
_Avoid:_ Venue series, raw Event query, client-side category.

**Feed Screen.** A navigation screen presenting one or more related Feeds. Each selectable tab identifies one Feed, and the first tab is the default.
_Avoid:_ Feed, Competition screen, backend Feed hierarchy.

**Event.** A grouping of one or more related binary Markets with one parent Venue Event, such as "2026 NBA Finals" or "Will ETH hit $5k?". An immutable Game detail read may append validated Markets from sibling Venue Events while keeping the requested Event as its parent.
_Avoid:_ Market, PredictMarket, synthetic parent Event, client-side Event join.

**Event Screen.** A screen presenting one immutable Event identified by its Venue and Event IDs. It never rotates to another Event in the same Series.
_Avoid:_ Event Detail, Event Details Screen.

**Market.** A single binary question within an Event, resolved as Yes or No, such as "Lakers to win Game 7".
_Avoid:_ Outcome, PredictOutcome, condition.

**Market Group.** Optional backend-owned metadata on a Market telling the Event Screen how to group related Markets. Mobile never derives group values from display text or identifiers.
_Avoid:_ Client-created group, parsed line, local display order.

**Outcome.** One side of a binary Market representing a tradeable position, usually Yes or No with an optional custom label. Each Market has exactly two Outcomes.
_Avoid:_ OutcomeToken, token, share.

**Category.** An Event's optional primary MetaMask product classification, such as Sports, Crypto, or Politics. Subjects like Trump are Topics, not peer Categories.
_Avoid:_ Tag, Topic, Venue category array.

**Series.** An optional Venue-backed grouping of related Events, either a Collection Series or a Rolling Series. Predict never invents a singleton Series.
_Avoid:_ Feed, Category, synthetic singleton Series.

**Collection Series.** A Series whose Events are independently current or browsable, such as NFL Games.
_Avoid:_ Current Event Series.

**Rolling Series.** A Series for which Predict follows one backend-selected current Event at a time, such as 15-minute Bitcoin up-or-down Events.
_Avoid:_ Current Event wrapper, rotating Event identity.

**Market Lifecycle.** A Market's progression through `initialized`, `active`, `inactive`, `closed`, `determined`, `disputed`, `amended`, and `finalized`.
_Avoid:_ Simplified browse status, Event status.

**Position.** A Predict User's holdings in one Outcome, measured in shares.
_Avoid:_ Bet, wager, stake.

**Share.** One unit of a binary Market Position, priced between $0 and $1 and paying $1 if its Outcome wins. User-facing copy always says shares, never contracts. Code, API fields, and backend schemas may keep `contracts` where they map to the wire contract.
_Avoid:_ Contract (in user-facing copy).

**Order.** A request to buy or sell Outcome shares at a specified price.
_Avoid:_ Trade, transaction.

## Order lifecycle

**Order Action.** The direction of an Order, `buy` or `sell`. Buy opens or extends a Position; sell reduces or closes one. Every Order has one Action independent of its Outcome side.
_Avoid:_ Side, direction, transaction type.

**Active Order.** An Order moving through the app placement pipeline (preview, optional funding, placement, and confirmation).
_Avoid:_ Pending order, in-flight order.

**Immediate Order.** An Order that must execute immediately under its time-in-force rule and never rests on the Venue order book, such as fill-or-kill or immediate-or-cancel Orders.
_Avoid:_ Market order when the Venue receives a priced order.

**Resting Order.** An accepted Order that can remain open on the Venue order book until filled, cancelled, or expired.
_Avoid:_ Active Order.

**Order Preview.** A short-lived, venue-bound quote of an Order's estimated execution values before placement, carrying an expiry after which it cannot be trusted. For a buy it estimates cost, fees, and potential return; for a sell it estimates shares offered, Proceeds, and Net Proceeds.
_Avoid:_ Unbound estimate, mutable order payload.

**Total Debit.** The total settlement-currency amount expected to be charged to a Venue Account for a buy Order, equal to the Order amount plus the estimated Fee.
_Avoid:_ Order total, total cost, spend.

**Proceeds.** The gross settlement-currency amount a sell Order receives for sold shares before fees.
_Avoid:_ Payout, total credit, spend.

**Net Proceeds.** A sell Order's Proceeds minus its Fee, which is the amount credited to a Venue Account.
_Avoid:_ Proceeds without qualifier, take-home amount.

**Fee.** The estimated charge for executing an Order, added on top of the Order amount to produce the Total Debit. The backend owns and reports all Fee components; mobile never calculates them.
_Avoid:_ Kalshi fee as the total Fee, gas.

**Commit.** The user-approved submission of one Order Preview for execution. Commit sends only the Preview's opaque reference and signed payload so quoted Market, Outcome, spend, quantity, and price cannot change at commit time.
_Avoid:_ New order request, order-details echo, re-quote at submit time.

**Order Receipt.** The canonical result returned after a Venue accepts, rejects, or fills a submitted Order, including venue order ID, status, spent and received amounts, and transaction hashes when applicable. Receipt statuses are `pending`, `submitted`, `filled`, `partially_filled`, `not_filled`, `rejected`, `reconciliation_required`, and `needs_manual_review`. `pending`, `submitted`, and `reconciliation_required` are in-progress statuses observed by reading the operation's receipt.
_Avoid:_ Order Result, raw venue response.

**Reconciliation.** Resolving an ambiguous Order submission by reading the durable Venue Operation or Venue Order. Reconciliation observes the outcome and never places a second Order.
_Avoid:_ Retry, resubmit, duplicate order.

**Fill.** Execution of some or all of an Order against another order. A Fill carries an Outcome side and never claims whether the Predict User bought or sold, because buying Yes and selling No produce the same exposure.
_Avoid:_ Order when referring to execution, Bought/Sold as Fill attributes.

**Trade.** The executed part of one Order, aggregating its Fills with the authoritative Order Action from the backend's Order records. An Order with no Fills produces no Trade.
_Avoid:_ Fill when direction matters, Order creation record, Transaction.

**Cash Out.** Selling an existing Position before Market resolution with an Immediate sell Order, reducing or closing the Position.
_Avoid:_ Sell, exit, withdraw.

**Claim.** Collecting winnings from a resolved Market where the Venue requires explicit redemption. Venues that settle automatically produce Settlement activity instead.
_Avoid:_ Redeem, collect.

**Settlement.** A payout or portfolio adjustment produced when a Venue finalizes a resolved Market, either automatically (Kalshi) or after a Claim (Polymarket).
_Avoid:_ Claim when no user action is required, payout without context.

**Activity.** The ordered, paginated projection of a Predict User's Trades and Settlements at one Venue. Order creation records and funding records never appear in Activity. The Portfolio screen labels it "History", which is a display label rather than a domain term.
_Avoid:_ History as a domain term, Transactions.

## Financial terms

**Deposit.** Transferring settlement currency from a Funding Wallet into a Venue Account.
_Avoid:_ Fund, top up.

**Withdraw.** Transferring settlement currency from a Venue Account to a Funding Wallet.
_Avoid:_ Cash out.

**Funding Plan.** A short-lived, venue-produced plan prepared before a Predict User confirms a Deposit, Withdraw, or Claim, carrying a stable Venue Operation reference. Preparing a Funding Plan never moves funds.
_Avoid:_ TransactionBatch as a product term, tx builder, completed transfer.

**Client Operation ID.** A UUID v4 generated once per Deposit before signing. The device signs it as the idempotency key so retries return the existing Deposit instead of creating a second address.
_Avoid:_ request ID, nonce.

**Next Step.** The backend-stated next action for a Deposit from a closed union (`sign_request`, `wallet_transfer`, `wait`, `done`, `review`). Mobile stops on any unknown step and never runs generic signing or transaction steps.
_Avoid:_ action, instruction.

**Venue Operation.** A durable Venue-side reference for a write such as a Deposit, Withdraw, or Order, enabling observation or reconciliation across restarts.
_Avoid:_ UI request, transient loading state.

**Balance.** A Predict User's available settlement-currency amount in a Venue Account ready for placing Orders.
_Avoid:_ Funds, wallet balance, raw token amount.

**Displayed Probability.** A Venue-provided probability or mark shown as odds for an Outcome, such as a midpoint or last trade. It never substitutes for executable Ask Price or Bid Price.
_Avoid:_ Ask Price, buy quote, guaranteed execution price.

**Ask Price.** The lowest available per-share price to buy an Outcome in settlement currency. Missing means no current buy quote, never zero.
_Avoid:_ Price, buy price, Yes ask.

**Bid Price.** The highest available per-share price to sell an Outcome in settlement currency. Missing means no current sell quote, never zero.
_Avoid:_ Price, sell price, Yes bid.

**Volume.** Total shares traded on a Market or Event across all users, sourced from Kalshi `volume_fp` on both REST and streamed quotes. Settlement-currency value traded is Dollar Volume, a separate backend field not served to mobile.
_Avoid:_ Liquidity, Dollar Volume.

**24-Hour Volume.** Shares traded on a Market or Event during the trailing 24 hours at the backend observation time.
_Avoid:_ Daily Volume, total Volume.

**Liquidity.** The depth of available orders in a Market order book. Higher liquidity means less price slippage.
_Avoid:_ Volume.

**Reference Price.** A baseline asset price used to display or resolve an up/down Market, such as the starting BTC price for a crypto window.
_Avoid:_ Target price, strike price.

**Live Update.** A real-time change from a Venue refreshing visible Events, Markets, Outcomes, prices, Orders, or Positions.
_Avoid:_ WebSocket message, overlay.

**Service Event.** An internal PredictNext message emitted for observation, such as analytics or diagnostics. Always include the qualifier so it is not confused with a prediction-market Event.
_Avoid:_ Event without qualifier, UI event, overlay.

## Sports terms

**Sport.** A product classification for one kind of athletic competition, such as American football.
_Avoid:_ Sports Category, Venue sport label.

**Competition.** A league or tournament within a Sport, such as the NFL or college football.
_Avoid:_ League when the contest is a tournament, Venue competition label.

**Game.** A sports contest carried as optional metadata on an Event, with status, score, period, clock, and home and away Teams. Game status and Market Lifecycle are independent and never derived from each other.
_Avoid:_ Match, fixture, raw sports payload.

**Team.** The home or away participant in a Game, with canonical display metadata (name, abbreviation, logo, color).
_Avoid:_ Team DTO, venue team.

**Game Selection.** An Outcome's authoritative association with the home Team, away Team, or draw. It complements the Outcome's Yes or No side and is never inferred from display text.
_Avoid:_ Team side, parsed Outcome label.

## Venue terms

**Venue.** An external prediction market where Predict Users browse Events, place Orders, and manage Positions, such as Polymarket or Kalshi.
_Avoid:_ Provider, platform, exchange, source.

**Venue Capability.** A product capability supported by a Venue, such as Account Setup, Deposits, Withdrawals, Claims, Resting Orders, live prices, or order books. Protocol mechanics such as proxy wallets and signing schemes are not capabilities.
_Avoid:_ Provider feature.

**Venue Status.** A dynamic availability projection for a Venue (`available`, `degraded`, `unavailable`), distinct from static Venue Capabilities and Account Readiness.
_Avoid:_ Capability, feature flag.

**Venue Restriction.** A Venue catalog's allow or deny rule for a country, optionally one region of it and, for deny rules, some Event Categories. Restrictions decide where Buy, Deposit and Account Setup are offered; Cash Out, Claim and Withdraw are never restricted.
_Avoid:_ Geoblock list, eligibility, Venue Status.

**Active Venue.** The single Venue currently shown by Predict, resolved from rollout config, a valid Venue Selection Preference, geolocation, and fallback history. See [`docs/active-venue.md`](./docs/active-venue.md).
_Avoid:_ Provider, selected provider, current market source.

**Venue Selection Preference.** A Predict User's explicit choice of Active Venue. It overrides geolocation only while that Venue is rolled out and venue selection is enabled, and never overrides eligibility or availability.
_Avoid:_ Provider toggle, eligibility, Venue Status.

**Remote Venue Adapter.** A mobile adapter translating canonical Predict calls to the MetaMask Predict backend while mobile keeps user intent, confirmation, and signing.
_Avoid:_ New Venue, backend provider, opaque proxy.

## Flagged ambiguities

- "user" can mean a person or a wallet address. Use Predict User for the person and Funding Wallet for the wallet account.
- "account" is overloaded. Use Venue Account for venue holdings, Funding Wallet for wallet execution, Account Readiness for trading readiness, and Proxy Wallet for a venue smart contract wallet.
- "contract" is Kalshi's word for a Market and the code's word for a position unit (`contracts` fields). Users read Share; never show "contract" for a position unit.
- "market" meant an Event in the legacy codebase. In PredictNext, Market means one binary question inside an Event.
- "outcome" meant a Market in the legacy codebase. In PredictNext, Outcome means one side of a Market.
- "cash out" can mean Withdraw or selling a Position. Use Withdraw for funds leaving a Venue Account and Cash Out for selling a Position.
- "balance" is ambiguous. Use Balance for funds in a Venue Account and wallet balance for funds in a Funding Wallet.
- "provider" is legacy language. Use Venue for the external market, Predict Client for an account-scoped handle, and Venue Adapter for protocol translation.
- "target price" is legacy UI language for a crypto up/down Reference Price.
- "event" is overloaded. Use Event for a grouping of Markets and Service Event for an internal observation message.
- "pending order" is ambiguous. Use Active Order for app workflow state and Resting Order for accepted order-book state.
- "selected provider" mixes product choice with legacy language. Use Active Venue for the rendered Venue and Venue Selection Preference for an explicit settings choice.

## Venue terminology mapping

| Canonical term | Polymarket term                            | Kalshi term                                         |
| :------------- | :----------------------------------------- | :-------------------------------------------------- |
| Predict User   | Wallet owner / user                        | Kalshi member, one real person                      |
| Funding Wallet | Owner wallet                               | User-controlled payout/deposit wallet               |
| Venue Account  | Safe / deposit wallet                      | MetaMask ISV sub-account                            |
| Feed           | Product-owned projection                   | Product-owned projection                            |
| Event          | Event                                      | Event                                               |
| Category       | Product mapping from category/tags         | Product mapping, usually from Series metadata       |
| Series         | Optional selected Series                   | Series                                              |
| Market         | Market / Condition                         | Market / Contract                                   |
| Outcome        | Outcome token                              | Yes/No side                                         |
| Position       | Position                                   | Position                                            |
| Order          | Order                                      | Order                                               |
| Fill           | Fill                                       | Fill                                                |
| Venue          | Polymarket                                 | Kalshi                                              |
| Venue Session  | CLOB credential + account context          | MetaMask backend session + Kalshi account context   |
| Account Setup  | Wallet/deposit-wallet setup                | ISV KYC or existing-user linking                    |
| Funding Plan   | Wallet transaction or bridge/on-chain flow | One-time deposit transfer or API withdrawal preview |
| Settlement     | Manual Claim may be required               | Automatic exchange Settlement                       |
