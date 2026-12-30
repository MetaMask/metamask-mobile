import { RampsOrderStatus, type RampsOrder } from '@metamask/ramps-controller';
import { protectWalletModalVisible } from '../../../../actions/user';
import { handleHeadlessCheckoutCallback } from './handleHeadlessCheckoutCallback';
import type { HeadlessSession } from './types';

jest.mock('./sessionRegistry', () => ({
  closeSession: jest.fn(),
}));

jest.mock(
  '../../../../core/Engine/controllers/ramps-controller/event-handlers/analytics',
  () => ({
    emitOrderConfirmedAnalyticsFromCallback: jest.fn(),
    emitTerminalOrderAnalyticsFromCallback: jest.fn(),
    isTerminalOrderStatus: jest.fn(),
  }),
);

jest.mock(
  '../../../../core/Engine/controllers/ramps-controller/headlessOrderContextRegistry',
  () => ({
    setHeadlessOrderContext: jest.fn(),
  }),
);

jest.mock('../../../../util/Logger', () => ({
  error: jest.fn(),
}));

const mockCloseSession = jest.requireMock<{ closeSession: jest.Mock }>(
  './sessionRegistry',
).closeSession;
const mockAnalytics = jest.requireMock<{
  emitOrderConfirmedAnalyticsFromCallback: jest.Mock;
  emitTerminalOrderAnalyticsFromCallback: jest.Mock;
  isTerminalOrderStatus: jest.Mock;
}>(
  '../../../../core/Engine/controllers/ramps-controller/event-handlers/analytics',
);
const mockSetHeadlessOrderContext = jest.requireMock<{
  setHeadlessOrderContext: jest.Mock;
}>(
  '../../../../core/Engine/controllers/ramps-controller/headlessOrderContextRegistry',
).setHeadlessOrderContext;
const mockLoggerError = jest.requireMock<{ error: jest.Mock }>(
  '../../../../util/Logger',
).error;

const ORDER = {
  providerOrderId: 'provider-order-1',
  status: RampsOrderStatus.Pending,
} as RampsOrder;

function buildParams(onOrderCreated: jest.Mock = jest.fn()) {
  const session = {
    id: 'hs-1',
    callbacks: { onOrderCreated },
  } as unknown as HeadlessSession;
  return {
    sessionId: 'hs-1',
    session,
    providerCode: 'moonpay',
    callbackUrl: 'metamask://on-ramp/providers/moonpay?orderId=abc',
    walletAddress: '0xabc',
    headlessRampSurface: 'money_account' as const,
    regionCode: 'us-ca',
    getOrderFromCallback: jest.fn().mockResolvedValue(ORDER),
    addOrder: jest.fn(),
    dispatch: jest.fn(),
    dismissActiveHeadlessFlow: jest.fn(),
  };
}

describe('handleHeadlessCheckoutCallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAnalytics.isTerminalOrderStatus.mockReturnValue(false);
  });

  it('fetches and stores the order, notifies the consumer, and closes the session', async () => {
    const onOrderCreated = jest.fn();
    const params = buildParams(onOrderCreated);

    await handleHeadlessCheckoutCallback(params);

    expect(params.getOrderFromCallback).toHaveBeenCalledWith(
      'moonpay',
      params.callbackUrl,
      '0xabc',
    );
    expect(params.addOrder).toHaveBeenCalledWith(ORDER);
    expect(mockSetHeadlessOrderContext).toHaveBeenCalledWith(
      'provider-order-1',
      { rampSurface: 'money_account', region: 'us-ca' },
    );
    expect(
      mockAnalytics.emitOrderConfirmedAnalyticsFromCallback,
    ).toHaveBeenCalledWith(ORDER, {
      rampType: 'HEADLESS',
      rampSurface: 'money_account',
      region: 'us-ca',
    });
    expect(params.dispatch).toHaveBeenCalledWith(protectWalletModalVisible());
    expect(onOrderCreated).toHaveBeenCalledWith('provider-order-1');
    expect(mockCloseSession).toHaveBeenCalledWith('hs-1', {
      reason: 'completed',
    });
    expect(params.dismissActiveHeadlessFlow).toHaveBeenCalledTimes(1);
  });

  it('emits terminal analytics for a terminal callback order', async () => {
    mockAnalytics.isTerminalOrderStatus.mockReturnValue(true);
    const params = buildParams();

    await handleHeadlessCheckoutCallback({ ...params, regionCode: undefined });

    expect(
      mockAnalytics.emitTerminalOrderAnalyticsFromCallback,
    ).toHaveBeenCalledWith(ORDER);
    expect(
      mockAnalytics.emitOrderConfirmedAnalyticsFromCallback,
    ).not.toHaveBeenCalled();
    expect(mockSetHeadlessOrderContext).toHaveBeenCalledWith(
      'provider-order-1',
      { rampSurface: 'money_account', region: '' },
    );
  });

  it('logs and still closes the session when onOrderCreated throws', async () => {
    const onOrderCreated = jest.fn(() => {
      throw new Error('consumer failure');
    });
    const params = buildParams(onOrderCreated);

    await handleHeadlessCheckoutCallback(params);

    expect(mockLoggerError).toHaveBeenCalled();
    expect(mockCloseSession).toHaveBeenCalledWith('hs-1', {
      reason: 'completed',
    });
    expect(params.dismissActiveHeadlessFlow).toHaveBeenCalledTimes(1);
  });

  it('throws without closing the session when the order cannot be retrieved', async () => {
    const params = buildParams();
    params.getOrderFromCallback.mockResolvedValue(null);

    await expect(handleHeadlessCheckoutCallback(params)).rejects.toThrow(
      'Order could not be retrieved from callback',
    );

    expect(params.addOrder).not.toHaveBeenCalled();
    expect(mockCloseSession).not.toHaveBeenCalled();
    expect(params.dismissActiveHeadlessFlow).not.toHaveBeenCalled();
  });
});
