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

Baanx proof ordering stays on the provider unit tests until Exodus confirms
that contract.
