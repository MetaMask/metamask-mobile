# Collectibles controller

The controller exposes provider actions through the Engine Messenger and owns
current buy/open/reveal and sale sessions. It injects the authenticated API client,
Snap request handler and Collectibles query invalidation into PackPartnerProvider.
Social remains independent.

Only onboarding progress is persisted. Prior-session purchase journals are not
restored: durable receipts/history belong to the API. Signed bytes and reveal
state remain in memory. Unlock resumes current-session pending work; wallet reset
clears the session. Account switching during a pending command is unsupported.

## Validation

Controller integration tests exercise the real HTTP client, provider and signing
adapter through the Engine messenger, mocking HTTP and Snap I/O. Unit tests cover
metadata persistence, initializer wiring, messenger permissions and selectors.

After changing an exposed method or its JSDoc, run
`yarn messenger-action-types:generate`, then `yarn messenger-action-types:check`.
Use multiline JSDoc for exposed methods: the generator copies their documentation.
Do not edit `CollectiblesController-method-action-types.ts` manually. This generated
file check runs in `yarn lint`, but not in `lint-staged`.
