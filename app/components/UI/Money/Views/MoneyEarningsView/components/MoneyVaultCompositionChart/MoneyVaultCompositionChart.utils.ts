import BigNumber from 'bignumber.js';
import type { VaultCompositionResponse } from '../../../../types/moneyVaultComposition';
import type { Colors } from '../../../../../../../util/theme/models';
import type {
  ComponentKey,
  VaultCompositionBarModel,
  VaultCompositionChartModel,
  VaultCompositionComponentModel,
  VaultCompositionSegment,
} from './MoneyVaultCompositionChart.types';

export const COMPOSITION_BAR_HEIGHT = 198;
export const COMPOSITION_BAR_GAP = 4;
export const MINIMUM_SEGMENT_WIDTH = 4;
const DECIMAL_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

type VaultComponent = VaultCompositionResponse['components'][number];

interface ParsedComponent {
  component: VaultComponent;
  allocation: BigNumber;
}

type ParsedComponentsResult =
  | { status: 'ready'; components: ParsedComponent[] }
  | {
      status: 'invalid';
      reason:
        | 'duplicate_component_key'
        | 'invalid_allocation_fraction'
        | 'invalid_component_data';
    };

/**
 * Resolves a stable theme color for a vault component key.
 *
 * @param componentKey - API component key.
 * @param colors - Theme colors.
 * @returns Theme color for the component.
 */
export const getVaultCompositionComponentColor = (
  componentKey: string,
  colors: Colors,
): string => {
  switch (componentKey) {
    case 'direct_idle_musd':
      return colors.text.default;
    case 'direct_idle_usdc':
      return colors.success.default;
    case 'aave_v3_musd':
      return colors.info.default;
    case 'morpho_v2_musd':
      return colors.warning.default;
    case 'morpho_v2_usdc':
      return colors.error.default;
  }

  const fallbackColors = [
    colors.primary.alternative,
    colors.error.alternative,
    colors.warning.defaultHover,
    colors.success.defaultHover,
    colors.icon.alternative,
  ];
  const hash = componentKey
    .split('')
    .reduce(
      (total, character) =>
        (total * 31 + (character.codePointAt(0) ?? 0)) >>> 0,
      0,
    );

  return fallbackColors[hash % fallbackColors.length];
};

/**
 * Tests whether an x-coordinate lands inside a painted bar segment.
 *
 * @param x - Point x coordinate in the measured bar.
 * @param segments - Segments produced by `buildVaultCompositionBarModel`.
 * @returns The matching component key, or null in a gap or outside the bar.
 */
export const getVaultCompositionComponentKeyAtPoint = (
  x: number,
  segments: VaultCompositionSegment[],
): ComponentKey | null => {
  if (!Number.isFinite(x)) {
    return null;
  }

  return (
    segments.find(({ startX, endX }) => x >= startX && x <= endX)
      ?.componentKey ?? null
  );
};

const parseVaultCompositionComponents = (
  components: VaultCompositionResponse['components'],
): ParsedComponentsResult => {
  const parsedComponents: ParsedComponent[] = [];
  const componentKeys = new Set<string>();

  for (const component of components) {
    if (componentKeys.has(component.component_key)) {
      return { status: 'invalid', reason: 'duplicate_component_key' };
    }

    componentKeys.add(component.component_key);

    const allocation = parseAllocationFraction(component.allocation_fraction);
    if (allocation === null) {
      return { status: 'invalid', reason: 'invalid_allocation_fraction' };
    }

    const estimatedApy = component.estimated_total_annual_rate;
    if (
      component.assets[0]?.asset_symbol === undefined ||
      (estimatedApy !== null &&
        (parseDecimal(estimatedApy) === null ||
          new BigNumber(estimatedApy).isNegative()))
    ) {
      return { status: 'invalid', reason: 'invalid_component_data' };
    }

    parsedComponents.push({ component, allocation });
  }

  return { status: 'ready', components: parsedComponents };
};

const getPositiveComponents = (
  components: ParsedComponent[],
): ParsedComponent[] =>
  components
    .filter(({ allocation }) => allocation.gt(0))
    .sort(compareParsedComponents);

/**
 * Builds a validated and sorted model shared by the composition bar and table.
 *
 * @param components - Components returned by the vault composition API.
 * @returns A ready, empty, or invalid width-independent model.
 */
export const buildVaultCompositionChartModel = (
  components: VaultCompositionResponse['components'],
): VaultCompositionChartModel => {
  const parsedResult = parseVaultCompositionComponents(components);
  if (parsedResult.status === 'invalid') {
    return parsedResult;
  }

  const positiveComponents = getPositiveComponents(parsedResult.components);

  if (positiveComponents.length === 0) {
    return { status: 'empty' };
  }

  const componentsModel: VaultCompositionComponentModel[] =
    positiveComponents.map(({ component }) => ({
      component,
      componentKey: component.component_key,
      allocationFraction: component.allocation_fraction,
    }));

  return {
    status: 'ready',
    components: componentsModel,
    defaultActiveKey: componentsModel[0].componentKey,
  };
};

/**
 * Builds measured horizontal geometry from a width-independent composition model.
 *
 * @param model - Validated composition model.
 * @param width - Measured container width, or null before layout.
 * @returns Bar geometry, or an explicit unmeasured/empty/invalid state.
 */
export const buildVaultCompositionBarModel = (
  model: VaultCompositionChartModel,
  width: number | null,
): VaultCompositionBarModel => {
  if (width === null || !Number.isFinite(width) || width <= 0) {
    return { status: 'unmeasured' };
  }

  if (model.status === 'empty') {
    return { status: 'empty' };
  }

  if (model.status === 'invalid') {
    return { status: 'invalid', reason: 'invalid_data' };
  }

  const segmentCount = model.components.length;
  const totalGap = new BigNumber(
    Math.max(0, segmentCount - 1) * COMPOSITION_BAR_GAP,
  );
  const availableWidth = new BigNumber(width).minus(totalGap);
  const minimumWidth = new BigNumber(MINIMUM_SEGMENT_WIDTH);

  if (availableWidth.lt(minimumWidth.times(segmentCount))) {
    return { status: 'invalid', reason: 'infeasible_geometry' };
  }

  const allocations = model.components.map(
    ({ allocationFraction }) => new BigNumber(allocationFraction),
  );
  const totalAllocation = allocations.reduce(
    (total, allocation) => total.plus(allocation),
    new BigNumber(0),
  );
  const rawWidths = allocations.map((allocation) =>
    allocation.times(availableWidth).dividedBy(totalAllocation),
  );
  const widths = redistributeSegmentWidths(
    rawWidths,
    availableWidth,
    minimumWidth,
  );

  let currentX = new BigNumber(0);
  let previousWidths = new BigNumber(0);
  const segments = model.components.map(
    (component, index): VaultCompositionSegment => {
      const isLast = index === model.components.length - 1;
      const segmentWidth = isLast
        ? new BigNumber(width).minus(totalGap).minus(previousWidths)
        : widths[index];
      const startX = currentX;
      const endX = isLast ? new BigNumber(width) : startX.plus(segmentWidth);

      previousWidths = previousWidths.plus(segmentWidth);
      currentX = endX.plus(COMPOSITION_BAR_GAP);

      return {
        ...component,
        startX: startX.toNumber(),
        endX: endX.toNumber(),
        width: segmentWidth.toNumber(),
      };
    },
  );

  return { status: 'ready', segments, width };
};

/**
 * Returns positive components in the same deterministic order as chart segments.
 *
 * Invalid allocation data returns no components; the chart remains responsible
 * for rendering its existing invalid state.
 *
 * @param components - Components returned by the vault composition API.
 * @returns Positive components ordered for chart and table presentation.
 */
export const getVaultCompositionComponentsInChartOrder = (
  components: VaultCompositionResponse['components'],
): VaultComponent[] => {
  const parsedResult = parseVaultCompositionComponents(components);
  if (parsedResult.status === 'invalid') {
    return [];
  }

  const positiveComponents = getPositiveComponents(parsedResult.components);

  return positiveComponents.map(({ component }) => component);
};

function parseAllocationFraction(value: string): BigNumber | null {
  return parseDecimal(value);
}

function parseDecimal(value: string): BigNumber | null {
  if (!DECIMAL_PATTERN.test(value)) {
    return null;
  }

  const parsed = new BigNumber(value);
  return parsed.isFinite() && !parsed.isNegative() ? parsed : null;
}

function compareParsedComponents(
  first: ParsedComponent,
  second: ParsedComponent,
): number {
  if (first.allocation.gt(second.allocation)) {
    return -1;
  }

  if (first.allocation.lt(second.allocation)) {
    return 1;
  }

  return first.component.component_key < second.component.component_key
    ? -1
    : 1;
}

function redistributeSegmentWidths(
  rawWidths: BigNumber[],
  availableWidth: BigNumber,
  minimumWidth: BigNumber,
): BigNumber[] {
  const clampedWidths = rawWidths.map((width) =>
    width.lt(minimumWidth) ? minimumWidth : width,
  );
  const clampedTotal = clampedWidths.reduce(
    (total, width) => total.plus(width),
    new BigNumber(0),
  );
  const excess = clampedTotal.minus(availableWidth);

  if (!excess.gt(0)) {
    return clampedWidths;
  }

  const capacities = clampedWidths.map((width) => width.minus(minimumWidth));
  const totalCapacity = capacities.reduce(
    (total, capacity) => total.plus(capacity),
    new BigNumber(0),
  );

  return clampedWidths.map((width, index) => {
    if (totalCapacity.isZero()) {
      return minimumWidth;
    }

    return width.minus(
      excess.times(capacities[index]).dividedBy(totalCapacity),
    );
  });
}
