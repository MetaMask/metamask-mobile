import { renderHook } from '@testing-library/react-native';
import { PerpsMode } from '@metamask/perps-controller';
import {
  selectPerpsProModeEnabledFlag,
  selectPerpsWatchlistEnabledFlag,
} from '../selectors/featureFlags';
import {
  selectPerpsMode,
  selectPerpsWatchlistMarkets,
} from '../selectors/perpsController';
import Routes from '../../../../constants/navigation/Routes';
import { usePerpsHeaderEntryNavigation } from './usePerpsHeaderEntryNavigation';

const mockUseSelector = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => mockUseSelector(selector),
}));

const mockSelectors = ({
  isProModeEnabled = false,
  isWatchlistEnabled = true,
  perpsMode = PerpsMode.Lite,
  watchlist = [] as string[],
}: {
  isProModeEnabled?: boolean;
  isWatchlistEnabled?: boolean;
  perpsMode?: PerpsMode;
  watchlist?: string[];
} = {}) => {
  mockUseSelector.mockImplementation((selector: unknown) => {
    if (selector === selectPerpsProModeEnabledFlag) return isProModeEnabled;
    if (selector === selectPerpsWatchlistEnabledFlag) return isWatchlistEnabled;
    if (selector === selectPerpsMode) return perpsMode;
    if (selector === selectPerpsWatchlistMarkets) return watchlist;
    return undefined;
  });
};

describe('usePerpsHeaderEntryNavigation', () => {
  beforeEach(() => {
    mockSelectors();
  });

  it('keeps a Lite user on Perps Home', () => {
    const { result } = renderHook(() => usePerpsHeaderEntryNavigation());

    expect(result.current.getTarget({ source: 'home_section' })).toEqual({
      screen: Routes.PERPS.PERPS_HOME,
      params: { source: 'home_section' },
    });
  });

  it('opens the market list on Watchlist for a Pro user with saved symbols', () => {
    mockSelectors({
      isProModeEnabled: true,
      perpsMode: PerpsMode.Pro,
      watchlist: ['ETH'],
    });

    const { result } = renderHook(() => usePerpsHeaderEntryNavigation());

    expect(result.current.getTarget({ source: 'home_section' })).toEqual({
      screen: Routes.PERPS.MARKET_LIST,
      params: { source: 'home_section', showWatchlistOnly: true },
    });
  });

  it('uses the Pro switch target even while the current mode is still Lite', () => {
    const { result } = renderHook(() => usePerpsHeaderEntryNavigation());

    expect(result.current.getProSwitchTarget({ source: 'perps_home' })).toEqual(
      {
        screen: Routes.PERPS.MARKET_LIST,
        params: {
          source: 'perps_home',
          showWatchlistOnly: false,
          defaultMarketTypeFilter: 'all',
        },
      },
    );
  });
});
