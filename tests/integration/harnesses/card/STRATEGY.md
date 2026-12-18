# Card integration strategy

Shared four-layer rules live in [`../../STRATEGY.md`](../../STRATEGY.md). Flow
ownership lives in [`card-use-cases.md`](card-use-cases.md).

## Harness

`buildCardMoneyLinkHarness` runs the real `CardController` and real
`ImmersveProvider` for a Money Account link.

- **Real:** link execution, dual-vault prepare, allowance read, one funding
  source, and provider completion.
- **Mocked:** Immersve HTTP, the transaction messenger, the allowance RPC, the
  token store, and gas sponsorship.
- **Use when:** a change can approve both vaults, submit a prompt, or create a
  second funding source.

Baanx one-transaction, two-report ordering is covered here with mocked HTTP
and a mocked receipt. That does not show Exodus accepts the same hash for both
currencies. Rollout still needs staging evidence of both reported allowances
and the funded vault in the first Money Account slot.
