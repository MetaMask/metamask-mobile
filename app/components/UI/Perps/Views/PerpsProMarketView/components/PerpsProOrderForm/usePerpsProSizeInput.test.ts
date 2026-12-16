import { act, renderHook } from '@testing-library/react-native';
import {
  usePerpsProSizeInput,
  type UsePerpsProSizeInputParams,
} from './usePerpsProSizeInput';

jest.mock('../../../../hooks/usePerpsOrderBookPreferences', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const state: {
    preferences: { currency: 'usd' | 'base'; metric: 'total' };
    notify: () => void;
  } = {
    preferences: { currency: 'usd', metric: 'total' },
    notify: () => undefined,
  };

  return {
    usePerpsOrderBookPreferences: () => {
      const [preferences, setPreferences] = React.useState(state.preferences);

      React.useLayoutEffect(() => {
        state.notify = () => setPreferences(state.preferences);
        return () => {
          state.notify = () => undefined;
        };
      }, []);

      const setOrderBookPreferences = React.useCallback(
        (patch: Partial<typeof state.preferences>) => {
          state.preferences = { ...state.preferences, ...patch };
          setPreferences(state.preferences);
        },
        [],
      );

      return { preferences, setOrderBookPreferences };
    },
    resetTestOrderBookPreferences: () => {
      state.preferences = { currency: 'usd', metric: 'total' };
      state.notify = () => undefined;
    },
    setTestOrderBookPreferences: (patch: Partial<typeof state.preferences>) => {
      state.preferences = { ...state.preferences, ...patch };
      state.notify();
    },
    getTestOrderBookPreferences: () => state.preferences,
  };
});

const {
  resetTestOrderBookPreferences,
  setTestOrderBookPreferences,
  getTestOrderBookPreferences,
} = jest.requireMock('../../../../hooks/usePerpsOrderBookPreferences') as {
  resetTestOrderBookPreferences: () => void;
  setTestOrderBookPreferences: (patch: {
    currency?: 'usd' | 'base';
    metric?: 'total';
  }) => void;
  getTestOrderBookPreferences: () => { currency: 'usd' | 'base' };
};

const mockSetAmount = jest.fn();

const createParams = (
  overrides: Partial<UsePerpsProSizeInputParams> = {},
): UsePerpsProSizeInputParams => ({
  usdAmount: '100',
  setAmount: mockSetAmount,
  assetSymbol: 'BTC',
  effectivePrice: 90000,
  szDecimals: 3,
  maxPossibleAmount: 1000,
  isMaxAmountKnown: true,
  maxDigits: 9,
  ...overrides,
});

describe('usePerpsProSizeInput', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetTestOrderBookPreferences();
  });

  it('preserves venue-owned base intent through blur and live price changes', () => {
    const params = createParams({
      preserveAssetIntent: true,
      effectivePrice: 137.31,
    });
    const { result, rerender } = renderHook(
      (input) => usePerpsProSizeInput(input),
      { initialProps: params },
    );

    act(() => result.current.sizeInput.onToggleDenomination());
    act(() => result.current.sizeInput.onChange('0.123456'));
    act(() => result.current.sizeInput.onBlur());
    rerender({ ...params, effectivePrice: 140.13 });

    expect(result.current.sizeInput.value).toBe('0.123456');
    expect(result.current.exactAssetAmount).toBe('0.123456');
  });

  it('keeps exact base intent and its live USD projection across denomination toggles', () => {
    const params = createParams({
      preserveAssetIntent: true,
      effectivePrice: 137.31,
    });
    const { result, rerender } = renderHook(
      (input) => usePerpsProSizeInput(input),
      { initialProps: params },
    );
    act(() => result.current.sizeInput.onToggleDenomination());
    act(() => result.current.sizeInput.onChange('0.123456'));
    rerender({ ...params, usdAmount: '16.95' });

    act(() => result.current.sizeInput.onToggleDenomination());
    rerender({ ...params, usdAmount: '16.95', effectivePrice: 140.13 });
    act(() => result.current.sizeInput.onBlur());

    expect(result.current.exactAssetAmount).toBe('0.123456');
    expect(result.current.sizeInput.value).toBe('17.3');
    expect(result.current.effectiveUsdAmount).toBe('17.3');
    act(() => result.current.sizeInput.onToggleDenomination());
    expect(result.current.sizeInput.value).toBe('0.123456');
    expect(result.current.exactAssetAmount).toBe('0.123456');
  });

  it.each(['usd edit', 'slider', 'external clamp'] as const)(
    'replaces retained base intent after a %s even while price is unavailable',
    (change) => {
      const params = createParams({
        preserveAssetIntent: true,
        effectivePrice: 137.31,
      });
      const { result, rerender } = renderHook(
        (input) => usePerpsProSizeInput(input),
        { initialProps: params },
      );
      act(() => result.current.sizeInput.onToggleDenomination());
      act(() => result.current.sizeInput.onChange('0.123456'));
      rerender({ ...params, usdAmount: '16.95' });
      act(() => result.current.sizeInput.onToggleDenomination());
      rerender({ ...params, usdAmount: '16.95', effectivePrice: 0 });

      if (change === 'usd edit') {
        act(() => result.current.sizeInput.onChange('10'));
      } else if (change === 'slider') {
        act(() => result.current.sizeSlider.onDragEnd(10));
      }
      rerender({ ...params, usdAmount: '10', effectivePrice: 0 });
      rerender({ ...params, usdAmount: '10' });
      act(() => result.current.sizeInput.onToggleDenomination());

      expect(result.current.exactAssetAmount).toBeUndefined();
      expect(result.current.effectiveUsdAmount).toBe('10');
      expect(result.current.sizeInput.value).toBe('0.072');
    },
  );

  it('keeps a slider selection as a capped quote intent in base denomination', () => {
    const params = createParams({ preserveAssetIntent: true });
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => result.current.sizeInput.onToggleDenomination());
    act(() => result.current.sizeSlider.onValueChange(137));

    expect(result.current.exactAssetAmount).toBeUndefined();
    expect(result.current.effectiveUsdAmount).toBe('137');
  });

  it('keeps the committed slider budget through base blur, price ticks and denomination toggles', () => {
    const params = createParams({ preserveAssetIntent: true });
    const { result, rerender } = renderHook(
      (input) => usePerpsProSizeInput(input),
      { initialProps: params },
    );
    act(() => result.current.sizeInput.onToggleDenomination());
    act(() => result.current.sizeSlider.onDragEnd(137));
    rerender({ ...params, usdAmount: '137' });
    act(() => result.current.sizeInput.onBlur());
    rerender({ ...params, usdAmount: '137', effectivePrice: 95000 });

    expect(result.current.exactAssetAmount).toBeUndefined();
    expect(result.current.effectiveUsdAmount).toBe('137');
    act(() => result.current.sizeInput.onToggleDenomination());
    expect(result.current.sizeInput.value).toBe('137');
    expect(result.current.effectiveUsdAmount).toBe('137');
  });

  it('starts in USD mode with the canonical amount', () => {
    const params = createParams();

    const { result } = renderHook(() => usePerpsProSizeInput(params));

    expect(result.current.sizeInput.value).toBe('100');
    expect(result.current.sizeInput.denomination).toEqual({ unit: 'usd' });
  });

  it('shows the asset ticker without a HIP-3 dex prefix', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ assetSymbol: 'xyz:NVDA' })),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'NVDA',
    });
  });

  it('keeps coin denomination on the next form instance', () => {
    const { result, unmount } = renderHook(() =>
      usePerpsProSizeInput(createParams()),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });

    unmount();
    const nextForm = renderHook(() =>
      usePerpsProSizeInput(createParams({ assetSymbol: 'ETH' })),
    );

    expect(nextForm.result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'ETH',
    });
  });

  it('shows the USD amount until a persisted coin unit can be priced', () => {
    setTestOrderBookPreferences({ currency: 'base' });
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({ usdAmount: '100', effectivePrice: 0 }),
      },
    );

    expect(result.current.sizeInput.value).toBe('100');
    expect(result.current.sizeInput.denomination).toEqual({ unit: 'usd' });
    expect(result.current.effectiveUsdAmount).toBe('100');
    expect(result.current.sizeInput.canToggleDenomination).toBe(false);

    act(() => {
      result.current.sizeInput.onFocus();
    });
    rerender(createParams({ usdAmount: '100', effectivePrice: 50 }));

    expect(result.current.sizeInput.value).toBe('2');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
    expect(result.current.effectiveUsdAmount).toBe('100');
  });

  it('keeps a pre-price USD edit visible until blur projects it into coin', () => {
    setTestOrderBookPreferences({ currency: 'base' });
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({ usdAmount: '100', effectivePrice: 0 }),
      },
    );

    act(() => {
      result.current.sizeInput.onFocus();
      result.current.sizeInput.onChange('40');
    });

    expect(result.current.sizeInput.value).toBe('40');
    expect(result.current.effectiveUsdAmount).toBe('40');

    rerender(createParams({ usdAmount: '40', effectivePrice: 25 }));

    expect(result.current.sizeInput.value).toBe('40');
    expect(result.current.sizeInput.denomination.unit).toBe('usd');

    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('1.6');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
    expect(result.current.effectiveUsdAmount).toBe('40');
  });

  it('projects a blurred pre-price USD edit into coin once the price arrives', () => {
    setTestOrderBookPreferences({ currency: 'base' });
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({ usdAmount: '100', effectivePrice: 0 }),
      },
    );

    act(() => {
      result.current.sizeInput.onFocus();
      result.current.sizeInput.onChange('40');
    });
    rerender(createParams({ usdAmount: '40', effectivePrice: 0 }));
    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('40');
    expect(result.current.sizeInput.denomination.unit).toBe('usd');

    rerender(createParams({ usdAmount: '40', effectivePrice: 25 }));

    expect(result.current.sizeInput.value).toBe('1.6');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
    expect(result.current.effectiveUsdAmount).toBe('40');
  });

  it('keeps a focused USD edit in USD after its echo and the price arrive separately', () => {
    setTestOrderBookPreferences({ currency: 'base' });
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({ usdAmount: '100', effectivePrice: 0 }),
      },
    );

    act(() => {
      result.current.sizeInput.onFocus();
      result.current.sizeInput.onChange('40');
    });
    rerender(createParams({ usdAmount: '40', effectivePrice: 0 }));
    rerender(createParams({ usdAmount: '40', effectivePrice: 25 }));

    expect(result.current.sizeInput.value).toBe('40');
    expect(result.current.sizeInput.denomination.unit).toBe('usd');
    expect(result.current.effectiveUsdAmount).toBe('40');

    act(() => {
      result.current.sizeInput.onChange('405');
    });

    expect(result.current.sizeInput.value).toBe('405');
    expect(result.current.sizeInput.denomination.unit).toBe('usd');
    expect(result.current.effectiveUsdAmount).toBe('405');
  });

  it('keeps an empty USD draft while committing zero', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onChange('');
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(result.current.effectiveUsdAmount).toBe('0');
    expect(mockSetAmount).toHaveBeenCalledWith('0');
  });

  it('normalizes leading zeroes before committing USD', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onChange('00.5');
    });

    expect(result.current.sizeInput.value).toBe('0.5');
    expect(mockSetAmount).toHaveBeenCalledWith('0.5');
  });

  it('normalizes comma decimal input before committing USD', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onChange('00,5');
    });

    expect(result.current.sizeInput.value).toBe('0.5');
    expect(mockSetAmount).toHaveBeenCalledWith('0.5');
  });

  it('rejects USD input beyond two decimal places', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onChange('100.123');
    });

    expect(result.current.sizeInput.value).toBe('100');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('rejects repeated decimal separators without changing the draft', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onChange('1.2.3');
    });

    expect(result.current.sizeInput.value).toBe('100');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('finalizes a trailing USD decimal on blur', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams() },
    );

    act(() => {
      result.current.sizeInput.onChange('12.');
    });

    rerender(createParams({ usdAmount: '12.' }));

    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('12');
    expect(mockSetAmount).toHaveBeenLastCalledWith('12');
  });

  it('does not update USD amount on blur when already finalized', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ usdAmount: '12' })),
    );

    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('12');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('does not leave a pending commit after an unchanged USD blur', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ effectivePrice: 100 }) },
    );

    act(() => {
      result.current.sizeInput.onBlur();
      result.current.sizeInput.onToggleDenomination();
    });
    expect(mockSetAmount).not.toHaveBeenCalled();

    rerender(createParams({ effectivePrice: 200 }));

    expect(result.current.sizeInput.value).toBe('0.5');
  });

  it('keeps a focused asset draft stable across price updates', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ effectivePrice: 100 }) },
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
      result.current.sizeInput.onFocus();
    });
    expect(result.current.sizeInput.value).toBe('1');

    rerender(createParams({ effectivePrice: 200 }));

    expect(result.current.sizeInput.value).toBe('1');
    expect(result.current.effectiveUsdAmount).toBe('100');
  });

  it('disables the unit toggle without a positive price', () => {
    const params = createParams({ effectivePrice: 0 });
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.canToggleDenomination).toBe(false);
    expect(result.current.sizeInput.denomination.unit).toBe('usd');
  });

  it('keeps the asset draft through canonical echoes and empty commits', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ usdAmount: '90000' }) },
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    expect(result.current.sizeInput.value).toBe('1');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });

    act(() => {
      result.current.sizeInput.onChange('0.001');
    });

    expect(mockSetAmount).toHaveBeenLastCalledWith('90');

    rerender(createParams({ usdAmount: '90' }));

    expect(result.current.sizeInput.value).toBe('0.001');

    act(() => {
      result.current.sizeInput.onChange('');
    });

    expect(mockSetAmount).toHaveBeenLastCalledWith('0');

    rerender(createParams({ usdAmount: '0' }));

    expect(result.current.sizeInput.value).toBe('');
    expect(result.current.effectiveUsdAmount).toBe('0');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
    expect(result.current.sizeInput.canToggleDenomination).toBe(true);
  });

  it('projects USD to asset with size-decimal round down', () => {
    const params = createParams({ usdAmount: '100', effectivePrice: 30000 });
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.value).toBe('0.003');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
  });

  it('keeps the asset draft empty after an external canonical reset', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ effectivePrice: 100 }) },
    );
    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    rerender(createParams({ usdAmount: '', effectivePrice: 100 }));

    expect(result.current.sizeInput.denomination.unit).toBe('asset');
    expect(result.current.sizeInput.value).toBe('');
  });

  it('projects an empty USD draft to an empty asset draft', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '', effectivePrice: 100 }),
      ),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.denomination.unit).toBe('asset');
    expect(result.current.sizeInput.value).toBe('');
  });

  it('keeps the USD draft empty when toggling from an empty asset draft', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '', effectivePrice: 100 }),
      ),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    expect(result.current.sizeInput.value).toBe('');

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.denomination.unit).toBe('usd');
    expect(result.current.sizeInput.value).toBe('');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('does not reconvert an unchanged canonical asset draft on blur', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ effectivePrice: 123.456 }) },
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
      result.current.sizeInput.onBlur();
    });

    expect(result.current.effectiveUsdAmount).toBe('100');
    expect(mockSetAmount).not.toHaveBeenCalled();

    rerender(createParams({ effectivePrice: 200 }));

    expect(result.current.sizeInput.value).toBe('0.5');
    expect(result.current.effectiveUsdAmount).toBe('100');
  });

  it('converts a trailing asset decimal on blur before committing USD', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ effectivePrice: 100 })),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('1.');
    });

    // Trailing separator must remain until blur (unlike "1.2." which the
    // normalizer collapses to "1.2" immediately).
    expect(result.current.sizeInput.value).toBe('1.');

    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('1');
    expect(result.current.effectiveUsdAmount).toBe('100');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('projects asset edits to USD rounded to two decimals', () => {
    const params = createParams({ effectivePrice: 123.456, szDecimals: 4 });
    const { result } = renderHook(() => usePerpsProSizeInput(params));
    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    act(() => {
      result.current.sizeInput.onChange('1.2345');
    });

    expect(result.current.sizeInput.value).toBe('1.2345');
    expect(result.current.effectiveUsdAmount).toBe('152.41');
    expect(mockSetAmount).toHaveBeenCalledWith('152.41');
  });

  it('keeps the typed asset size on blur and commits its USD projection', () => {
    const params = createParams({ effectivePrice: 123.456, szDecimals: 4 });
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('1.234');
    });

    expect(result.current.sizeInput.value).toBe('1.234');
    expect(result.current.effectiveUsdAmount).toBe('152.34');

    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('1.234');
    expect(result.current.typedAssetSize).toBe('1.234');
    expect(result.current.effectiveUsdAmount).toBe('152.34');
    expect(mockSetAmount).toHaveBeenLastCalledWith('152.34');
  });

  it('sends the typed coin size when its value is under half a cent per increment', () => {
    const params = createParams({
      assetSymbol: 'PEPE',
      effectivePrice: 0.003,
      szDecimals: 0,
    });
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('3333');
    });
    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('3333');
    expect(result.current.typedAssetSize).toBe('3333');
  });

  it('keeps a typed asset size and re-projects USD when price changes after blur', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({
          usdAmount: '100',
          effectivePrice: 123.456,
          szDecimals: 4,
        }),
      },
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('1.234');
    });
    act(() => {
      result.current.sizeInput.onBlur();
    });

    // Echo the blur commit at the same price first (clears pending internal USD).
    rerender(
      createParams({
        usdAmount: '152.34',
        effectivePrice: 123.456,
        szDecimals: 4,
      }),
    );
    rerender(
      createParams({
        usdAmount: '152.34',
        effectivePrice: 200,
        szDecimals: 4,
      }),
    );

    expect(result.current.sizeInput.value).toBe('1.234');
    expect(result.current.typedAssetSize).toBe('1.234');
    expect(result.current.effectiveUsdAmount).toBe('246.8');
  });

  it('does not report a typed asset size for USD or slider sizes', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ effectivePrice: 100 })),
    );

    act(() => {
      result.current.sizeInput.onChange('50');
    });
    expect(result.current.typedAssetSize).toBeUndefined();

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeSlider.onDragEnd(200);
    });
    expect(result.current.typedAssetSize).toBeUndefined();
  });

  it('preserves dirty asset text when the price changes', () => {
    const initialParams = createParams({ effectivePrice: 100 });
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: initialParams },
    );
    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('1.234');
    });

    // Echo the internal USD commit, then change only the conversion price.
    rerender(createParams({ usdAmount: '123.4', effectivePrice: 200 }));

    expect(result.current.sizeInput.value).toBe('1.234');
    expect(result.current.effectiveUsdAmount).toBe('246.8');
  });

  it('updates a clean asset projection when the price changes', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ effectivePrice: 100 }) },
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    rerender(createParams({ effectivePrice: 200 }));

    expect(result.current.sizeInput.value).toBe('0.5');
  });

  it('updates the USD draft from an external canonical amount', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ usdAmount: '100' }) },
    );

    rerender(createParams({ usdAmount: '250' }));

    expect(result.current.sizeInput.value).toBe('250');
    expect(result.current.effectiveUsdAmount).toBe('250');
  });

  it('shows an order-book fill size in coin instead of the USD projection', () => {
    // 0.00406 BTC at 81,690 reads $331.66, which projects back down to 0.00405.
    setTestOrderBookPreferences({ currency: 'base' });
    const fillParams = { effectivePrice: 81690, szDecimals: 5 };
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ ...fillParams, usdAmount: '' }) },
    );

    rerender(
      createParams({
        ...fillParams,
        usdAmount: '331.66',
        fillAssetAmount: '0.00406',
      }),
    );

    expect(result.current.sizeInput.value).toBe('0.00406');
    expect(result.current.effectiveUsdAmount).toBe('331.66');
  });

  it('projects USD again once the order-book fill no longer applies', () => {
    setTestOrderBookPreferences({ currency: 'base' });
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({
          usdAmount: '331.66',
          effectivePrice: 81690,
          szDecimals: 5,
          fillAssetAmount: '0.00406',
        }),
      },
    );

    rerender(
      createParams({
        usdAmount: '331.66',
        effectivePrice: 82000,
        szDecimals: 5,
      }),
    );

    expect(result.current.sizeInput.value).toBe('0.00404');
  });

  it('resyncs a dirty asset draft when canonical USD is clamped externally', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({
          usdAmount: '100',
          effectivePrice: 100,
          maxPossibleAmount: 1000,
        }),
      },
    );
    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('5');
    });
    rerender(
      createParams({
        usdAmount: '500',
        effectivePrice: 100,
        maxPossibleAmount: 1000,
      }),
    );

    rerender(
      createParams({
        usdAmount: '50',
        effectivePrice: 100,
        maxPossibleAmount: 50,
      }),
    );

    expect(result.current.sizeInput.value).toBe('0.5');
    expect(result.current.effectiveUsdAmount).toBe('50');
  });

  it('toggles an asset draft back to canonical USD', () => {
    const params = createParams({ effectivePrice: 100 });
    const { result } = renderHook(() => usePerpsProSizeInput(params));
    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    act(() => {
      result.current.sizeInput.onChange('1.23');
    });

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.value).toBe('123');
    expect(result.current.sizeInput.denomination.unit).toBe('usd');
    expect(mockSetAmount).toHaveBeenLastCalledWith('123');
  });

  it('syncs the amount-domain slider from typed USD input', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '0', maxPossibleAmount: 43.55 }),
      ),
    );

    act(() => {
      result.current.sizeInput.onChange('10');
    });

    expect(result.current.sizeSlider.value).toBe(10);
    expect(result.current.sizeSlider.maximumValue).toBe(43.55);
    expect(result.current.effectiveUsdAmount).toBe('10');
    expect(mockSetAmount).toHaveBeenCalledWith('10');
  });

  it('updates the slider maximum when maxPossibleAmount changes with leverage', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      {
        initialProps: createParams({
          usdAmount: '10',
          maxPossibleAmount: 43.55,
        }),
      },
    );

    expect(result.current.sizeSlider.value).toBe(10);
    expect(result.current.sizeSlider.maximumValue).toBe(43.55);

    rerender(
      createParams({
        usdAmount: '10',
        maxPossibleAmount: 87.1,
      }),
    );

    expect(result.current.sizeSlider.value).toBe(10);
    expect(result.current.sizeSlider.maximumValue).toBe(87.1);
  });

  it('previews slider USD without committing order state', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));

    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    expect(result.current.sizeSlider.value).toBe(250);
    expect(result.current.sizeInput.value).toBe('250');
    expect(result.current.effectiveUsdAmount).toBe('250');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('clamps non-finite and out-of-range slider values', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onValueChange(Number.NaN);
    });
    expect(result.current.sizeSlider.value).toBe(0);

    act(() => {
      result.current.sizeSlider.onValueChange(1500);
    });
    expect(result.current.sizeSlider.value).toBe(1000);

    act(() => {
      result.current.sizeSlider.onValueChange(-10);
    });
    expect(result.current.sizeSlider.value).toBe(0);
  });

  it('ignores slider cancellation without a preview', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onDragCancel();
    });

    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('ignores slider events with an unknown maximum and keeps typed size', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ isMaxAmountKnown: false, maxPossibleAmount: 0 }),
      ),
    );

    act(() => result.current.sizeInput.onChange('125'));
    act(() => result.current.sizeSlider.onValueChange(0));
    expect(result.current.isAtMaxAmount).toBe(false);
    act(() => result.current.sizeSlider.onDragEnd(0));

    expect(result.current.effectiveUsdAmount).toBe('125');
    expect(result.current.isAtMaxAmount).toBe(false);
    expect(mockSetAmount).toHaveBeenCalledTimes(1);
    expect(mockSetAmount).toHaveBeenCalledWith('125');
  });

  it('discards an in-flight max preview when the quote clears mid-drag', () => {
    const { result, rerender } = renderHook(usePerpsProSizeInput, {
      initialProps: createParams(),
    });
    const slider = result.current.sizeSlider;
    act(() => slider.onValueChange(slider.maximumValue));
    expect(result.current.isAtMaxAmount).toBe(true);

    rerender(createParams({ isMaxAmountKnown: false, maxPossibleAmount: 0 }));
    act(() => slider.onDragEnd(0));
    act(() => result.current.sizeSlider.onDragCancel());

    expect(result.current.commitPendingSliderPreview()).toBe(false);
    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(result.current.effectiveUsdAmount).toBe('100');
    expect(result.current.isAtMaxAmount).toBe(false);
  });

  it('returns a zeroed amount-domain slider when the maximum amount is zero', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ maxPossibleAmount: 0 })),
    );

    expect(result.current.sizeSlider.value).toBe(0);
    expect(result.current.sizeSlider.maximumValue).toBe(0);
  });

  it('clamps the visual slider value above the maximum without rewriting typed input', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '0', maxPossibleAmount: 43.55 }),
      ),
    );

    act(() => {
      result.current.sizeInput.onChange('50');
    });

    expect(result.current.sizeInput.value).toBe('50');
    expect(result.current.effectiveUsdAmount).toBe('50');
    expect(result.current.sizeSlider.value).toBe(43.55);
  });

  it('previews and commits slider values in asset mode', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '100', effectivePrice: 100 }),
      ),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
      result.current.sizeSlider.onValueChange(250);
    });

    expect(result.current.sizeInput.value).toBe('2.5');
    expect(result.current.effectiveUsdAmount).toBe('250');

    act(() => {
      result.current.sizeSlider.onDragEnd(250);
    });

    expect(mockSetAmount).toHaveBeenLastCalledWith('250');
    expect(result.current.sizeInput.value).toBe('2.5');
  });

  it('falls back to the canonical USD amount when asset conversion becomes unavailable', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ usdAmount: '100', effectivePrice: 100 }) },
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });
    rerender(createParams({ usdAmount: '100', effectivePrice: 0 }));

    expect(result.current.sizeInput.canToggleDenomination).toBe(false);
    expect(result.current.effectiveUsdAmount).toBe('100');
  });

  it('commits the slider preview on drag end', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    act(() => {
      result.current.sizeSlider.onDragEnd(250);
    });

    expect(result.current.sizeInput.value).toBe('250');
    expect(mockSetAmount).toHaveBeenCalledWith('250');
  });

  it('preserves explicit maximum-slider intent separately from the floored amount', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ maxPossibleAmount: 1000.75 })),
    );

    act(() => {
      result.current.sizeSlider.onDragEnd(1000.75);
    });

    expect(result.current.sizeInput.value).toBe('1000');
    expect(result.current.isAtMaxAmount).toBe(true);

    act(() => {
      result.current.sizeSlider.onDragEnd(500);
    });

    expect(result.current.isAtMaxAmount).toBe(false);
  });

  it('preserves maximum-slider intent when an external clamp reaches the new maximum', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ preserveMaxIntent: true }) },
    );
    act(() => {
      result.current.sizeSlider.onDragEnd(
        result.current.sizeSlider.maximumValue,
      );
    });

    rerender(
      createParams({
        usdAmount: '900',
        maxPossibleAmount: 900,
        preserveMaxIntent: true,
      }),
    );

    expect(result.current.isAtMaxAmount).toBe(true);
    expect(result.current.effectiveUsdAmount).toBe('900');
  });

  it('clears maximum intent for non-Chase external clamps', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams() },
    );
    act(() => {
      result.current.sizeSlider.onDragEnd(
        result.current.sizeSlider.maximumValue,
      );
    });

    rerender(createParams({ usdAmount: '900', maxPossibleAmount: 900 }));

    expect(result.current.isAtMaxAmount).toBe(false);
  });

  it('clears maximum-slider intent when the available maximum reaches zero', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams() },
    );
    act(() => {
      result.current.sizeSlider.onDragEnd(
        result.current.sizeSlider.maximumValue,
      );
    });

    rerender(createParams({ usdAmount: '0', maxPossibleAmount: 0 }));

    expect(result.current.isAtMaxAmount).toBe(false);
    expect(result.current.effectiveUsdAmount).toBe('0');
  });

  it('clears maximum-slider intent when an interrupted drag previews a smaller amount', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onDragEnd(1000);
      result.current.sizeSlider.onValueChange(500);
      result.current.sizeSlider.onDragCancel();
    });

    expect(result.current.isAtMaxAmount).toBe(false);
    expect(mockSetAmount).toHaveBeenLastCalledWith('500');
  });

  it('clears maximum-slider intent when Place Order flushes a smaller preview', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onDragEnd(1000);
      result.current.sizeSlider.onValueChange(500);
    });

    act(() => {
      result.current.commitPendingSliderPreview();
    });

    expect(result.current.isAtMaxAmount).toBe(false);
    expect(mockSetAmount).toHaveBeenLastCalledWith('500');
  });

  it('clears maximum-slider intent after a manual size edit', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onDragEnd(1000);
      result.current.sizeInput.onChange('250');
    });

    expect(result.current.isAtMaxAmount).toBe(false);
  });

  it('commits the terminal drag value instead of an earlier preview', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    act(() => {
      result.current.sizeSlider.onDragEnd(300);
    });

    expect(result.current.sizeInput.value).toBe('300');
    expect(result.current.effectiveUsdAmount).toBe('300');
    expect(mockSetAmount).toHaveBeenCalledWith('300');
  });

  it('commits the slider preview on drag cancel', () => {
    const params = createParams();
    const { result } = renderHook(() => usePerpsProSizeInput(params));
    act(() => {
      result.current.sizeSlider.onValueChange(750);
    });

    act(() => {
      result.current.sizeSlider.onDragCancel();
    });

    expect(result.current.sizeInput.value).toBe('750');
    expect(mockSetAmount).toHaveBeenCalledWith('750');
  });

  it('clears an interrupted slider preview when keyboard editing starts', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });
    expect(result.current.effectiveUsdAmount).toBe('250');

    act(() => {
      result.current.sizeInput.onFocus();
      result.current.sizeInput.onChange('10');
    });

    expect(result.current.sizeInput.value).toBe('10');
    expect(result.current.effectiveUsdAmount).toBe('10');
    expect(result.current.sizeSlider.value).toBe(10);
  });

  it('clears max intent when focus cancels an interrupted max preview', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onValueChange(
        result.current.sizeSlider.maximumValue,
      );
    });

    expect(result.current.isAtMaxAmount).toBe(true);

    act(() => {
      result.current.sizeInput.onFocus();
    });

    expect(result.current.isAtMaxAmount).toBe(false);
    expect(result.current.effectiveUsdAmount).toBe('100');
  });

  it('preserves max intent after a committed max selection', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeSlider.onDragEnd(
        result.current.sizeSlider.maximumValue,
      );
      result.current.sizeInput.onFocus();
    });

    expect(result.current.isAtMaxAmount).toBe(true);
  });

  it('preserves an interrupted preview when a keyboard edit is rejected', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    act(() => {
      result.current.sizeInput.onChange('1.2.3');
    });

    expect(result.current.sizeInput.value).toBe('250');
    expect(result.current.effectiveUsdAmount).toBe('250');
  });

  it('clears an interrupted slider preview when denomination changes', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '100', effectivePrice: 100 }),
      ),
    );
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.value).toBe('1');
    expect(result.current.effectiveUsdAmount).toBe('100');
    expect(result.current.sizeSlider.value).toBe(100);
  });

  it('clears an interrupted slider preview for an external canonical clamp', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ usdAmount: '100' }) },
    );
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    rerender(createParams({ usdAmount: '50', maxPossibleAmount: 50 }));

    expect(result.current.sizeInput.value).toBe('50');
    expect(result.current.effectiveUsdAmount).toBe('50');
    expect(result.current.sizeSlider.value).toBe(50);
  });

  it('flushes a pending slider preview exactly once', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));
    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    let didCommit = false;
    act(() => {
      didCommit = result.current.commitPendingSliderPreview();
    });

    expect(didCommit).toBe(true);
    expect(mockSetAmount).toHaveBeenCalledWith('250');
    expect(result.current.commitPendingSliderPreview()).toBe(false);
  });

  it('clears an equal slider preview without reporting a canonical commit', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));
    act(() => {
      result.current.sizeSlider.onValueChange(100);
    });

    let didCommit = true;
    act(() => {
      didCommit = result.current.commitPendingSliderPreview();
    });

    expect(didCommit).toBe(false);
    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(result.current.commitPendingSliderPreview()).toBe(false);
  });

  it('keeps the size field empty while the slider still moves', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ keepSizeEmpty: true })),
    );

    act(() => {
      result.current.sizeSlider.onValueChange(250);
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(result.current.effectiveUsdAmount).toBe('0');
    expect(result.current.sizeSlider.value).toBe(250);
    expect(result.current.sizeSlider.maximumValue).toBe(1000);
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('does not commit slider drags while the size field is kept empty', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ keepSizeEmpty: true })),
    );

    act(() => {
      result.current.sizeSlider.onValueChange(250);
      result.current.sizeSlider.onDragEnd(250);
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(result.current.sizeSlider.value).toBe(250);
    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(result.current.commitPendingSliderPreview()).toBe(false);
  });

  it('reverts visual-only slider movement on drag cancel while size stays empty', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ keepSizeEmpty: true })),
    );

    act(() => {
      result.current.sizeSlider.onValueChange(250);
      result.current.sizeSlider.onDragCancel();
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(result.current.sizeSlider.value).toBe(0);
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('ignores typed size while the size field is kept empty', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(createParams({ keepSizeEmpty: true })),
    );

    act(() => {
      result.current.sizeInput.onChange('50');
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('does not commit a stale draft on blur after size is kept empty', () => {
    const { result, rerender } = renderHook(
      (params: UsePerpsProSizeInputParams) => usePerpsProSizeInput(params),
      { initialProps: createParams({ usdAmount: '100' }) },
    );

    act(() => {
      result.current.sizeInput.onFocus();
    });
    rerender(createParams({ usdAmount: '0', keepSizeEmpty: true }));

    act(() => {
      result.current.sizeInput.onBlur();
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('does not commit on denomination toggle while the size field is kept empty', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({ usdAmount: '100', keepSizeEmpty: true }),
      ),
    );

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(result.current.sizeInput.value).toBe('');
    expect(result.current.sizeInput.denomination).toEqual({ unit: 'usd' });
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('opens in the saved order-book coin denomination', () => {
    setTestOrderBookPreferences({ currency: 'base' });

    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({
          usdAmount: '100',
          effectivePrice: 100,
          szDecimals: 2,
        }),
      ),
    );

    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
    expect(result.current.sizeInput.value).toBe('1');
  });

  it('writes the shared order-book currency when size denomination toggles', () => {
    const { result } = renderHook(() => usePerpsProSizeInput(createParams()));

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(getTestOrderBookPreferences().currency).toBe('base');
    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });

    act(() => {
      result.current.sizeInput.onToggleDenomination();
    });

    expect(getTestOrderBookPreferences().currency).toBe('usd');
    expect(result.current.sizeInput.denomination).toEqual({ unit: 'usd' });
  });

  it('converts the size draft when the order-book currency changes', () => {
    const { result } = renderHook(() =>
      usePerpsProSizeInput(
        createParams({
          usdAmount: '100',
          effectivePrice: 100,
          szDecimals: 2,
        }),
      ),
    );

    act(() => {
      setTestOrderBookPreferences({ currency: 'base' });
    });

    expect(result.current.sizeInput.denomination).toEqual({
      unit: 'asset',
      symbol: 'BTC',
    });
    expect(result.current.sizeInput.value).toBe('1');

    act(() => {
      setTestOrderBookPreferences({ currency: 'usd' });
    });

    expect(result.current.sizeInput.denomination).toEqual({ unit: 'usd' });
    expect(result.current.sizeInput.value).toBe('100');
  });
});
