import { renderHook } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import {
  PERPS_EVENT_PROPERTY,
  type MarketInfo,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { PERPS_TRADE_ON_INTERACTION } from '../constants/perpsAnalytics';
import { useLeverageExchangePromptDismissal } from './useLeverageExchangePromptDismissal';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import { usePerpsLeverageExchangePrompt } from './usePerpsLeverageExchangePrompt';
import { usePerpsMarketData } from './usePerpsMarketData';
import { usePerpsOtherVenueMarket } from './usePerpsOtherVenueMarket';
import { usePerpsProvider } from './usePerpsProvider';

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));
jest.mock('./useLeverageExchangePromptDismissal', () => ({
  useLeverageExchangePromptDismissal: jest.fn(),
}));
jest.mock('./usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(),
}));
jest.mock('./usePerpsMarketData', () => ({
  usePerpsMarketData: jest.fn(),
}));
jest.mock('./usePerpsOtherVenueMarket', () => ({
  usePerpsOtherVenueMarket: jest.fn(),
}));
jest.mock('./usePerpsProvider', () => ({
  usePerpsProvider: jest.fn(),
}));

const mockSetParams = jest.fn();
const mockTrack = jest.fn();
const mockDismiss = jest.fn();

const lighterEth = {
  symbol: 'ETH',
  providerId: 'lighter',
} as PerpsMarketData;

const lighterMarketInfo: MarketInfo = {
  name: 'ETH',
  maxLeverage: 50,
  szDecimals: 4,
  marginTableId: 1,
  providerId: 'lighter',
};

const arrange = ({
  otherVenueMarket = lighterEth,
  marketData = lighterMarketInfo,
  isDismissed = false,
}: {
  otherVenueMarket?: PerpsMarketData;
  marketData?: MarketInfo | null;
  isDismissed?: boolean;
} = {}) => {
  jest.mocked(usePerpsOtherVenueMarket).mockReturnValue({
    marketKey: 'eth',
    otherVenueMarket,
    otherVenuePosition: undefined,
  });
  jest.mocked(usePerpsMarketData).mockReturnValue({
    marketData,
    isLoading: false,
  } as ReturnType<typeof usePerpsMarketData>);
  jest.mocked(useLeverageExchangePromptDismissal).mockReturnValue({
    isDismissed,
    dismiss: mockDismiss,
  });
};

const renderPrompt = (enabled = true) =>
  renderHook(() =>
    usePerpsLeverageExchangePrompt({
      asset: 'ETH',
      providerId: 'hyperliquid',
      enabled,
    }),
  );

describe('usePerpsLeverageExchangePrompt', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useNavigation).mockReturnValue({ setParams: mockSetParams });
    jest.mocked(usePerpsEventTracking).mockReturnValue({ track: mockTrack });
    jest.mocked(usePerpsProvider).mockReturnValue({
      isMultiProviderEnabled: true,
    } as ReturnType<typeof usePerpsProvider>);
  });

  it('offers the other exchange when it lists the same symbol', () => {
    arrange();

    const { result } = renderPrompt();

    expect(result.current).toStrictEqual({
      otherProviderId: 'lighter',
      otherMaxLeverage: 50,
      onSwitch: expect.any(Function),
      onDismiss: mockDismiss,
    });
    expect(usePerpsMarketData).toHaveBeenCalledWith({
      asset: 'ETH',
      providerId: 'lighter',
    });
  });

  it('moves the order to the other exchange with its leverage and size precision', () => {
    arrange();
    const { result } = renderPrompt();

    result.current?.onSwitch();

    expect(mockSetParams).toHaveBeenCalledWith({
      providerId: 'lighter',
      defaultMaxLeverage: 50,
      defaultSzDecimals: 4,
    });
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_TRADE_ON_INTERACTION.VENUE_CHANGED,
        [PERPS_EVENT_PROPERTY.PROVIDER]: 'lighter',
        [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
      },
    );
  });

  it('does not offer or look up an exchange that uses another symbol', () => {
    arrange({
      otherVenueMarket: { ...lighterEth, symbol: '1000ETH' },
    });

    const { result } = renderPrompt();

    expect(result.current).toBeUndefined();
    expect(usePerpsMarketData).toHaveBeenCalledWith({
      asset: '',
      providerId: undefined,
    });
  });

  it('does not look for the other exchange until enabled', () => {
    arrange();

    renderPrompt(false);

    expect(usePerpsOtherVenueMarket).toHaveBeenCalledWith({
      market: undefined,
    });
  });

  it('ignores market data from a different exchange', () => {
    arrange({
      marketData: { ...lighterMarketInfo, providerId: 'hyperliquid' },
    });

    const { result } = renderPrompt();

    expect(result.current).toBeUndefined();
  });

  it('hides the prompt once dismissed', () => {
    arrange({ isDismissed: true });

    const { result } = renderPrompt();

    expect(result.current).toBeUndefined();
  });
});
