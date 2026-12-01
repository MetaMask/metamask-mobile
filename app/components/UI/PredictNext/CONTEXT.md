# PredictNext Context

PredictNext is the prediction-markets context in MetaMask Mobile. This glossary defines the canonical product language used for people, venues, events, markets, outcomes, orders, positions, funding, and settlement.

## Language

### People and Accounts

**Predict User**:
The person using Predict. A Predict User may use more than one MetaMask wallet account, but is still one person for venues that use person-level identity and verification.
_Avoid_: Address, wallet, account, owner

**Funding Wallet**:
The MetaMask wallet account selected to authorize or receive wallet-side Deposits and Withdraws. A Funding Wallet is execution context, not proof of the Predict User's identity.
_Avoid_: User, Venue Account, Predict account

**Venue Account**:
The venue-side account through which a Predict User's Orders, Positions, and Balance are represented. A Venue Account may be person-scoped, as with a Kalshi ISV sub-account, or wallet-scoped, as with some Polymarket account models.
_Avoid_: Provider account, Predict address, account

**Venue Session**:
Internal authentication, eligibility, readiness, and Venue Account context for one Predict User at one Venue. A Venue Session may also carry Funding Wallet context when the Venue is wallet-scoped. It is operational context, not product state.
_Avoid_: Auth cache, API key, session object passed through product modules

**Predict Client**:
The session-bound handle product modules use to perform account-scoped operations at one Venue for one Predict User. Public market discovery does not require a Predict Client. The handle exposes only the capability modules supported by the Venue.
_Avoid_: Provider, raw venue client, public market-data client

**Account Readiness**:
Whether a Predict User can trade through a Venue Account at a Venue. Readiness includes setup, eligibility, verification, and venue availability. For wallet-scoped venues it may also depend on the selected Funding Wallet. Readiness is a projection, not the onboarding workflow itself.
_Avoid_: Account state, wallet status, setup flags, portfolio-derived readiness

**Account Setup**:
The resumable workflow that turns an unready Predict User into a trade-ready Venue Account. For Kalshi this includes create or link user, email or phone verification, profile collection, KYC, and ISV sub-account creation. For Polymarket it may include wallet or deposit-wallet setup.
_Avoid_: Readiness, portfolio setup

**Proxy Wallet**:
A smart contract wallet created for a Venue to hold user funds and execute Orders.
_Avoid_: Venue Account, sub-wallet

### Core Data Model

**Feed**:
A product-owned, ordered selection of Events for a navigation surface. A Feed may represent a Category, curated collection, or supported filter combination.
_Avoid_: Venue series, raw Event query, client-side category

**Feed Screen**:
A product navigation surface that presents one or more related Feeds. Each selectable tab on a Feed Screen identifies one Feed; the first tab is the default when no tab is requested.
_Avoid_: Feed, Competition screen, backend Feed hierarchy

**Event**:
A grouping of one or more related binary Markets with one parent Venue Event, such as "2026 NBA Finals" or "Will ETH hit $5k?". An immutable Game detail read may append validated Markets from authoritative sibling Venue Events while retaining the requested Event as its parent. An Event may have one Category and one Series.
_Avoid_: Market, PredictMarket, synthetic parent Event, client-side Event join

**Event Screen**:
A product navigation surface that presents one immutable Event identified by its Venue and Event identities.
_Avoid_: Event Detail, Event Details Screen

**Market**:
A single binary question within an Event, resolved as Yes or No, such as "Lakers to win Game 7".
_Avoid_: Outcome, PredictOutcome, condition

**Market Group**:
Optional backend-owned metadata on a Market that tells the Event Screen how related Markets can be presented together. The backend supplies the key, group type, Market type, option, and display order. Mobile never derives these values from display text or identifiers.
_Avoid_: Client-created group, parsed line, local display order

**Outcome**:
One side of a binary Market, representing a tradeable position, usually labeled Yes or No but sometimes using a custom label. An Outcome may have a Game Selection when it authoritatively represents the home Team, away Team, or draw.
_Avoid_: OutcomeToken, token, share

**Category**:
An Event's primary MetaMask product classification, such as Sports, Crypto, or Politics. Subjects such as Trump are Topics, not peer Categories.
_Avoid_: Tag, Topic, Venue category array

**Series**:
A Venue-backed grouping of related Events. A Series is optional on an Event and is either a Collection Series or a Rolling Series.
_Avoid_: Feed, Category, synthetic singleton Series

**Collection Series**:
A Series whose Events are independently current or browsable, such as NFL Games.
_Avoid_: Current Event Series

**Rolling Series**:
A Series for which Predict follows one backend-selected current Event at a time, such as five-minute Bitcoin up-or-down Events.
_Avoid_: Current Event wrapper, rotating Event identity

**Market Lifecycle**:
The progression of a Market through initialized, active, inactive, closed, determined, disputed, amended, and finalized states.
_Avoid_: Simplified browse status, Event status

**Position**:
A Predict User's holdings in a specific Outcome, measured in shares.
_Avoid_: Bet, wager, stake

**Share**:
One unit of a binary Market Position, priced between $0 and $1 and paying $1 if its Outcome wins. User-facing copy always says shares, never contracts. Code, API fields, and backend schemas may keep `contracts` where they map to the wire contract.
_Avoid_: Contract (in user-facing copy)

**Order**:
A request to buy or sell Outcome shares at a specified price.
_Avoid_: Trade, transaction

### Order Lifecycle

**Order Action**:
The direction of an Order: buy opens or extends a Position, sell reduces or closes one. Every Order has exactly one Action, independent of the Outcome side it transacts.
_Avoid_: Side, direction, transaction type

**Active Order**:
An Order currently being processed through the placement pipeline, including preview, optional funding, placement, and confirmation.
_Avoid_: Pending order, in-flight order

**Immediate Order**:
An Order that must execute immediately under its time-in-force rule and does not remain open on the Venue order book. Fill-or-kill and immediate-or-cancel Orders are Immediate Orders.
_Avoid_: Market order when the Venue actually receives a priced order

**Resting Order**:
An accepted Order that can remain open on the Venue order book until filled, cancelled, or expired.
_Avoid_: Active Order; the latter describes the app workflow, not Venue order-book state

**Order Preview**:
A short-lived, venue-bound price quote of an Order's estimated execution values before it is placed: for a buy, estimated cost, fees, and potential return; for a sell, shares offered, estimated Proceeds, and estimated Net Proceeds. It has an expiry and cannot be trusted after it expires.
_Avoid_: Unbound estimate, mutable order payload

**Total Debit**:
The total settlement-currency amount expected to be charged to a Venue Account for an Order: the Order amount plus the estimated Fee. The entered USD amount caps the Order amount; the Fee is added on top.
_Avoid_: Order total, total cost, spend

**Proceeds**:
The gross settlement-currency amount a sell Order receives for the shares it sells, before fees. An Order Preview estimates Proceeds from current Bid liquidity; the Order Receipt reports actual Proceeds.
_Avoid_: Payout, total credit, spend

**Net Proceeds**:
A sell Order's Proceeds minus its Fee: the amount actually credited to a Venue Account. The sell counterpart of Total Debit.
_Avoid_: Proceeds without qualifier, take-home amount

**Fee**:
The estimated charge for executing an Order, added on top of the Order amount to produce the Total Debit. A Fee is composed of backend-owned components (today venue and MetaMask components) and is reported by the backend; the client never calculates it.
_Avoid_: Kalshi fee as the total Fee, gas

**Commit**:
The user-approved submission of one Order Preview for execution. Commit sends only the Preview's opaque reference; the quoted Market, Outcome, spend, quantity, and price cannot change at commit time. Repeated commits for one operation converge on one Order Receipt.
_Avoid_: New order request, order-details echo, re-quote at submit time

**Order Receipt**:
The canonical result returned after a Venue accepts, rejects, or fills a submitted Order. It includes the venue order identifier, status, spent and received amounts, and transaction hashes when applicable. Receipt statuses are `pending`, `submitted`, `filled`, `partially_filled`, `not_filled`, `rejected`, and `reconciliation_required`; `pending` and `submitted` are in-progress statuses the backend reports while the operation is still being worked, observed by committing the same Order Preview again.
_Avoid_: Order Result, raw venue response

**Reconciliation**:
The resolution of an ambiguous Order submission by looking up the stable Venue operation reference or the resulting Venue Order. Reconciliation determines the outcome; it never places a second Order.
_Avoid_: Retry, resubmit, duplicate order

**Fill**:
Execution of some or all of an Order against another order. A Fill carries an Outcome side but never claims whether the User bought or sold — the Venue's canonical fields do not distinguish the two directions of the same exposure (buying Yes and selling No are economically identical). Activity reports executions as Trades rather than inferring execution from Order creation records.
_Avoid_: Order when referring to execution, Bought/Sold as Fill attributes

**Trade**:
The executed part of one Order: its Fills aggregated, with the Order Action as its authoritative buy or sell direction. The backend takes the Action from its own Order records, never from a Venue Fill side. An Order with no Fills produces no Trade.
_Avoid_: Fill when the direction matters, Order creation record, Transaction

**Cash Out**:
Selling an existing Position before Market resolution by quoting and submitting an Immediate sell Order. A Cash Out may reduce the Position or close it entirely.
_Avoid_: Sell, exit, withdraw

**Claim**:
Collecting winnings from a resolved Market where the Venue requires explicit redemption. Some Venues settle winnings automatically; those payouts are represented as Settlement activity rather than manual Claims.
_Avoid_: Redeem, collect

**Settlement**:
A payout or portfolio adjustment produced when a resolved Market is finalized by a Venue. A Settlement may be automatic, as with Kalshi, or may follow an explicit Claim, as with Polymarket.
_Avoid_: Claim when no user action is required, payout without context

**Activity**:
The ordered, paginated projection of a Predict User's Trades and Settlements at one Venue. Activity is derived from executions and settlements, never from Order creation records. Funding records are not Activity. The Portfolio screen presents it under the accepted display label "History", which remains a display label and not a domain term.
_Avoid_: History as a domain term, Transactions

### Financial Terms

**Deposit**:
Transferring settlement currency from a Funding Wallet into a Venue Account. The mechanics vary by Venue: a Polymarket Deposit may use an on-chain wallet transaction, while a Kalshi Deposit uses a one-time, amount-specific address followed by a venue deposit indication.
_Avoid_: Fund, top up

**Withdraw**:
Transferring settlement currency from a Venue Account to a Funding Wallet. A Withdraw may be a wallet transaction or a Venue operation depending on the Venue.
_Avoid_: Cash out

**Funding Plan**:
A short-lived, venue-produced plan prepared before a Predict User confirms a Deposit, Withdraw, or Claim. It describes either a wallet transfer or a Venue operation and carries a stable Venue Operation reference. Preparing a Funding Plan must not itself move funds.
_Avoid_: TransactionBatch as a product term, tx builder, completed transfer

**Client Operation ID**:
A UUID v4 the app makes once per Deposit before it is signed. It is the idempotency key the device signs, so a retry with the same ID returns the Deposit it already created instead of asking the Venue for a second address.
_Avoid_: request ID, nonce

**Next Step**:
What the app does next for a Deposit, as the backend states it: sign the request, make the wallet transfer in the Funding Plan, wait, done, or review by support. The set is closed. The app stops on a step it does not know and never runs a generic "sign these bytes" or "send this transaction" step.
_Avoid_: action, instruction

**Venue Operation**:
A durable Venue-side operation reference for a write such as a Deposit, Withdraw, or Order. It lets the system resume observation or reconcile after app restarts and lost responses. The reference does not itself make an external Venue call idempotent; retry requires verified Venue semantics.
_Avoid_: UI request, transient loading state

**Balance**:
The Predict User's available settlement-currency amount in a Venue Account, ready for placing Orders.
_Avoid_: Funds, wallet balance, raw token amount

**Displayed Probability**:
A Venue-provided probability or mark shown as odds for an Outcome, such as a midpoint, last trade, or Venue mark. It is distinct from the executable Ask Price and Bid Price and never substitutes for them.
_Avoid_: Ask Price, buy quote, guaranteed execution price

**Ask Price**:
The lowest currently available per-share price to buy an Outcome, expressed in settlement currency. A missing Ask Price means no current buy quote; it does not mean zero.
_Avoid_: Price, buy price, Yes ask

**Bid Price**:
The highest currently available per-share price to sell an Outcome, expressed in settlement currency. A missing Bid Price means no current sell quote; it does not mean zero.
_Avoid_: Price, sell price, Yes bid

**Volume**:
Total number of shares traded on a Market or Event across all users. This is the backend's share volume, sourced from Kalshi `volume_fp`; REST and streamed quotes report the same unit. Settlement-currency value traded is Dollar Volume, a separate backend field not yet served to mobile.
_Avoid_: Liquidity, Dollar Volume

**24-Hour Volume**:
Number of shares traded on a Market or Event during the trailing 24-hour window at the backend observation time.
_Avoid_: Daily Volume, total Volume

**Liquidity**:
The depth of available orders in a Market order book; higher liquidity means less price slippage.
_Avoid_: Volume

**Reference Price**:
A baseline asset price used to display or resolve an up/down Market, such as the starting BTC price for a crypto up/down prediction.
_Avoid_: Target price, strike price

**Live Update**:
A real-time change from a Venue that affects visible Events, Markets, Outcomes, prices, Orders, or Positions.
_Avoid_: WebSocket message, overlay

**Service Event**:
An internal PredictNext message emitted for observation, such as analytics or diagnostics. Service Events are not the system of record for cache mutation or financial workflow state.
_Avoid_: Event without qualifier, UI event, overlay

### Sports Terms

**Sport**:
A product classification for one kind of athletic competition, such as American football.
_Avoid_: Sports Category, Venue sport label

**Competition**:
A league or tournament within a Sport, such as the NFL or college football.
_Avoid_: League when the contest is a tournament, Venue competition label

**Game**:
A sports contest represented as optional metadata on an Event, including status, score, period, clock, and participating Teams. Game status is distinct from Market Lifecycle.
_Avoid_: Match, fixture, raw sports payload

**Team**:
The home or away participant in a Game, including canonical display metadata such as name, abbreviation, logo, and color.
_Avoid_: Team DTO, venue team

**Game Selection**:
An Outcome's authoritative association with the home Team, away Team, or draw. It complements the Outcome's Yes or No side and must not be inferred from display text.
_Avoid_: Team side, parsed Outcome label

### Venue Terms

**Venue**:
An external prediction market where Predict Users can browse Events, place Orders, and manage Positions, such as Polymarket or Kalshi.
_Avoid_: Provider, platform, exchange, source

**Venue Capability**:
A product capability supported by a Venue, such as Account Setup, Deposits, Withdrawals, Claims, Resting Orders, live prices, or order books. Venue mechanics such as proxy wallets, signing schemes, transaction shape, and sub-account routing are not capabilities.
_Avoid_: Provider feature

**Venue Status**:
A dynamic availability projection for a Venue, such as available, degraded, or unavailable. It is distinct from static Venue Capabilities and from user-specific Account Readiness.
_Avoid_: Capability, feature flag

**Active Venue**:
The Venue whose Predict experience is currently shown. The Active Venue may come from a regional default or a valid Venue Selection Preference.
_Avoid_: Provider, selected provider, current market source

**Venue Selection Preference**:
A Predict User's explicit settings choice of Active Venue. It overrides regional defaulting only while that Venue remains selectable; it is not proof of eligibility or availability.
_Avoid_: Provider toggle, eligibility, Venue Status

**Remote Venue Adapter**:
A mobile Venue Adapter implementation that translates canonical Predict calls into requests to a MetaMask Predict backend. The backend owns volatile Venue protocol logic and Venue credentials; mobile retains user intent, confirmation, and wallet signing.
_Avoid_: New Venue, backend provider, opaque proxy

## Relationships

- A Predict User may control multiple Funding Wallets.
- A Predict User may have one or more Venue Accounts depending on the Venue's identity model.
- A Kalshi member has one MetaMask ISV Venue Account regardless of which Funding Wallet is selected.
- A wallet-scoped Venue may use the Funding Wallet as part of Venue Account selection.
- A Predict Client is bound to one Predict User, one Venue, and the Venue Account context required by that Venue.
- A Venue Session is internal operational context used by a Predict Client; it is not product state.
- Account Readiness is assessed for a Predict User at a Venue and may depend on Funding Wallet context for wallet-scoped Venues.
- Account Setup can change Account Readiness from setup-required to ready.
- Account Readiness is distinct from Balance and Venue Status; a Predict User can be ready with zero Balance, or funded while a Venue is unavailable.
- A Feed contains zero or more Events and owns their membership, ordering, and pagination semantics.
- A Feed Screen contains one or more ordered tabs, and each tab identifies exactly one Feed.
- Each Event has one parent Venue Event and contains one or more Markets. A Game detail response may append validated Markets from authoritative sibling Venue Events without changing the parent identity.
- An Event Screen presents exactly one immutable Event and never rotates to another Event from the same Series.
- Each Event may have one primary Category and one Series.
- A Category is product-owned and is distinct from Venue tags and future Topics.
- A Series groups related Events; Predict does not fabricate a singleton Series for an Event without a meaningful Series.
- A Collection Series may have multiple simultaneous or upcoming Events.
- A Rolling Series selects one current Event at a time without changing that Event's identity.
- Each Market contains exactly two Outcomes, typically Yes and No.
- Each Market may have one Market Group. The backend owns this metadata, and mobile does not derive it.
- Each Position is tied to exactly one Outcome.
- Each Order targets exactly one Outcome and may produce zero or more Fills.
- An Order has one Action — buy or sell — chosen when its Preview is requested and bound to its Commit.
- A sell Order may not sell more shares than the Position it reduces; the backend validates against authoritative Venue evidence.
- An Immediate Order does not remain open; a Resting Order may later be cancelled or amended when the Venue supports those capabilities.
- Each submitted Order may produce one Order Receipt.
- A Funding Plan is prepared before confirmation and references a durable Venue Operation.
- A Deposit increases Venue Account Balance.
- A Withdraw decreases Venue Account Balance.
- A Settlement records winnings paid after a Market is finalized.
- Activity contains Trades and Settlements; Order creation records never appear as Activity.
- A Cash Out reduces or closes a Position; it is not a Withdraw.
- A crypto up/down Market compares asset prices against a Reference Price.
- A Live Update refreshes the current understanding of an existing domain object; it is not a separate Event or Order.
- A Service Event is not a prediction-market Event; always use the qualifier for internal messages.
- Exactly one Venue is the Active Venue for a rendered Predict experience.
- Without a valid Venue Selection Preference, US geolocation defaults the Active Venue to Kalshi and non-US geolocation defaults it to Polymarket.
- A valid Venue Selection Preference takes precedence over regional defaulting, but does not override eligibility, Venue Status, or rollout controls.
- A sports Event may have one Sports context containing one Sport, an optional Competition, and an optional Game.
- Game Events and Game-specific prop Events may carry a Game; season props and futures have no Game.
- A Game has one home Team and one away Team in the initial canonical model.
- Game status and Market Lifecycle are independent and must not be derived from one another.
- An Outcome may have one Game Selection of home, away, or draw; its Yes or No side remains unchanged.
- Sports Event composition preserves the requested parent identity and source boundaries. Only a Game detail read may append validated sibling Markets; Predict never creates a synthetic parent Event.

## Flagged Ambiguities

- "user" can mean a person or a wallet address. Use Predict User for the person and Funding Wallet for the selected wallet account.
- "account" is ambiguous. Use Venue Account for venue-side holdings, Funding Wallet for wallet-side execution, Account Readiness for the ability to trade, and Proxy Wallet for a venue-created smart contract wallet.
- "contract" is Kalshi's word for a Market and the code's word for a position unit (`contracts` fields). Users read Share; never show "contract" for a position unit.
- "market" was used in the old codebase to mean what is now an Event. In PredictNext, Market means one binary question within an Event.
- "outcome" was used in the old codebase to mean what is now a Market. In PredictNext, Outcome means one side of a Market.
- "cash out" can mean Withdraw or selling a Position. Use Withdraw for funds leaving a Venue Account and Cash Out for selling a Position.
- "balance" is ambiguous. Use Balance for funds in a Venue Account and wallet balance for funds in a Funding Wallet.
- "provider" is legacy implementation language. Use Venue for the external market, Predict Client for an account-scoped canonical handle, and Venue Adapter for protocol translation.
- "target price" is legacy UI language for a crypto up/down Reference Price.
- "event" is overloaded. Event is a product grouping of Markets; Service Event is an internal observation message.
- "pending order" is ambiguous. Use Active Order for app workflow state and Resting Order for accepted order-book state.
- "selected provider" conflates product choice with implementation language. Use Active Venue for the rendered Venue and Venue Selection Preference for an explicit settings choice.

## Venue Terminology Mapping

| Canonical Term | Polymarket Term                            | Kalshi Term                                         |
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

## Example Dialogue

> **Dev:** "When a user opens 'Will ETH hit $5k?', is that a Market?"
>
> **Domain expert:** "It is an Event. The Event contains a binary Market, and that Market has Yes and No Outcomes."
>
> **Dev:** "Is their selected address also their Kalshi account?"
>
> **Domain expert:** "No. The Predict User is the person, Kalshi represents them through a Venue Account, and the selected MetaMask address is the Funding Wallet. Those concepts may coincide for wallet-scoped Venues, but they are not interchangeable."
>
> **Dev:** "What happens after they choose Yes?"
>
> **Domain expert:** "They confirm an Order Preview and submit an Order for the Yes Outcome. Any execution is recorded as one or more Fills, which update their Position. If the Market resolves in their favor, Kalshi creates an automatic Settlement; a Venue that requires redemption would instead offer a Claim."
