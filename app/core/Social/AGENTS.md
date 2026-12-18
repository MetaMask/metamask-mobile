# Social data layer

Read [README.md](README.md) before changing Social. Use its position-by-ID
example as the pattern for adding an endpoint.

## Public API

- Everything is internal by default. External production consumers import
  only from `#app/core/Social`. Inside Social, use direct relative imports.
- Group explicit named and type-only exports by domain in `index.ts`. No
  wildcard exports. Add each export with its first production consumer and
  remove it with its last. Tests alone do not justify a public export.
- Expose domain capabilities, not the client, raw errors, key layout or cache
  policies. Keep test-only access in `#app/core/Social/testUtils`.

## Implementation

- Keep presentation, screen hooks, navigation, and product analytics in the
  consuming features. Keep `domain/` independent of Engine, Redux, React, React
  Native, and the I/O adapters.
- Keep the client stateless. Put API response caching, deduplication, and retry
  policy in React Query. Define cache lifetimes in `queries/cachePolicy.ts`.
- Scope queries and mutations to the viewer. Passive reads must not initiate
  sign-in; reserve authentication for explicit user actions. Reuse the shared
  WebSocket controller.
