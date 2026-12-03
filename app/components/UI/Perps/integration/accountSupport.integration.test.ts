/**
 * Integration test — Core owns the Hyperliquid multisig support decision while
 * Mobile mocks only the venue lookup.
 */

import { buildPerpsAccountSupportHarness } from '../../../../../tests/integration/harnesses/perps/perps';
import { PERPS_ERROR_CODES } from '@metamask/perps-controller';

describe('Perps account support — integration', () => {
  it('supports a regular Hyperliquid account', async () => {
    const { controller, infoClient } = buildPerpsAccountSupportHarness();
    await controller.init();

    try {
      const support = await controller.getAccountSupport({
        providerId: 'hyperliquid',
      });

      expect(support).toStrictEqual({ isSupported: true });
      expect(infoClient.userToMultiSigSigners).toHaveBeenCalledTimes(1);
    } finally {
      await controller.disconnect();
    }
  });

  it('resolves the signing venue and blocks a multisig order before exchange I/O', async () => {
    const { controller, infoClient, exchangeClient } =
      buildPerpsAccountSupportHarness();
    infoClient.userToMultiSigSigners.mockResolvedValue({});
    await controller.init();
    try {
      const route = await controller.resolveWithdrawalRoute();
      expect(route).toEqual({ status: 'resolved', providerId: 'hyperliquid' });
      if (route.status !== 'resolved')
        throw new Error('Expected resolved venue');
      const result = await controller.placeOrder({
        providerId: route.providerId,
        symbol: 'ETH',
        size: '1',
        orderType: 'limit',
        price: '2500',
        isBuy: true,
      });
      expect(result).toMatchObject({
        success: false,
        error: PERPS_ERROR_CODES.EXCHANGE_MULTI_SIG_REQUIRED,
      });
      expect(exchangeClient.order).not.toHaveBeenCalled();
    } finally {
      await controller.disconnect();
    }
  });

  it('rejects a Hyperliquid-native multisig account', async () => {
    const { controller, infoClient } = buildPerpsAccountSupportHarness();
    infoClient.userToMultiSigSigners.mockResolvedValue({});
    await controller.init();

    try {
      const support = await controller.getAccountSupport({
        providerId: 'hyperliquid',
      });

      expect(support).toStrictEqual({
        isSupported: false,
        reason: 'multi_sig_account',
      });
      expect(infoClient.userToMultiSigSigners).toHaveBeenCalledTimes(1);
    } finally {
      await controller.disconnect();
    }
  });
});
