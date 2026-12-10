# One Order workflow: action-discriminated buy/sell contract with quantity-based sell intent

One Preview/Commit route pair, one durable Order operation, and one canonical Order Receipt serve both buy and sell, discriminated by an `action: 'buy' | 'sell'` field, rather than growing separate sell endpoints. A sell intent (Cash Out) is expressed in whole contracts, bounded by the Position being reduced, not a USD spend: Positions are share-denominated, the venue matches whole contracts, and integer contract quoting mirrors the buy's integer-cent quote math. Action-specific fields are absent rather than null — a sell carries Proceeds fields and no debit/payout fields, and a buy the reverse — so `payoutExposure` stays semantically clean and the mobile `PredictOrderService` remains action-agnostic: quotes and Commits pass through unchanged, and buy and Cash Out cannot drift into separate orchestration modules.

Status: accepted, 2026-09-28 (PRED-1195). Amended 2026-09-28 with the version-tolerance rule below. Clarified 2026-10-20 by PRED-1374, below. Amended 2026-11-30 to point the wire schema reference at `contracts/v1/trading.ts` after removing `docs/interface-ledger.md`. Amended 2026-12-04 by PRED-1664: Kalshi sells are fractional, superseding the whole-contract rule.

## PRED-1374 clarification

The whole-contract sell rule is Kalshi-specific. The single action-discriminated workflow stays. When Polymarket moves to the Predict API service (PRED-1356), its fractional Cash Out must fit, so the venue-neutral sell quantity should be a decimal share string, with each Venue's precision, minimum, and step constraints enforced by its implementation. Kalshi's current integer request and parser stay unchanged until a slice changes them deliberately.

PredictNext is unreleased. The version-tolerance rules below describe implemented behavior, not a requirement to support older unreleased shapes. Coordinated breaking changes are allowed without dual parsers or version negotiation.

## Considered options

- **Separate sell endpoints with their own DTOs and operation tables.** Rejected: it duplicates the preview TTL, durable `client_order_id`, reconciliation, and verified-absence machinery, and the PRED-1195 acceptance criteria require "Buy and Cash Out share one Order workflow rather than separate orchestration modules."
- **Renaming all fields direction-neutral in place** (e.g. `totalDebit` → generic `totalMovement`). Rejected: it breaks the accepted PRED-1194 buy contract for no consumer need.

## Consequences

- Mobile Preview/Receipt parsers branch on `action` and fail closed on cross-action fields (a sell receipt carrying `totalDebit`-shaped fields is invalid).
- The backend stores one `order_previews`/`order_operations` pair with an `action` column plus nullable sell columns, not new tables.
- Kalshi submission and Reconciliation identity checks become action-aware: sell Yes submits an `ask` on the YES leg, sell No submits a `bid` on the YES leg at 1 − p, and the looked-up order's book side must match the approved action and side.
- `contracts/v1/trading.ts` is the executable wire schema for buy and sell Previews and Receipts.

## Amendment: version tolerance for the wire boundary

Deployments skew: a released mobile build can run against a backend that predates the action contract, and a new backend must not strand old clients. The mobile client therefore tolerates both directions on the wire while keeping the canonical types action-discriminated:

- **Buy Preview requests keep the exact PRED-1194 body** — `marketId`, `side`, `amount`, no `action` key — because a strict deployed schema rejects unknown keys. Only sell requests carry `action: 'sell'`; there is no legacy sell shape to stay compatible with.
- **Response parsers treat an absent `action` as the buy variant**, normalized to `action: 'buy'` after parsing, and an explicit `action: 'sell'` as the sell variant. The cross-action absent-not-null rule is unchanged: a buy response carrying sell-only fields, or vice versa, still fails validation.
- The tolerance is a wire-boundary concern only. Canonical mobile types (`PredictOrderPreviewParams`, `PredictOrderPreview`, `PredictOrderReceipt`) remain the discriminated union, so nothing above the adapter is action-ambiguous.

## Amendment: fractional Kalshi sells (PRED-1664, 2026-12-04)

This is the deliberate slice the PRED-1374 clarification waited for, and it supersedes its last sentence. A fractional buy (PRED-1617) can leave a Position such as 6.45 or 0.45 contracts, and Kalshi accepts counts down to 0.01, so a whole-contract Cash Out stranded the fraction.

- The sell `contracts` request is a decimal string with at most two decimals above zero; `requestedContracts` and `estimatedContracts` echo as decimals. Whole-number requests parse as before.
- The Cash Out sheet offers the exact held count, with a decimal key, and Max sets that count.
- The smallest count is the signing profile's `create_order.count` minimum, not a constant: `"1"` in profile v1, `"0.01"` once a profile says so. The build ceiling accepts either. Under v1 a fractional count of one contract or more (6.45) is signable; a Position below one contract needs the lower minimum.

## Amendment: wire source of truth pointer (2026-11-30)

`docs/interface-ledger.md` was removed during the pre-production documentation cleanup. `contracts/v1/trading.ts` is the executable wire schema for buy and sell Previews and Receipts.
