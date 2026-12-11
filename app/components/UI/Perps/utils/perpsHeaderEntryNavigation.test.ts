import Routes from '../../../../constants/navigation/Routes';
import { resolvePerpsHeaderEntryTarget } from './perpsHeaderEntryNavigation';

describe('resolvePerpsHeaderEntryTarget', () => {
  it('keeps casual mode on Perps Home', () => {
    expect(
      resolvePerpsHeaderEntryTarget({
        isEligible: false,
        watchlistCount: 2,
        extraParams: { source: 'home_section' },
      }),
    ).toEqual({
      screen: Routes.PERPS.PERPS_HOME,
      params: { source: 'home_section' },
    });
  });

  it('opens the Watchlist tab for a Pro user with a non-empty watchlist', () => {
    expect(
      resolvePerpsHeaderEntryTarget({
        isEligible: true,
        watchlistCount: 1,
        extraParams: { source: 'home_section' },
      }),
    ).toEqual({
      screen: Routes.PERPS.MARKET_LIST,
      params: {
        source: 'home_section',
        showWatchlistOnly: true,
      },
    });
  });

  it('opens All when the watchlist feature is off even if symbols are saved', () => {
    expect(
      resolvePerpsHeaderEntryTarget({
        isEligible: true,
        watchlistCount: 2,
        isWatchlistEnabled: false,
        extraParams: { source: 'home_section' },
      }),
    ).toEqual({
      screen: Routes.PERPS.MARKET_LIST,
      params: {
        source: 'home_section',
        showWatchlistOnly: false,
        defaultMarketTypeFilter: 'all',
      },
    });
  });

  it('opens the All tab for a Pro user with an empty watchlist', () => {
    expect(
      resolvePerpsHeaderEntryTarget({
        isEligible: true,
        watchlistCount: 0,
        extraParams: { button_location: 'perps_section_header' },
      }),
    ).toEqual({
      screen: Routes.PERPS.MARKET_LIST,
      params: {
        button_location: 'perps_section_header',
        showWatchlistOnly: false,
        defaultMarketTypeFilter: 'all',
      },
    });
  });
});
