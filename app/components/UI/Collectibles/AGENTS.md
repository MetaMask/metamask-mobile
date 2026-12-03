# Collectibles agent index

Follow the repository `AGENTS.md` and the [module README](README.md).
Use **Collectibles**, always plural, for controllers, services, clients, hooks,
paths, routes and feature-owned keys. The README's [naming convention](README.md#naming-convention)
defines casing and external-contract exceptions. Do not add singular aliases.

Before adding or changing tests, read the README's [test conventions](README.md#test-conventions),
including localized queries, fresh elements after navigation and Engine cleanup.
Before preparing a PR, follow its [review evidence rules](README.md#review-evidence).

Follow the [PR stack](README.md#pr-stack). Collectibles API owns reads and the
complete offline collection snapshot. Preserve the existing empty Social service
registration; its implementation and product screens remain in collectibles-rest.
Toast feedback, translated error messages, onboarding state, portfolio valuation
and navigation presentation belong to `collectibles-rest`. Keep provider hooks
independent of those helpers; expose structured data/errors and controller commands.

- Trust first-party API response contracts. Runtime snapshot checks protect stored versions only. Never add generic transaction retries.
- Keep plural Collectibles feature names and neutral PackPartner vendor names.
- Direct API keys are temporary pending the proxy: `PACK_PARTNER_DEVNET_API_KEY` is local development/devnet only. Never add a mainnet key or put it in CI/shared/release builds; keep the HTTP-client guard for explicit options too. Remove the workaround once proxy authentication is configured.
- Never commit private endpoints/keys or a filesystem dependency on a local Snap.
  Signing and the operation journal arrive in the controller change.
- No QuickBuy integration. Future UI disables purchases with insufficient USDC
  until MetaMask Pay supports Solana.
- Enforce [the index-file policy](README.md#module-boundary): within Collectibles,
  only the public module entry and React component/screen folders may have an
  `index.ts`. Provider, selector, schema, type, constant, service and hook files
  use explicit names and direct imports. No `export *` or replacement aggregator.
  After moving files, check the complete `index.ts` inventory, tests, mocks and
  documentation on both stacked branches. Existing Engine initializer/messenger
  entry points follow the repository's separate composition convention.

- Tests mock HTTP, Snap and storage; testing never authorizes real purchases.
- Preserve standard MetaMask DataService/Messenger/StorageService patterns. Do not
  add a custom persistence layer or migrations from unreleased POC state.
- Use the repository mobile-testing skill. Run the focused unit/integration suites
  and init navigation regression tests listed in README after extraction changes.

- React hooks, feed scheduling and devnet balance reads arrive in the Pack Partner hooks change.

- Ship tests with their implementation. Prefer one integration scenario per cache
  contract over replaying the same scenario in both unit and integration suites.
