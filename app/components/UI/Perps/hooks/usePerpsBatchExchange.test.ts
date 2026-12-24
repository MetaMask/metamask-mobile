import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { usePerpsBatchExchange } from './usePerpsBatchExchange';
import { selectPerpsProvider } from '../selectors/perpsController';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

describe('usePerpsBatchExchange', () => {
  beforeEach(() => {
    mockUseSelector.mockImplementation((selector) =>
      selector === selectPerpsProvider ? 'aggregated' : undefined,
    );
  });

  it('selects the first venue while rendering rows that arrive later', () => {
    const rows = [{ providerId: 'hyperliquid' as const, id: 'a' }];
    const { result, rerender } = renderHook(
      ({ positions }) => usePerpsBatchExchange(positions),
      { initialProps: { positions: [] as typeof rows } },
    );
    expect(result.current.selectedProviderId).toBeUndefined();

    rerender({ positions: rows });

    expect(result.current.selectedProviderId).toBe('hyperliquid');
    expect(result.current.scopedRows).toEqual(rows);
    expect(result.current.selectedExchangeLabel).toBe('Hyperliquid');
  });

  it('keeps the chosen venue pinned when its rows disappear', () => {
    const rows = [
      { providerId: 'hyperliquid' as const, id: 'a' },
      { providerId: 'lighter' as const, id: 'b' },
    ];
    const { result, rerender } = renderHook(
      ({ positions }) => usePerpsBatchExchange(positions),
      { initialProps: { positions: rows } },
    );

    act(() => {
      result.current.setSelectedProviderId('lighter');
    });
    expect(result.current.scopedRows).toEqual([rows[1]]);

    rerender({ positions: [rows[0]] });

    expect(result.current.selectedProviderId).toBe('lighter');
    expect(result.current.scopedRows).toEqual([]);
    expect(result.current.selectedExchangeLabel).toBe('Lighter');
  });
});
