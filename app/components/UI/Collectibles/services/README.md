# Collectibles services

Two APIs, two read services. Keep HTTP, caching and UI behavior separate without
adding another provider abstraction. The [hook index](../hooks/README.md) maps public
endpoints to their hooks; [data-service policy](data-services/README.md) owns caching,
invalidation and offline behavior.

## `clients/`: transport and contracts

| File                                 | Responsibility                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `CollectiblesApi.types.ts`           | Collectibles API contract, request/response types and commands                                          |
| `CollectiblesApi.constants.ts`       | Shared API contract limits, including search length                                                     |
| `CollectiblesApiClient.ts`           | HTTP implementation and endpoint paths                                                                  |
| `collectiblesApiRequest.ts`          | Authenticated request execution, timeout and HTTP errors                                                |
| `createCollectiblesApiClient.ts`     | Composition-time choice between HTTP and fixed fixtures                                                 |
| `MockCollectiblesApiClient.ts`       | Static Collectibles responses for local development                                                     |
| `CollectiblesApiCard.schema.ts`      | Card response types derived from offline-snapshot schemas; these schemas do not validate HTTP responses |
| `CollectiblesSocialApi.types.ts`     | Social API contract and payloads                                                                        |
| `MockCollectiblesSocialApiClient.ts` | Static Social responses until its transport is connected                                                |
| `collectiblesApiScope.ts`            | Server/environment identity for cache isolation                                                         |

The `CollectiblesApiClient` interface is defined in `CollectiblesApi.types.ts`;
`CollectiblesApiClient.ts` exports its HTTP factory. Social currently has no real
HTTP implementation. Do not introduce a placeholder client that silently mocks.
The two fixture clients remain the only places choosing mock response data.

## `data-services/`: background reads and invalidation

`CollectiblesApiDataService` and `CollectiblesSocialApiDataService` use MetaMask's
`BaseDataService`, TanStack Query and Messenger. Their registration remains in
`collectibles-data-services-init.ts`, called by Engine.

- `collectiblesQueryKeys.ts`: method/argument query keys.
- `collectiblesQueryScope.ts`: account/public cache scope.
- `collectiblesQueryPolicies.ts`: freshness descriptors and workflow invalidation families.
- `socialInvalidation.ts`: queries affected by Social changes.

Provider financial commands call the client directly. Renaming reads or moving
files must update registered actions, invalidation families, hooks, fixtures and
Engine imports together. Persisted snapshot keys and formats are not renamed with
query methods: existing complete offline collections must remain readable.
