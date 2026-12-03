# Pack Partner business rules

MetaMask Mobile displays Collectibles API data, collects user consent, and asks the Solana Snap to validate and sign a purchase or buyback. The API handles partner credentials, admission, broadcast, settlement and the indexed history. Social identity is independent of payment and holdings.

## Purchases

- The authenticated preparation command takes a wallet, qualified pack type, quantity and optional Turbo flag. The API returns one operation ID, pack ID, original memo, unsigned transaction and base-unit USDC amount per pack. Mobile trusts this response; transaction validation belongs to the Snap.
- One confirmation can cover a batch. Each transaction has its own outcome. Up to four payments can run concurrently. A failed signature stops new signatures. Submitted payments remain recoverable.
- Mobile sends the selected network and reviewed amount to the Snap without decoding the serialized message. Only the Snap signs. Signed bytes pass once to the API's submission endpoint and never enter controller state, disk or logs.
- The API records each operation before broadcasting and binds repeats to the same signed operation. An ambiguous transport result is observed by reading the original receipt. Recovery does not send a new payment or request another signature.

## Opening and reveal

- An explicit opening uses the public pack ID. The API verifies payment and opening eligibility. Knowing the ID is sufficient to request opening. The wallet history includes both purchases and gifts received.
- After sending the opening request Mobile polls GET, at most 30 attempts including the initial observation, at 1.5-second intervals. A pending result after that window remains pending. Confirmation, refund, Turbo and NFT outcomes are distinguished.
- NFT delivery returns the provider-qualified `cardId` and can return its rarity. The reveal reads the card details by `cardId` and refreshes the collection. A confirmed Turbo payout returns a positive base-unit amount without an NFT.
- Dismissing an unsigned preparation cancels the unsent members of that batch. Dismissing a reveal changes session presentation. Completed openings and actual refund recipients remain available from the API.

## Holdings, valuation and offers

- Wallet holdings and the collection balance come from the generic cards API. The last complete holdings snapshot supports offline display. Public inventory, offers and pack lists are independent of wallet ownership.
- Insured value, purchase price, buyback quote and confirmed proceeds are distinct. Amounts on the API wire are integer strings in USDC base units. The portfolio and card collection present amounts in the selected display currency. Pack prices remain in USD.
- The authenticated buyback preparation is for one qualified card ID. A fresh quote must meet the user's minimum. The Snap validates the selected mint, standard and amount. A confirmed receipt completes the sale and refreshes the ownership and offer reads. A pending sale is recovered by the original operation ID. Bulk sales stop at the first failure.
- Buyback offers are session reads. Owning a sample fixture cannot authorize a signature. A configured API error is surfaced to the caller.
- Purchases currently use the wallet's Solana USDC. Insufficient funds disable the buy action while MetaMask Pay integration is pending.

## Verification

Provider tests cover signing intent, shared concurrent commands, opening outcomes, receipt refresh and indexed-opening sessions. Malformed first-party responses and account changes during a command are outside the supported contract. The controller integration tests exercise authenticated HTTP, a lost submission response and recovery through the real Engine messenger. The Snap and Collectibles API test transaction validation and durable admission in their own repositories.

- [Recovery and persistence](recovery-persistence.md)
- [Data sources and contracts](data-sources.md)
- [Public feed polling and scrolling](recent-openings.md)
