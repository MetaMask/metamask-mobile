import {
  InitializationState,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';
import { renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';

import I18n from '../../../../../../locales/i18n';
import { selectPerpsLighterProviderEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import {
  selectPerpsAccountState,
  selectPerpsBalances,
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import { isLighterProviderEnabled } from '../../../../UI/Perps/utils/lighterFeatureFlags';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  usePerpsTransferBalance,
  usePerpsTransferSource,
  usePerpsTransferTarget,
} from './usePerpsTransferTarget';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../../../../UI/Perps/utils/lighterFeatureFlags');

const ORIGINAL_LOCALE = I18n.locale;

describe('usePerpsTransferTarget', () => {
  const useSelectorMock = jest.mocked(useSelector);
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );
  const isLighterProviderEnabledMock = jest.mocked(isLighterProviderEnabled);
  let providerFlagEnabled: boolean;
  let accountState: { totalBalance: string } | null;
  let exchangeAccountStatuses: { lighter?: ExchangeAccountStatusState };
  let initializationState: InitializationState;
  let perpsBalances: { lighter?: { totalBalance: string } };

  beforeEach(() => {
    jest.resetAllMocks();
    providerFlagEnabled = true;
    accountState = { totalBalance: '4892.06' };
    exchangeAccountStatuses = {};
    initializationState = InitializationState.Initialized;
    perpsBalances = { lighter: { totalBalance: '4718.18' } };
    isLighterProviderEnabledMock.mockReturnValue(true);
    useTransactionMetadataRequestMock.mockReturnValue({
      id: 'tx-1',
      txParams: {},
      type: TransactionType.perpsWithdraw,
    } as never);
    useSelectorMock.mockImplementation((selector) => {
      if (selector === selectPerpsLighterProviderEnabledFlag) {
        return providerFlagEnabled;
      }
      if (selector === selectPerpsAccountState) {
        return accountState;
      }
      if (selector === selectPerpsBalances) {
        return perpsBalances;
      }
      if (selector === selectPerpsExchangeAccountStatuses) {
        return exchangeAccountStatuses;
      }
      if (selector === selectPerpsInitializationState) {
        return initializationState;
      }
      return undefined;
    });
  });

  describe('usePerpsTransferTarget', () => {
    it('targets Lighter on a Hyperliquid withdraw', () => {
      const { result } = renderHook(() => usePerpsTransferTarget());

      expect(result.current).toBe('lighter');
    });

    it('targets Hyperliquid on a Lighter withdraw', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        txParams: {},
        type: TransactionType.perpsLighterWithdraw,
      } as never);

      const { result } = renderHook(() => usePerpsTransferTarget());

      expect(result.current).toBe('hyperliquid');
    });

    it('reads the type of the nested transaction of a batch', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        nestedTransactions: [{ type: TransactionType.perpsLighterWithdraw }],
        txParams: {},
        type: TransactionType.batch,
      } as never);

      const { result } = renderHook(() => usePerpsTransferTarget());

      expect(result.current).toBe('hyperliquid');
    });

    it('returns undefined outside a Perps withdraw', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        txParams: {},
        type: TransactionType.perpsDeposit,
      } as never);

      const { result } = renderHook(() => usePerpsTransferTarget());

      expect(result.current).toBeUndefined();
    });

    it('returns undefined when the Lighter provider is off', () => {
      isLighterProviderEnabledMock.mockReturnValue(false);

      const { result } = renderHook(() => usePerpsTransferTarget());

      expect(result.current).toBeUndefined();
    });

    it('returns undefined when the Lighter provider flag is off', () => {
      providerFlagEnabled = false;

      const { result } = renderHook(() => usePerpsTransferTarget());

      expect(result.current).toBeUndefined();
    });
  });

  describe('usePerpsTransferSource', () => {
    it.each([
      [TransactionType.perpsDeposit, 'lighter'],
      [TransactionType.perpsLighterDeposit, 'hyperliquid'],
    ])('pays a %s from the %s balance', (type, expected) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        txParams: {},
        type,
      } as never);

      const { result } = renderHook(() => usePerpsTransferSource());

      expect(result.current).toBe(expected);
    });

    it('returns undefined outside a Perps deposit', () => {
      const { result } = renderHook(() => usePerpsTransferSource());

      expect(result.current).toBeUndefined();
    });

    it('returns undefined when the Lighter provider is off', () => {
      isLighterProviderEnabledMock.mockReturnValue(false);
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        txParams: {},
        type: TransactionType.perpsDeposit,
      } as never);

      const { result } = renderHook(() => usePerpsTransferSource());

      expect(result.current).toBeUndefined();
    });

    it('returns undefined when the Lighter provider flag is off', () => {
      providerFlagEnabled = false;
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        txParams: {},
        type: TransactionType.perpsLighterDeposit,
      } as never);

      const { result } = renderHook(() => usePerpsTransferSource());

      expect(result.current).toBeUndefined();
    });
  });

  describe('usePerpsTransferBalance', () => {
    afterEach(() => {
      I18n.locale = ORIGINAL_LOCALE;
    });

    it('formats the balance with the app locale fiat formatter', () => {
      I18n.locale = 'de-DE';

      const { result } = renderHook(() =>
        usePerpsTransferBalance('hyperliquid'),
      );

      expect(result.current).toStrictEqual({
        formatted: '$4.892,06',
        status: 'loaded',
      });
    });

    it('formats the Hyperliquid balance from the account state', () => {
      const { result } = renderHook(() =>
        usePerpsTransferBalance('hyperliquid'),
      );

      expect(result.current).toStrictEqual({
        formatted: '$4,892.06',
        status: 'loaded',
      });
    });

    it('formats the Lighter balance from the controller balances', () => {
      const { result } = renderHook(() => usePerpsTransferBalance('lighter'));

      expect(result.current).toStrictEqual({
        formatted: '$4,718.18',
        status: 'loaded',
      });
    });

    it('returns loading status instead of zero when Lighter status is loading', () => {
      perpsBalances = {};
      exchangeAccountStatuses = {
        lighter: { accountAddress: '0xabc', status: 'loading' },
      };

      const { result } = renderHook(() => usePerpsTransferBalance('lighter'));

      expect(result.current).toStrictEqual({
        formatted: undefined,
        status: 'loading',
      });
    });

    it('returns unavailable status instead of zero when Lighter status is error', () => {
      perpsBalances = {};
      exchangeAccountStatuses = {
        lighter: {
          accountAddress: '0xabc',
          error: 'PROVIDER_NOT_FOUND',
          status: 'error',
        },
      };

      const { result } = renderHook(() => usePerpsTransferBalance('lighter'));

      expect(result.current).toStrictEqual({
        formatted: undefined,
        status: 'unavailable',
      });
    });

    it('returns unavailable status when PerpsController initialization failed', () => {
      perpsBalances = {};
      initializationState = InitializationState.Failed;

      const { result } = renderHook(() => usePerpsTransferBalance('lighter'));

      expect(result.current).toStrictEqual({
        formatted: undefined,
        status: 'unavailable',
      });
    });

    it('returns loading status without a provider', () => {
      const { result } = renderHook(() => usePerpsTransferBalance(undefined));

      expect(result.current).toStrictEqual({
        formatted: undefined,
        status: 'loading',
      });
    });
  });
});
