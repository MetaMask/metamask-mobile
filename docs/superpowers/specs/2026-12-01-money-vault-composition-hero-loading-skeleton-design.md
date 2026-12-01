# Money Vault Composition Hero Loading Skeleton

## Context

The allocation tab currently returns early from
`MoneyVaultCompositionChart` while vault composition data loads. This renders
the allocation-bar skeleton and market-row skeletons, but omits the hero. When
the request completes, the hero appears above the bar and shifts the layout.

## Design

Add an optional `isLoading` prop to
`MoneyVaultCompositionHero`. During loading, the hero keeps its normal layout:

- Render the static “Vault composition” label immediately.
- Render an animated skeleton for the async allocation value.
- Render an animated skeleton row for the async supporting text.
- Match the loaded hero's typography line heights, gap, and overall vertical
  structure.

The static label must not be replaced by a skeleton because it does not depend
on the composition request.

Update `MoneyVaultCompositionChart` to retain its normal wrapper while loading.
The wrapper will contain the loading hero and existing allocation-bar skeleton,
using the same width, ordering, and spacing as the loaded chart. The chart
component owns this composition because it owns both the hero and bar layout.

Do not add hardware-tier checks, network-tier checks, or reduced-motion hooks.
The design-system `Skeleton` animation always runs.

## Testing

- Add focused hero coverage for the loading state:
  - static label is present;
  - value and supporting content use loading test IDs;
  - loaded value content is absent.
- Update chart/view coverage to verify the hero loading state renders with the
  allocation-bar loading state and resolves to the loaded hero without losing
  the existing behavior.

## Scope

Only the hero loading path, its chart integration, and directly relevant tests
are in scope. Existing unrelated working-tree changes remain untouched.
