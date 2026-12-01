import type {
  VaultCompositionComponent,
  VaultCompositionResponse,
} from '../../../../types/moneyVaultComposition';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import { mockTheme } from '../../../../../../../util/theme';
import {
  buildVaultCompositionBarModel,
  buildVaultCompositionChartModel,
  getVaultCompositionComponentKeyAtPoint,
  getVaultCompositionComponentColor,
  getVaultCompositionComponentsInChartOrder,
} from './MoneyVaultCompositionChart.utils';

const createComponent = (
  overrides: Partial<VaultCompositionComponent> = {},
): VaultCompositionComponent =>
  createVaultCompositionComponent({
    allocation_fraction: '0.38',
    ...overrides,
  });

const createComponents = (
  components: VaultCompositionComponent[],
): VaultCompositionResponse['components'] => components;

describe('buildVaultCompositionChartModel', () => {
  it('builds one component for one positive allocation', () => {
    const result = buildVaultCompositionChartModel(
      createComponents([createComponent()]),
    );

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') {
      return;
    }

    expect(result.components).toHaveLength(1);
    expect(result.defaultActiveKey).toBe('direct_idle_musd');
    expect(result.components[0]).toEqual(
      expect.objectContaining({
        componentKey: 'direct_idle_musd',
        allocationFraction: '0.38',
      }),
    );
  });

  it('sorts components by true allocation descending, then component key', () => {
    const result = buildVaultCompositionChartModel(
      createComponents([
        createComponent({
          component_key: 'morpho_v2_musd',
          allocation_fraction: '0.30000000000000000001',
        }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.38',
        }),
        createComponent({
          component_key: 'direct_idle_musd',
          allocation_fraction: '0.30000000000000000000',
        }),
        createComponent({
          component_key: 'aave_v3_musd',
          allocation_fraction: '0',
        }),
      ]),
    );

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') {
      return;
    }

    expect(result.components.map(({ componentKey }) => componentKey)).toEqual([
      'direct_idle_usdc',
      'morpho_v2_musd',
      'direct_idle_musd',
    ]);
  });

  it('keeps allocation parsing independent from measured width', () => {
    const result = buildVaultCompositionChartModel(
      createComponents([
        createComponent({
          component_key: 'direct_idle_musd',
          allocation_fraction: '0.333333333333333333333333333333',
        }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.333333333333333333333333333334',
        }),
        createComponent({
          component_key: 'aave_v3_musd',
          allocation_fraction: '0.333333333333333333333333333333',
        }),
      ]),
    );

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') {
      return;
    }

    expect(result.components).toHaveLength(3);
    expect(buildVaultCompositionBarModel(result, null)).toEqual({
      status: 'unmeasured',
    });
  });

  it('clamps tiny positive allocations to the minimum segment width', () => {
    const result = buildVaultCompositionChartModel(
      createComponents([
        createComponent({
          component_key: 'direct_idle_musd',
          allocation_fraction: '0.0000000000000000000001',
        }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.9999999999999999999999',
        }),
      ]),
    );

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') {
      return;
    }

    const bar = buildVaultCompositionBarModel(result, 100);

    expect(bar.status).toBe('ready');
    if (bar.status !== 'ready') {
      return;
    }

    const tinySegment = bar.segments.find(
      ({ componentKey }) => componentKey === 'direct_idle_musd',
    );

    expect(tinySegment?.width).toBeGreaterThanOrEqual(4);
  });

  it('returns empty when all allocations are zero', () => {
    const result = buildVaultCompositionChartModel(
      createComponents([
        createComponent({ allocation_fraction: '0' }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.000',
        }),
      ]),
    );

    expect(result).toEqual({ status: 'empty' });
  });

  it.each([
    [
      'duplicate component keys',
      [createComponent(), createComponent({ allocation_fraction: '0.62' })],
    ],
    [
      'malformed fractions',
      [createComponent({ allocation_fraction: 'not-a-decimal' })],
    ],
    ['negative fractions', [createComponent({ allocation_fraction: '-0.1' })]],
  ])('returns invalid for %s', (_description, components) => {
    expect(
      buildVaultCompositionChartModel(createComponents(components)),
    ).toEqual(expect.objectContaining({ status: 'invalid' }));
  });

  it('returns invalid bar geometry when positive minimums and gaps cannot fit', () => {
    const components = Array.from({ length: 91 }, (_, index) =>
      createComponent({
        component_key:
          `runtime_component_${index}` as VaultCompositionComponent['component_key'],
        allocation_fraction: '1',
      }),
    );

    const model = buildVaultCompositionChartModel(createComponents(components));

    expect(model.status).toBe('ready');
    expect(buildVaultCompositionBarModel(model, 500)).toEqual({
      status: 'invalid',
      reason: 'infeasible_geometry',
    });
  });
});

describe('buildVaultCompositionBarModel', () => {
  it.each([null, 0, -10])('treats width %s as unmeasured', (width) => {
    const model = buildVaultCompositionChartModel(
      createComponents([createComponent()]),
    );

    expect(buildVaultCompositionBarModel(model, width)).toEqual({
      status: 'unmeasured',
    });
  });

  it('returns empty without geometry for empty data', () => {
    expect(buildVaultCompositionBarModel({ status: 'empty' }, 100)).toEqual({
      status: 'empty',
    });
  });

  it('returns invalid data without geometry for invalid data', () => {
    expect(
      buildVaultCompositionBarModel(
        { status: 'invalid', reason: 'invalid_allocation_fraction' },
        100,
      ),
    ).toEqual({ status: 'invalid', reason: 'invalid_data' });
  });

  it('assigns exact-fit widths and gaps across one or more segments', () => {
    const model = buildVaultCompositionChartModel(
      createComponents([
        createComponent({ allocation_fraction: '0.5' }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.5',
        }),
      ]),
    );

    const bar = buildVaultCompositionBarModel(model, 100);

    expect(bar).toEqual(
      expect.objectContaining({
        status: 'ready',
        width: 100,
      }),
    );
    if (bar.status !== 'ready') {
      return;
    }

    expect(bar.segments.map(({ width }) => width)).toEqual([48, 48]);
    expect(bar.segments.map(({ startX, endX }) => [startX, endX])).toEqual([
      [0, 48],
      [52, 100],
    ]);
  });

  it('uses full measured width for a single segment without gaps', () => {
    const model = buildVaultCompositionChartModel(
      createComponents([createComponent()]),
    );
    const bar = buildVaultCompositionBarModel(model, 198);

    expect(bar).toEqual(
      expect.objectContaining({
        status: 'ready',
        width: 198,
      }),
    );
    if (bar.status !== 'ready') {
      return;
    }

    expect(bar.segments[0]).toEqual(
      expect.objectContaining({
        startX: 0,
        endX: 198,
        width: 198,
      }),
    );
  });

  it('assigns final-pixel remainder to the final segment', () => {
    const model = buildVaultCompositionChartModel(
      createComponents([
        createComponent({ allocation_fraction: '1' }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '2',
        }),
        createComponent({
          component_key: 'aave_v3_musd',
          allocation_fraction: '3',
        }),
      ]),
    );

    const bar = buildVaultCompositionBarModel(model, 101);

    expect(bar.status).toBe('ready');
    if (bar.status !== 'ready') {
      return;
    }

    expect(bar.segments.at(-1)?.endX).toBe(101);
    expect(
      bar.segments.reduce((total, { width }) => total + width, 0) + 2 * 4,
    ).toBe(101);
  });

  it('selects painted regions and ignores gaps and outside bounds', () => {
    const model = buildVaultCompositionChartModel(
      createComponents([
        createComponent({ allocation_fraction: '0.5' }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.5',
        }),
      ]),
    );
    const bar = buildVaultCompositionBarModel(model, 100);

    expect(bar.status).toBe('ready');
    if (bar.status !== 'ready') {
      return;
    }

    expect(getVaultCompositionComponentKeyAtPoint(10, bar.segments)).toBe(
      'direct_idle_musd',
    );
    expect(getVaultCompositionComponentKeyAtPoint(50, bar.segments)).toBeNull();
    expect(getVaultCompositionComponentKeyAtPoint(60, bar.segments)).toBe(
      'direct_idle_usdc',
    );
    expect(getVaultCompositionComponentKeyAtPoint(-1, bar.segments)).toBeNull();
    expect(
      getVaultCompositionComponentKeyAtPoint(101, bar.segments),
    ).toBeNull();
  });
});

describe('getVaultCompositionComponentsInChartOrder', () => {
  it('filters zero allocations and sorts positive allocations', () => {
    const result = getVaultCompositionComponentsInChartOrder(
      createComponents([
        createComponent({
          component_key: 'aave_v3_musd',
          allocation_fraction: '0.2',
        }),
        createComponent({
          component_key: 'direct_idle_usdc',
          allocation_fraction: '0.8',
        }),
        createComponent({
          component_key: 'morpho_v2_musd',
          allocation_fraction: '0',
        }),
      ]),
    );

    expect(
      result.map(({ component_key: componentKey }) => componentKey),
    ).toEqual(['direct_idle_usdc', 'aave_v3_musd']);
  });

  it('returns no components when allocation data is invalid', () => {
    const result = getVaultCompositionComponentsInChartOrder(
      createComponents([
        createComponent({ allocation_fraction: 'not-a-decimal' }),
      ]),
    );

    expect(result).toEqual([]);
  });
});

describe('getVaultCompositionComponentColor', () => {
  it('uses the shared theme color for known component keys', () => {
    const result = getVaultCompositionComponentColor(
      'aave_v3_musd',
      mockTheme.colors,
    );

    expect(result).toBe(mockTheme.colors.info.default);
  });

  it('keeps fallback colors stable for unknown component keys', () => {
    const firstResult = getVaultCompositionComponentColor(
      'future_component',
      mockTheme.colors,
    );
    const secondResult = getVaultCompositionComponentColor(
      'future_component',
      mockTheme.colors,
    );

    expect(secondResult).toBe(firstResult);
  });
});
