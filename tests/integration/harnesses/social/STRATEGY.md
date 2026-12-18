# Social integration harness

Use `await buildSocialIntegrationHarness(profileId?)` for reads across the
production session, `SocialDataService` and Mobile `ReactQueryService`. The returned
`wrapper` mounts hooks on the same `queryClient` used for imperative reads.
Use `messenger.call` for commands or to exercise the registered service directly.
Do not supply a UI `queryFn`: the action and arguments come from `queryKey`.
Only Engine auth/keyring state, `fetchMock` and the Sentry `breadcrumb` sink
are synthetic. Supply fresh responses via `jsonResponse` and the factories in
`#app/core/Social/testUtils`; unconfigured requests never reach the network.

Call `destroy()` after each test to clear the viewer, cache and HTTP spy.
For a test that drives sign-in itself, start without the ready-viewer helper.
See the [use cases](social-use-cases.md).
