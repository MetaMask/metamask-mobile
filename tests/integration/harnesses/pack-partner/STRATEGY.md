# Pack Partner integration strategy

[Controller integration tests](../../../../app/components/UI/Collectibles/controllers/CollectiblesController.integration.test.ts) exercise the production controller, provider, Snap adapter, authenticated HTTP client and registered Engine messenger actions. Only the HTTP response and the Snap execution are test doubles.

Use the [workflow harness](../../../../app/components/UI/Collectibles/testUtils/packPartnerWorkflow.ts) to return endpoint-specific responses. Simulate a restart by persisting the controller metadata projection, closing the harness and creating a fresh instance with that projection. Always restore the global fetch spy with `cleanup()`.

Use the [storage harness](../../../../app/components/UI/Collectibles/testUtils/collectiblesStorage.ts) for data-service persistence and cache isolation. Share the in-memory storage adapter across instances to test an offline restart.

See the [flow matrix](pack-partner-use-cases.md) for boundaries between Mobile, the Snap and the API.
