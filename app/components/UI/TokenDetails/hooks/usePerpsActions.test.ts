import { renderHook } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import { usePerpsActions } from './usePerpsActions';
import { usePerpsMarketForAsset } from '../../Perps/hooks/usePerpsMarketForAsset';
import { useIsPerpsProModeActive } from '../../Perps/utils/perpsModeSwitch';
import Routes from '../../../../constants/navigation/Routes';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock('../../Perps/hooks/usePerpsMarketForAsset', () => ({
  usePerpsMarketForAsset: jest.fn(),
}));

jest.mock('../../Perps/utils/perpsModeSwitch', () => ({
  useIsPerpsProModeActive: jest.fn(),
}));

const mockNavigate = jest.fn();
const mockUseNavigation = jest.mocked(useNavigation);
const mockUsePerpsMarketForAsset = jest.mocked(usePerpsMarketForAsset);
const mockUseIsPerpsProModeActive = jest.mocked(useIsPerpsProModeActive);

const mockSelectPerpsEnabledFlag = jest.fn(() => true);
jest.mock('../../Perps/selectors/featureFlags', () => ({
  ...jest.requireActual('../../Perps/selectors/featureFlags'),
  selectPerpsEnabledFlag: () => mockSelectPerpsEnabledFlag(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: () => unknown) => selector(),
  useStore: () => ({ getState: () => ({}) }),
}));

describe('usePerpsActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectPerpsEnabledFlag.mockReturnValue(true);
    mockUseIsPerpsProModeActive.mockReturnValue(false);
    mockUseNavigation.mockReturnValue({ navigate: mockNavigate } as never);
  });

  it('returns undefined handlePerpsAction when no market exists', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: false,
      marketData: null,
      isLoading: false,
      error: null,
    });

    // Act
    const { result } = renderHook(() => usePerpsActions({ symbol: 'USDC' }));

    // Assert
    expect(result.current.handlePerpsAction).toBeUndefined();
    expect(result.current.hasPerpsMarket).toBe(false);
  });

  it('returns handlePerpsAction when market exists', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: {
        symbol: 'ETH',
        name: 'ETH',
        maxLeverage: '50x',
        price: '',
        change24h: '',
        change24hPercent: '',
        volume: '',
      },
      isLoading: false,
      error: null,
    });

    // Act
    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    // Assert
    expect(result.current.handlePerpsAction).toEqual(expect.any(Function));
    expect(result.current.hasPerpsMarket).toBe(true);
  });

  it('navigates to PerpsOrderRedirect with long direction', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: {
        symbol: 'ETH',
        name: 'ETH',
        maxLeverage: '50x',
        price: '',
        change24h: '',
        change24hPercent: '',
        volume: '',
      },
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    // Act
    result.current.handlePerpsAction?.('long');

    // Assert
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.ORDER_REDIRECT,
      params: expect.objectContaining({
        direction: 'long',
        asset: 'ETH',
      }),
    });
  });

  it('navigates to PerpsOrderRedirect with short direction', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: {
        symbol: 'BTC',
        name: 'BTC',
        maxLeverage: '40x',
        price: '',
        change24h: '',
        change24hPercent: '',
        volume: '',
      },
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => usePerpsActions({ symbol: 'BTC' }));

    // Act
    result.current.handlePerpsAction?.('short');

    // Assert
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.ORDER_REDIRECT,
      params: expect.objectContaining({
        direction: 'short',
        asset: 'BTC',
      }),
    });
  });

  it('opens the Trade sheet over Token Details', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: {
        symbol: 'ETH',
        name: 'ETH',
        maxLeverage: '50x',
        price: '',
        change24h: '',
        change24hPercent: '',
        volume: '',
      },
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    // Act
    result.current.handlePerpsAction?.('long');

    // Assert
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.ORDER_REDIRECT,
      params: {
        direction: 'long',
        asset: 'ETH',
        stayOnCurrentScreen: true,
      },
    });
  });

  it('opens the Pro market with the side preselected while Pro mode is active', () => {
    // Arrange
    mockUseIsPerpsProModeActive.mockReturnValue(true);
    const marketData = {
      symbol: 'ETH',
      name: 'ETH',
      maxLeverage: '50x',
      price: '',
      change24h: '',
      change24hPercent: '',
      volume: '',
    };
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData,
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    // Act
    result.current.handlePerpsAction?.('short');

    // Assert
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: expect.objectContaining({
        market: marketData,
        direction: 'short',
      }),
    });
  });

  it('passes an empty symbol to usePerpsMarketForAsset when symbol is null', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: false,
      marketData: null,
      isLoading: false,
      error: null,
    });

    // Act
    renderHook(() => usePerpsActions({ symbol: null }));

    // Assert
    expect(mockUsePerpsMarketForAsset).toHaveBeenCalledWith('', false);
  });

  it('does not navigate when marketData is null even if called', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: null,
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    // Act - handlePerpsAction is defined since hasPerpsMarket=true, but marketData is null
    // The internal navigateToOrder should bail early
    if (result.current.handlePerpsAction) {
      result.current.handlePerpsAction('long');
    }

    // Assert
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('forwards isLoading and error from usePerpsMarketForAsset', () => {
    // Arrange
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: false,
      marketData: null,
      isLoading: true,
      error: 'Network error',
    });

    // Act
    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    // Assert
    expect(result.current.isLoading).toBe(true);
    expect(result.current.error).toBe('Network error');
  });
  describe('RWA tokens', () => {
    beforeEach(() => {
      mockUsePerpsMarketForAsset.mockReturnValue({
        hasPerpsMarket: false,
        marketData: null,
        isLoading: false,
        error: null,
      });
    });

    it('matches HIP-3 markets by the token rwaData ticker', () => {
      renderHook(() =>
        usePerpsActions({
          symbol: 'MSFT',
          token: { rwaData: { ticker: 'MSFT' } },
        }),
      );

      expect(mockUsePerpsMarketForAsset).toHaveBeenLastCalledWith('MSFT', true);
    });

    it('falls back to the symbol when the rwaData ticker is empty', () => {
      renderHook(() =>
        usePerpsActions({
          symbol: 'MSFT',
          token: { rwaData: { ticker: '' } },
        }),
      );

      expect(mockUsePerpsMarketForAsset).toHaveBeenLastCalledWith(
        'MSFT',
        false,
      );
    });

    it('uses exact symbol matching when the token has no rwaData', () => {
      renderHook(() => usePerpsActions({ symbol: 'AAPL', token: {} }));

      expect(mockUsePerpsMarketForAsset).toHaveBeenLastCalledWith(
        'AAPL',
        false,
      );
    });
  });

  it('does not navigate when Perps is disabled after the action was captured', () => {
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: {
        symbol: 'ETH',
        name: 'ETH',
        maxLeverage: '50x',
        price: '',
        change24h: '',
        change24hPercent: '',
        volume: '',
      },
      isLoading: false,
      error: null,
    });
    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));
    const capturedAction = result.current.handlePerpsAction;

    mockSelectPerpsEnabledFlag.mockReturnValue(false);
    capturedAction?.('long');

    expect(capturedAction).toBeDefined();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('skips the market lookup and offers no action when Perps is disabled', () => {
    mockSelectPerpsEnabledFlag.mockReturnValue(false);
    // A market found before the kill switch was turned off.
    mockUsePerpsMarketForAsset.mockReturnValue({
      hasPerpsMarket: true,
      marketData: {
        symbol: 'ETH',
        name: 'ETH',
        maxLeverage: '50x',
        price: '',
        change24h: '',
        change24hPercent: '',
        volume: '',
      },
      isLoading: true,
      error: null,
    });

    const { result } = renderHook(() => usePerpsActions({ symbol: 'ETH' }));

    expect(mockUsePerpsMarketForAsset).toHaveBeenCalledWith(null, false);
    expect(result.current).toEqual({
      hasPerpsMarket: false,
      marketData: null,
      isLoading: false,
      error: null,
      handlePerpsAction: undefined,
    });
  });
});
