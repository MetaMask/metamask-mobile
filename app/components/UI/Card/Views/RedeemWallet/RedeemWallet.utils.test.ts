import I18n from '../../../../../../locales/i18n';
import {
  formatAmount,
  formatCurrency,
  getRedeemWithdrawalAmounts,
} from './RedeemWallet.utils';
import { capRedeemAmount } from '../../../../../core/Engine/controllers/card-controller/utils/redeemAmount';

describe('RedeemWallet.utils', () => {
  describe('formatCurrency', () => {
    it('maps known currencies', () => {
      expect(formatCurrency('musd')).toBe('mUSD');
      expect(formatCurrency('usdc')).toBe('USDC');
    });

    it('uppercases unknown currencies', () => {
      expect(formatCurrency('dai')).toBe('DAI');
    });
  });

  describe('formatAmount', () => {
    it('truncates to 4 decimal places', () => {
      expect(formatAmount(10.123456, 'mUSD')).toBe('10.1234 mUSD');
    });

    it('formats dust balances without float drift', () => {
      expect(formatAmount('0.0006', 'mUSD')).toBe('0.0006 mUSD');
    });

    it('returns 0.00 for NaN', () => {
      expect(formatAmount('invalid', 'mUSD')).toBe('0.00 mUSD');
    });

    it('follows the app language', () => {
      const originalLocale = I18n.locale;
      I18n.locale = 'de';

      const results = [
        formatAmount('1234.5', 'USDC'),
        formatAmount(0.00009, 'USDC'),
      ];
      I18n.locale = originalLocale;

      expect(results).toEqual(['1234,50 USDC', '0,00 USDC']);
    });
  });

  describe('shown-equals-claimed invariant', () => {
    it.each([
      '17.96660759',
      '10.1234567',
      '1.12345',
      '0.99999',
      '10.1234',
      '10.00',
      '0.0007',
    ])(
      'formatAmount of the capped value matches the displayed form of %s',
      (raw) => {
        const claimed = capRedeemAmount(raw);
        // formatAmount pads to at least 2 decimals and trims trailing zeros
        // beyond that; the claimed wire string may be shorter (e.g. '1.1').
        // The invariant is that formatting the claimed amount reproduces the
        // display of the raw amount — i.e. display and claim share one floor.
        expect(formatAmount(claimed, 'mUSD')).toBe(formatAmount(raw, 'mUSD'));
      },
    );
  });

  describe('getRedeemWithdrawalAmounts', () => {
    it('computes expected receive as balance minus fee rounded up', () => {
      const result = getRedeemWithdrawalAmounts('10.00', '0.50');

      expect(result.roundedFeeNum).toBe(0.5);
      expect(result.expectedToReceiveNumber).toBe(9.5);
    });

    it('rounds fee up before subtracting from balance', () => {
      const result = getRedeemWithdrawalAmounts('10.00', '0.50001');

      expect(result.roundedFeeNum).toBe(0.5001);
      expect(result.expectedToReceiveNumber).toBe(9.4999);
    });

    it('clamps expected receive at zero when fee exceeds balance', () => {
      const result = getRedeemWithdrawalAmounts('0.50', '1.00');

      expect(result.expectedToReceiveNumber).toBe(0);
    });

    it('handles zero fee', () => {
      const result = getRedeemWithdrawalAmounts('10.00', '0');

      expect(result.roundedFeeNum).toBe(0);
      expect(result.expectedToReceiveNumber).toBe(10);
    });

    it('handles invalid inputs', () => {
      const result = getRedeemWithdrawalAmounts('invalid', 'invalid');

      expect(result.roundedFeeNum).toBe(0);
      expect(result.expectedToReceiveNumber).toBe(0);
    });

    it('computes expected receive for dust-sized balances without float drift', () => {
      const result = getRedeemWithdrawalAmounts('0.0007', '0.0005');

      expect(result.roundedFeeNum).toBe(0.0005);
      expect(result.expectedToReceiveNumber).toBe(0.0002);
      expect(formatAmount(result.expectedToReceiveNumber, 'mUSD')).toBe(
        '0.0002 mUSD',
      );
    });

    it('marks insufficient when expected receive floors to zero despite positive remainder', () => {
      const result = getRedeemWithdrawalAmounts('0.50005', '0.5');

      expect(result.expectedToReceiveNumber).toBe(0);
      expect(result.hasInsufficientBalance).toBe(true);
    });

    it('marks insufficient when fee exceeds balance', () => {
      const result = getRedeemWithdrawalAmounts('0.50', '1.00');

      expect(result.hasInsufficientBalance).toBe(true);
    });

    it('marks sufficient when expected receive is above display precision', () => {
      const result = getRedeemWithdrawalAmounts('10.00', '0.50');

      expect(result.hasInsufficientBalance).toBe(false);
    });
  });
});
