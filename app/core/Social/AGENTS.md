# Social data layer

Read [README.md](README.md) before changing Social. Use its position-by-ID
example as the pattern for adding an endpoint.

- Outside Social, import from `#app/core/Social`. Only tests and test
  infrastructure may also use `#app/core/Social/testUtils`. Inside Social,
  import modules directly by relative path; do not import the public barrel.
- Keep presentation, screen hooks, navigation, and product analytics in the
  consuming features. Keep `domain/` independent of Engine, Redux, React, React
  Native, and the I/O adapters.
- Keep the client stateless. Put API response caching, deduplication, and retry
  policy in React Query. Define cache lifetimes in `queries/cachePolicy.ts`.
- Scope queries and mutations to the viewer. Passive reads must not initiate
  sign-in; reserve authentication for explicit user actions. Reuse the shared
  WebSocket controller.
