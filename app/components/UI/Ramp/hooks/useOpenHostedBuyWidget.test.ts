import { renderHook, act } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import Routes from '../../../../constants/navigation/Routes';
import { useOpenHostedBuyWidget } from './useOpenHostedBuyWidget';

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
}));

jest.mock('./useRampsController', () => ({
  useRampsController: jest.fn(),
}));

jest.mock('../../../../util/device', () => {
  const mockIsAndroid = jest.fn(() => false);
  return {
    __esModule: true,
    default: {
      isAndroid: mockIsAndroid,
      isIos: jest.fn(() => true),
    },
    isAndroid: mockIsAndroid,
    isIos: jest.fn(() => true),
  };
});

jest.mock('react-native-inappbrowser-reborn', () => ({
  __esModule: true,
  default: {
    openAuth: jest.fn(),
    closeAuth: jest.fn(),
    isAvailable: jest.fn(),
  },
  openAuth: jest.fn(),
  closeAuth: jest.fn(),
  isAvailable: jest.fn(),
}));

jest.mock('react-native/Libraries/Linking/Linking', () => ({
  openURL: jest.fn(() => Promise.resolve()),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  removeEventListener: jest.fn(),
}));

jest.mock('../../../../util/navigation/navUtils', () => ({
  resetWithRoutes: (
    navigation: { reset: (state: unknown) => void },
    state: unknown,
  ) => navigation.reset(state),
}));

jest.mock('../headless/sessionRegistry', () => ({
  closeSession: jest.fn(),
  failSession: jest.fn(),
  getSession: jest.fn(),
}));

jest.mock('../headless/headlessEntryNavigation', () => ({
  dismissHeadlessFlow: jest.fn(),
}));

jest.mock('../headless/handleHeadlessCheckoutCallback', () => ({
  handleHeadlessCheckoutCallback: jest.fn(),
}));

jest.mock(
  '../../../../core/Engine/controllers/ramps-controller/headlessOrderContextRegistry',
  () => ({
    setHeadlessOrderContext: jest.fn(),
  }),
);

const mockCloseSession = jest.requireMock('../headless/sessionRegistry')
  .closeSession as jest.Mock;
const mockFailSession = jest.requireMock('../headless/sessionRegistry')
  .failSession as jest.Mock;
const mockGetSession = jest.requireMock('../headless/sessionRegistry')
  .getSession as jest.Mock;
const mockDismissHeadlessFlow = jest.requireMock(
  '../headless/headlessEntryNavigation',
).dismissHeadlessFlow as jest.Mock;

const mockHandleHeadlessCheckoutCallback = jest.requireMock(
  '../headless/handleHeadlessCheckoutCallback',
).handleHeadlessCheckoutCallback as jest.Mock;
const mockSetHeadlessOrderContext = jest.requireMock(
  '../../../../core/Engine/controllers/ramps-controller/headlessOrderContextRegistry',
).setHeadlessOrderContext as jest.Mock;

const mockUseRampsController = jest.requireMock('./useRampsController')
  .useRampsController as jest.Mock;
const mockDeviceIsAndroid = jest.requireMock('../../../../util/device')
  .isAndroid as jest.Mock;
const mockLinkingOpenURL = jest.requireMock(
  'react-native/Libraries/Linking/Linking',
).default.openURL as jest.Mock;
const mockInAppBrowser = jest.requireMock('react-native-inappbrowser-reborn')
  .default as {
  openAuth: jest.Mock;
  closeAuth: jest.Mock;
  isAvailable: jest.Mock;
};

const mockNavigationReset = jest.fn();
const mockAddPrecreatedOrder = jest.fn();
const mockAddOrder = jest.fn();
const mockGetOrderFromCallback = jest.fn();

const BASE_PARAMS = {
  url: 'https://pay.example.com/checkout',
  redirectUrl: 'metamask://on-ramp/providers/moonpay',
  providerCode: 'moonpay',
  orderId: 'ord-123',
  walletAddress: '0x1234567890123456789012345678901234567890',
  chainId: 'eip155:1',
};

describe('useOpenHostedBuyWidget', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeviceIsAndroid.mockReturnValue(false);
    mockLinkingOpenURL.mockResolvedValue(undefined);
    mockGetSession.mockReturnValue(undefined);
    mockHandleHeadlessCheckoutCallback.mockResolvedValue(undefined);
    mockUseRampsController.mockReturnValue({
      addPrecreatedOrder: mockAddPrecreatedOrder,
      addOrder: mockAddOrder,
      getOrderFromCallback: mockGetOrderFromCallback,
      userRegion: { regionCode: 'us-ca' },
    });
    (useNavigation as jest.Mock).mockReturnValue({
      reset: mockNavigationReset,
      navigate: jest.fn(),
      setParams: jest.fn(),
      goBack: jest.fn(),
    });
  });

  it('opens the URL via Linking and resets to BuildQuote on Android', async () => {
    mockDeviceIsAndroid.mockReturnValue(true);

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget(BASE_PARAMS);
    });

    expect(mockLinkingOpenURL).toHaveBeenCalledWith(BASE_PARAMS.url);
    expect(mockInAppBrowser.openAuth).not.toHaveBeenCalled();
    expect(mockNavigationReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.RAMP.BUILD_QUOTE, params: {} }],
    });
  });

  it('resets to order details after a successful in-app browser auth on iOS', async () => {
    mockDeviceIsAndroid.mockReturnValue(false);
    mockInAppBrowser.isAvailable.mockResolvedValue(true);
    mockInAppBrowser.openAuth.mockResolvedValue({
      type: 'success',
      url: 'metamask://on-ramp/providers/moonpay?orderId=ord-123',
    });

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget(BASE_PARAMS);
    });

    expect(mockInAppBrowser.openAuth).toHaveBeenCalledWith(
      BASE_PARAMS.url,
      BASE_PARAMS.redirectUrl,
    );
    expect(mockInAppBrowser.closeAuth).toHaveBeenCalled();
    expect(mockNavigationReset).toHaveBeenCalledWith({
      index: 0,
      routes: [
        {
          name: Routes.RAMP.RAMPS_ORDER_DETAILS,
          params: {
            callbackUrl: 'metamask://on-ramp/providers/moonpay?orderId=ord-123',
            providerCode: 'moonpay',
            walletAddress: BASE_PARAMS.walletAddress,
            showCloseButton: true,
          },
        },
      ],
    });
  });

  it('resets to BuildQuote when the in-app browser auth is cancelled', async () => {
    mockDeviceIsAndroid.mockReturnValue(false);
    mockInAppBrowser.isAvailable.mockResolvedValue(true);
    mockInAppBrowser.openAuth.mockResolvedValue({ type: 'cancel' });

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget(BASE_PARAMS);
    });

    expect(mockInAppBrowser.closeAuth).toHaveBeenCalled();
    expect(mockNavigationReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.RAMP.BUILD_QUOTE, params: {} }],
    });
  });

  it('registers a precreated order when orderId, walletAddress and chainId are all present', async () => {
    mockDeviceIsAndroid.mockReturnValue(true);

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget(BASE_PARAMS);
    });

    expect(mockAddPrecreatedOrder).toHaveBeenCalledWith({
      orderId: 'ord-123',
      providerCode: 'moonpay',
      walletAddress: BASE_PARAMS.walletAddress,
      chainId: '1',
    });
  });

  it('does not register a precreated order when orderId is missing', async () => {
    mockDeviceIsAndroid.mockReturnValue(true);

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget({
        ...BASE_PARAMS,
        orderId: undefined,
      });
    });

    expect(mockAddPrecreatedOrder).not.toHaveBeenCalled();
  });

  it('does not register a precreated order when walletAddress is missing', async () => {
    mockDeviceIsAndroid.mockReturnValue(true);

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget({
        ...BASE_PARAMS,
        walletAddress: undefined,
      });
    });

    expect(mockAddPrecreatedOrder).not.toHaveBeenCalled();
  });

  it('does not register a precreated order when chainId is missing', async () => {
    mockDeviceIsAndroid.mockReturnValue(true);

    const { result } = renderHook(() => useOpenHostedBuyWidget());

    await act(async () => {
      await result.current.openHostedBuyWidget({
        ...BASE_PARAMS,
        chainId: undefined,
      });
    });

    expect(mockAddPrecreatedOrder).not.toHaveBeenCalled();
  });

  describe('headless mode', () => {
    const SESSION_PARAMS = { rampSurface: 'money_account' };

    it('hands the precreated order to the session and dismisses the modal on Android', async () => {
      const onOrderCreated = jest.fn();
      mockGetSession.mockReturnValue({
        id: 'hs-android-1',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated },
      });
      mockDeviceIsAndroid.mockReturnValue(true);

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          headlessSessionId: 'hs-android-1',
        });
      });

      expect(mockLinkingOpenURL).toHaveBeenCalledWith(BASE_PARAMS.url);
      expect(mockSetHeadlessOrderContext).toHaveBeenCalledWith('ord-123', {
        rampSurface: 'money_account',
        region: 'us-ca',
      });
      expect(onOrderCreated).toHaveBeenCalledWith('ord-123');
      expect(mockCloseSession).toHaveBeenCalledWith('hs-android-1', {
        reason: 'completed',
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockNavigationReset).not.toHaveBeenCalled();
    });

    it('reports the order code of a full-path precreated order id when the iOS in-app browser is unavailable', async () => {
      const onOrderCreated = jest.fn();
      mockGetSession.mockReturnValue({
        id: 'hs-no-iab',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated },
      });
      mockInAppBrowser.isAvailable.mockResolvedValue(false);

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          orderId: '/providers/paypal/orders/abc-123',
          headlessSessionId: 'hs-no-iab',
        });
      });

      expect(mockLinkingOpenURL).toHaveBeenCalledWith(BASE_PARAMS.url);
      expect(mockInAppBrowser.openAuth).not.toHaveBeenCalled();
      expect(onOrderCreated).toHaveBeenCalledWith('abc-123');
      expect(mockCloseSession).toHaveBeenCalledWith('hs-no-iab', {
        reason: 'completed',
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('closes the session as completed when onOrderCreated throws on Android', async () => {
      const onOrderCreated = jest.fn(() => {
        throw new Error('consumer failure');
      });
      mockGetSession.mockReturnValue({
        id: 'hs-android-throw',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated },
      });
      mockDeviceIsAndroid.mockReturnValue(true);

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          headlessSessionId: 'hs-android-throw',
        });
      });

      expect(onOrderCreated).toHaveBeenCalledWith('ord-123');
      expect(mockCloseSession).toHaveBeenCalledWith('hs-android-throw', {
        reason: 'completed',
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('closes the session as user_dismissed on Android when there is no precreated order id', async () => {
      const onOrderCreated = jest.fn();
      mockGetSession.mockReturnValue({
        id: 'hs-android-no-order',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated },
      });
      mockDeviceIsAndroid.mockReturnValue(true);

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          orderId: undefined,
          headlessSessionId: 'hs-android-no-order',
        });
      });

      expect(onOrderCreated).not.toHaveBeenCalled();
      expect(mockCloseSession).toHaveBeenCalledWith('hs-android-no-order', {
        reason: 'user_dismissed',
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockNavigationReset).not.toHaveBeenCalled();
    });

    it('closes the session as user_dismissed on Android when the session is gone', async () => {
      mockDeviceIsAndroid.mockReturnValue(true);

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          headlessSessionId: 'hs-android-gone',
        });
      });

      expect(mockCloseSession).toHaveBeenCalledWith('hs-android-gone', {
        reason: 'user_dismissed',
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('closes session and dismisses modal when iOS in-app browser auth is cancelled', async () => {
      mockDeviceIsAndroid.mockReturnValue(false);
      mockInAppBrowser.isAvailable.mockResolvedValue(true);
      mockInAppBrowser.openAuth.mockResolvedValue({ type: 'cancel' });

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          headlessSessionId: 'hs-cancel-1',
        });
      });

      expect(mockInAppBrowser.closeAuth).toHaveBeenCalled();
      expect(mockCloseSession).toHaveBeenCalledWith('hs-cancel-1', {
        reason: 'user_dismissed',
      });
      expect(mockHandleHeadlessCheckoutCallback).not.toHaveBeenCalled();
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockNavigationReset).not.toHaveBeenCalled();
    });

    it('resolves the order from the callback URL on iOS success', async () => {
      const session = {
        id: 'hs-ok-1',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated: jest.fn() },
      };
      mockGetSession.mockReturnValue(session);
      mockDeviceIsAndroid.mockReturnValue(false);
      mockInAppBrowser.isAvailable.mockResolvedValue(true);
      mockInAppBrowser.openAuth.mockResolvedValue({
        type: 'success',
        url: 'metamask://on-ramp/providers/moonpay?orderId=cb-order-999',
      });

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          headlessSessionId: 'hs-ok-1',
        });
      });

      expect(mockHandleHeadlessCheckoutCallback).toHaveBeenCalledWith({
        sessionId: 'hs-ok-1',
        session,
        providerCode: 'moonpay',
        callbackUrl:
          'metamask://on-ramp/providers/moonpay?orderId=cb-order-999',
        walletAddress: BASE_PARAMS.walletAddress,
        headlessRampSurface: 'money_account',
        regionCode: 'us-ca',
        getOrderFromCallback: mockGetOrderFromCallback,
        addOrder: mockAddOrder,
        dispatch: mockDispatch,
        dismissActiveHeadlessFlow: expect.any(Function),
      });
      expect(mockFailSession).not.toHaveBeenCalled();
      expect(mockInAppBrowser.closeAuth).toHaveBeenCalled();
      expect(mockNavigationReset).not.toHaveBeenCalled();

      const { dismissActiveHeadlessFlow } =
        mockHandleHeadlessCheckoutCallback.mock.calls[0][0];
      dismissActiveHeadlessFlow();
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('fails session and dismisses modal when the iOS callback order cannot be fetched', async () => {
      const fetchError = new Error(
        'Order could not be retrieved from callback',
      );
      mockHandleHeadlessCheckoutCallback.mockRejectedValue(fetchError);
      mockGetSession.mockReturnValue({
        id: 'hs-fetch-fail',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated: jest.fn() },
      });
      mockDeviceIsAndroid.mockReturnValue(false);
      mockInAppBrowser.isAvailable.mockResolvedValue(true);
      mockInAppBrowser.openAuth.mockResolvedValue({
        type: 'success',
        url: 'metamask://on-ramp/providers/moonpay?orderId=cb-order-999',
      });

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          headlessSessionId: 'hs-fetch-fail',
        });
      });

      expect(mockFailSession).toHaveBeenCalledWith('hs-fetch-fail', fetchError);
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockInAppBrowser.closeAuth).toHaveBeenCalled();
      expect(mockNavigationReset).not.toHaveBeenCalled();
    });

    it('fails session and dismisses modal when iOS success has no wallet address', async () => {
      mockGetSession.mockReturnValue({
        id: 'hs-missing-wallet',
        params: SESSION_PARAMS,
        callbacks: { onOrderCreated: jest.fn() },
      });
      mockDeviceIsAndroid.mockReturnValue(false);
      mockInAppBrowser.isAvailable.mockResolvedValue(true);
      mockInAppBrowser.openAuth.mockResolvedValue({
        type: 'success',
        url: 'metamask://on-ramp/providers/moonpay?orderId=cb-order-999',
      });

      const { result } = renderHook(() => useOpenHostedBuyWidget());

      await act(async () => {
        await result.current.openHostedBuyWidget({
          ...BASE_PARAMS,
          walletAddress: undefined,
          headlessSessionId: 'hs-missing-wallet',
        });
      });

      expect(mockHandleHeadlessCheckoutCallback).not.toHaveBeenCalled();
      expect(mockFailSession).toHaveBeenCalledWith(
        'hs-missing-wallet',
        expect.any(Error),
      );
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockNavigationReset).not.toHaveBeenCalled();
    });
  });
});
