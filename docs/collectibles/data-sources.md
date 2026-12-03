# Collectibles data sources

| Source           | Mobile use                                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collectibles API | Authenticated reads for catalogue, cards, wallet balance, public openings, history and statistics. Provider-specific routes prepare and submit purchases and buybacks. |
| Solana Snap      | Signs the exact transaction the user reviewed for the active account and network.                                                                                      |
| Social API       | Profiles, social context, feed, follows, comments and reactions. Its Mobile client currently returns static responses.                                                 |

## Pack discovery

`GET /v1/pack-types` returns eligible pack models and their MetaMask categories. The backend joins the published machines to a mutable category and visibility policy on the provider-qualified `packType` (for example `pack_partner:pokemon_25`). Unknown models start in `others`. Discovery screens use the returned IDs and labels. The partner menu category is not a MetaMask assignment. Social can order an eligible subset by friend activity.

Use `text` (pack name), `category` (canonical category ID), `sort` (featured, price, openedCount, volume, epicRatio), `order` and `window` (24h, 7d, 30d). The window applies to the opening count and paid USD volume. The Epic ranking spans all indexed pulls since the last observed Epic. For fractional published odds `p` and `n` later pulls, the response contains `epicDelta = n − 1/p` and `epicRatio = n × p`. Only known intervals can enter this ranking. At 1%, 130 pulls gives +30 and 1.30. The catalogue colors the historical ratio at 1.10 and 1.50. The odds of the next independent pull remain unchanged.

`GET /v1/packs?sort=insuredValue&order=desc` ranks actual openings by insured USD value at opening, descending, then newest opening and purchase ID. It defaults to the previous seven days and 20 results. The catalogue, opened packs and wallet history combine a case- and accent-insensitive pack-name search with an exact MetaMask category ID before ordering and pagination. Opened packs and wallet history return the same card and its stored metadata as the pack detail. The opened-packs endpoint accepts a provider-qualified `packType`, rarity, UTC `from` (inclusive), `to` (exclusive) and a limit up to 100. Both endpoints filter availability and publication policy before ranking. Previously purchased packs stay recoverable after a listing is hidden.

`GET /v1/packs?sort=openedAt&order=desc` serves the chronological public feed. `GET /v1/wallets/{address}/packs` includes both purchases and gifts received. On restart Mobile requests purchases from the last three hours with an outstanding opening. Earlier purchases remain in paginated history. The indexed public `memoId` and opaque `packId` identify the purchase. Opening uses the pack ID; the API resolves the memo.

## Holdings and settlement

The backend reads every partner holdings page and returns one complete collection or a server error. The wallet cards endpoint accepts `text` for the card name and `category` for its mapped category ID. A card with no mapping has `categoryId: null` and is included in unfiltered reads. Mobile fetches the complete collection and applies these filters locally for offline search. The balance endpoint returns the total for the whole wallet in USD base units. Card details and pack inventory use provider-qualified IDs. The last successful complete collection is available offline on Mobile. The backend has no holdings snapshot.

A successful prepare returns an operation ID and the transaction to sign. Submission claims that operation in PostgreSQL before forwarding the signed bytes. Mobile queries the receipt after a lost response and on unlock. See [payment recovery](recovery-persistence.md).

## Local configuration

See [environment and access](../../app/components/UI/Collectibles/README.md#environment-and-access). Without the API origin, data services receive fixed responses and signing is disabled. Authentication, network, and HTTP failures from a configured API reach the caller.

### Pack type identifiers

`GET /v1/pack-types` returns the canonical `packType` and the provider's original
`external_id`, as card responses already do. Mobile keeps both fields unchanged: `external_id` is the provider reference;
requests, filters and artwork lookup use the canonical `packType`. Do not create
a second `code` field or parse the canonical ID.

Indexed packs likewise expose nullable `external_id`: their original partner memo,
not the pack-type code. Mobile reads this value for indexed-purchase notices;
`packId` remains the identifier used to open the pack through the API. Unknown
historical memos remain null. The legacy `memoId` field remains on the wire for
compatibility. Social's sanitized projection omits both memo fields.

## Trusted API responses

Collectibles API and Social API are first-party contracts. Mobile consumes their
TypeScript response types without runtime response schemas, request/response ID
comparisons or duplicate business validation. HTTP, authentication and business
errors still reach the caller. Amounts remain in base units and dates remain ISO strings through clients and
data services. Only the presentation converts them for display. There are no
card/catalogue response mappers or Mobile calculations of the portfolio total.
Offline snapshot schemas validate stored versions, not HTTP responses.

The provider holds only current purchase/open/reveal and sale sessions. It does
not copy transaction history into controller state. The Snap is the signing
validation boundary and receives the user-reviewed amount, network and NFT.
Changing accounts or resetting the wallet during a pending command is not
supported; there is no provider generation fence for that case.

## Presentation context

A historical opening and its card are separate API records. Keep the opening's
`packId`, source `packType`, recipient and timestamp with the selected item;
never inject them into a synthetic owned card. Historical insured value stays
that of the opening. A live detail read may supply missing display metadata,
but cannot change that valuation or grant ownership/buyback actions.

The current reveal session uses its operation memo to identify each result;
`card.memoId` is optional and is not the reveal's identity. A card can appear in
more than one opening. Social sharing remains a distinct contract: its sanitized
snapshot carries decimal `insuredValueUsd`, so conversion happens when creating
the share request, not when reading Collectibles API.
