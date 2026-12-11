import { TransactionType } from '@metamask/transaction-controller';
import { strings } from '../../../../../../locales/i18n';
import {
  formatPerpsOrderFee,
  formatSignedPerpsFiat,
  getPerpsCompletedStepCount,
  getPerpsDepositRoute,
  getPerpsFundsCtaLabel,
  getPerpsPositionSize,
  getPerpsPriceValue,
  getPerpsStepLabels,
  shouldShowPerpsPnl,
  type PerpsTransaction,
} from './ActivityDetailsPerps.utils';

type Fill = NonNullable<PerpsTransaction['fill']>;

const fill = (overrides: Partial<Fill>): PerpsTransaction['fill'] =>
  overrides as Fill;

describe('ActivityDetailsPerps.utils', () => {
  describe('formatSignedPerpsFiat', () => {
    it('returns $0 for zero regardless of sign', () => {
      expect(formatSignedPerpsFiat(0, true)).toBe('$0');
      expect(formatSignedPerpsFiat(0, false)).toBe('$0');
    });

    it('keeps full precision for sub-cent funding fees', () => {
      expect(formatSignedPerpsFiat('0.00000001', true)).toBe('+$0.00000001');
      expect(formatSignedPerpsFiat('0.00000001', false)).toBe('-$0.00000001');
    });

    it('uses the shared Perps fiat formatter for >= $0.01 values', () => {
      expect(formatSignedPerpsFiat(1.5, true)).toBe('+$1.50');
      expect(formatSignedPerpsFiat(1.5, false)).toBe('-$1.50');
      expect(formatSignedPerpsFiat(-2, true)).toBe('+$2');
    });
  });

  describe('getPerpsPositionSize', () => {
    it('multiplies size × entryPrice when both present', () => {
      expect(
        getPerpsPositionSize(fill({ size: '0.0001', entryPrice: '92113' })),
      ).toBe('$9.21');
    });

    it('returns undefined when fill, size or entryPrice is missing', () => {
      expect(getPerpsPositionSize(undefined)).toBeUndefined();
      expect(getPerpsPositionSize(fill({ entryPrice: '1' }))).toBeUndefined();
      expect(getPerpsPositionSize(fill({ size: '1' }))).toBeUndefined();
    });
  });

  describe('getPerpsPriceValue', () => {
    it('formats a present price (universal ranges) and passes through undefined', () => {
      expect(getPerpsPriceValue('92113')).toBe('$92,113');
      expect(getPerpsPriceValue(undefined)).toBeUndefined();
    });
  });

  describe('shouldShowPerpsPnl', () => {
    it('shows PnL for closed and flipped positions even when unreported', () => {
      expect(shouldShowPerpsPnl(fill({ pnl: '-$1', action: 'Closed' }))).toBe(
        true,
      );
      expect(shouldShowPerpsPnl(fill({ pnl: '-$1', action: 'Flipped' }))).toBe(
        true,
      );
      expect(shouldShowPerpsPnl(fill({ pnl: '-$1', action: 'Opened' }))).toBe(
        false,
      );
      expect(shouldShowPerpsPnl(fill({ action: 'Closed' }))).toBe(true);
      expect(shouldShowPerpsPnl(fill({ action: 'Flipped' }))).toBe(true);
      expect(shouldShowPerpsPnl(fill({ action: 'Closed', pnl: '0' }))).toBe(
        true,
      );
      expect(shouldShowPerpsPnl(undefined)).toBe(false);
    });
  });

  describe('formatPerpsOrderFee', () => {
    it('formats the recorded fee with universal price ranges', () => {
      expect(formatPerpsOrderFee(2)).toBe('$2');
      expect(formatPerpsOrderFee(0.005)).toBe('$0.005');
    });
  });

  describe('getPerpsFundsCtaLabel', () => {
    it('returns try-again on failure, else fund/withdraw by direction', () => {
      expect(getPerpsFundsCtaLabel('failed', true)).toBe(
        strings('perps.transactions.try_again'),
      );
      expect(getPerpsFundsCtaLabel('success', true)).toBe(
        strings('perps.transactions.fund_again'),
      );
      expect(getPerpsFundsCtaLabel('success', false)).toBe(
        strings('perps.withdrawal.withdraw'),
      );
    });
  });

  describe('getPerpsDepositRoute', () => {
    it('returns bridged when no local transaction exists', () => {
      expect(getPerpsDepositRoute('eip155:1', undefined)).toBe('bridged');
    });

    it('returns bridged when bridgeFeeFiat is positive', () => {
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          metamaskPay: { bridgeFeeFiat: '0.12', chainId: '0x1' },
        } as never),
      ).toBe('bridged');
    });

    it('returns bridged when Pay chain differs from the destination chain', () => {
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          metamaskPay: { bridgeFeeFiat: '0', chainId: '0xa4b1' },
        } as never),
      ).toBe('bridged');
    });

    it('returns approve when nestedTransactions or txParams includes an ERC-20 approve', () => {
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          nestedTransactions: [{ data: '0x095ea7b30000' }],
        } as never),
      ).toBe('approve');
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          nestedTransactions: [{ type: TransactionType.tokenMethodApprove }],
        } as never),
      ).toBe('approve');
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          txParams: { data: '0x095ea7b30000' },
        } as never),
      ).toBe('approve');
    });

    it('returns approve for a same-chain Pay swap deposit', () => {
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          metamaskPay: {
            bridgeFeeFiat: '0',
            chainId: '0x1',
            tokenAddress: '0x0000000000000000000000000000000000000000',
          },
          requiredAssets: [
            {
              address: '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              amount: '0x17d7840',
              standard: 'erc20',
            },
          ],
        } as never),
      ).toBe('approve');
    });

    it('returns direct when a local transaction deposits directly on the same chain', () => {
      expect(
        getPerpsDepositRoute('eip155:1', {
          chainId: '0x1',
          txParams: { data: '0x' },
        } as never),
      ).toBe('direct');
    });
  });

  describe('getPerpsStepLabels', () => {
    it('returns the 4 Hyperliquid Arbitrum deposit steps when depositRoute is omitted, and 3 withdrawal steps', () => {
      expect(getPerpsStepLabels('deposit')).toEqual([
        strings('perps.transactions.steps.approve_funds'),
        strings('perps.transactions.steps.bridge_funds'),
        strings('perps.transactions.steps.receive_usdc'),
        strings('perps.transactions.steps.add_funds'),
      ]);
      expect(getPerpsStepLabels('withdrawal')).toHaveLength(3);
    });

    it('interpolates the destination network name for bridged deposits', () => {
      expect(
        getPerpsStepLabels('deposit', {
          depositRoute: 'bridged',
          destinationNetwork: 'Ethereum',
        }),
      ).toEqual([
        strings('perps.transactions.steps.approve_funds'),
        strings('perps.transactions.steps.bridge_funds'),
        strings('perps.transactions.steps.receive_usdc_on_network', {
          network: 'Ethereum',
        }),
        strings('perps.transactions.steps.add_funds'),
      ]);
    });

    it('uses generic non-bridged steps for approve and direct routes', () => {
      expect(
        getPerpsStepLabels('deposit', {
          depositRoute: 'approve',
          destinationNetwork: 'Ethereum',
        }),
      ).toEqual([
        strings('perps.transactions.steps.approve_funds'),
        strings('perps.transactions.steps.add_funds'),
      ]);

      expect(
        getPerpsStepLabels('deposit', {
          depositRoute: 'direct',
          destinationNetwork: 'Ethereum',
        }),
      ).toEqual([
        strings('perps.transactions.steps.initiate_deposit'),
        strings('perps.transactions.steps.add_funds'),
      ]);
    });
  });

  describe('getPerpsCompletedStepCount', () => {
    it.each([
      ['completed', 4, 4],
      ['failed', 4, 3],
      ['bridging', 4, 3],
      ['pending', 4, 1],
      ['failed', 1, 1],
    ] as const)(
      'status=%s totalSteps=%i → %i',
      (status, totalSteps, expected) => {
        expect(getPerpsCompletedStepCount({ status, totalSteps })).toBe(
          expected,
        );
      },
    );
  });
});
