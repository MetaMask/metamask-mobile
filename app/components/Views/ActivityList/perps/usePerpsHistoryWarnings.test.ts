import { renderHook, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { strings } from '../../../../../locales/i18n';
import {
  ActivityTypeFilter,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../../ActivityScreen/types';
import { usePerpsHistoryWarnings } from './usePerpsHistoryWarnings';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(() => true),
}));

const genericWarning = strings('activity_view.perps_history_unavailable');
const hyperliquidWarning = strings('activity_view.perps_venue_unavailable', {
  venue: 'HyperLiquid',
});

const baseProps: Parameters<typeof usePerpsHistoryWarnings>[0] = {
  typeFilter: ActivityTypeFilter.Perps,
  isLoading: false,
  historyFailures: [],
  error: null,
};

describe('usePerpsHistoryWarnings', () => {
  let announce: jest.SpiedFunction<
    typeof AccessibilityInfo.announceForAccessibility
  >;

  beforeEach(() => {
    jest.mocked(useIsFocused).mockReturnValue(true);
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  });

  afterEach(() => {
    announce.mockRestore();
  });

  it('returns no warnings outside the Perps filter', () => {
    const { result } = renderHook(() =>
      usePerpsHistoryWarnings({
        ...baseProps,
        typeFilter: ActivityTypeFilter.Transactions,
        error: 'read failed',
      }),
    );

    expect(result.current.warnings).toEqual([]);
  });

  it('returns no warnings while the list is loading', () => {
    const { result } = renderHook(() =>
      usePerpsHistoryWarnings({
        ...baseProps,
        isLoading: true,
        error: 'read failed',
      }),
    );

    expect(result.current.warnings).toEqual([]);
  });

  it('maps a venue failure to a venue warning and a list error to the generic warning', () => {
    const { result } = renderHook(() =>
      usePerpsHistoryWarnings({
        ...baseProps,
        historyFailures: [{ source: 'userHistory', providerId: 'hyperliquid' }],
        error: 'read failed',
      }),
    );

    expect(result.current.warnings).toEqual([
      { key: 'hyperliquid', title: hyperliquidWarning },
      { key: 'perps-history', title: genericWarning },
    ]);
  });

  it('keeps only failures that affect the selected sub-filter', () => {
    const { result } = renderHook(() =>
      usePerpsHistoryWarnings({
        ...baseProps,
        subFilterKinds: new Set(['perpsAddFunds']),
        historyFailures: [
          { source: 'funding', providerId: 'lighter' },
          { source: 'userHistory', providerId: 'hyperliquid' },
        ],
      }),
    );

    expect(result.current.warnings).toEqual([
      { key: 'hyperliquid', title: hyperliquidWarning },
    ]);
  });

  it('announces a warning once while it stays visible and again after it clears', async () => {
    const failed: typeof baseProps = {
      ...baseProps,
      historyFailures: [{ source: 'userHistory' }],
    };
    const { rerender } = renderHook(
      (props: typeof baseProps) => usePerpsHistoryWarnings(props),
      { initialProps: failed },
    );

    await waitFor(() => expect(announce).toHaveBeenCalledWith(genericWarning));
    expect(announce).toHaveBeenCalledTimes(1);

    rerender(failed);
    expect(announce).toHaveBeenCalledTimes(1);

    rerender(baseProps);
    rerender(failed);
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(2));
  });

  it('does not announce while the list is not focused', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    renderHook(() =>
      usePerpsHistoryWarnings({
        ...baseProps,
        historyFailures: [{ source: 'userHistory' }],
      }),
    );

    expect(announce).not.toHaveBeenCalled();
  });
});
