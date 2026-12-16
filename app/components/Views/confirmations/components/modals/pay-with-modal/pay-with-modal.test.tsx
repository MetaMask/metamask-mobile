import { renderScreen } from '../../../../../../util/test/renderWithProvider';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { PayWithModal } from './pay-with-modal';
import { PayWithModal as SharedPayWithModal } from '../../../../../UI/PayWith/PayWithModal';
import Routes from '../../../../../../constants/navigation/Routes';
import { NATIVE_TOKEN_ADDRESS } from '../../../constants/tokens';
import { merge } from 'lodash';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import {
  simpleSendTransactionControllerMock,
  transactionIdMock,
} from '../../../__mocks__/controllers/transaction-controller-mock';
import { otherControllersMock } from '../../../__mocks__/controllers/other-controllers-mock';
import { initialState } from '../../../../../UI/Bridge/_mocks_/initialState';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import {
  CHAIN_IDS,
  TransactionType,
  TransactionStatus,
} from '@metamask/transaction-controller';
import { AssetType, TokenStandard } from '../../../types/token';
import { TransactionPayRequiredToken } from '@metamask/transaction-pay-controller';
import {
  useTransactionPayFiatPayment,
  useTransactionPayRequiredTokens,
} from '../../../hooks/pay/useTransactionPayData';
import { getAvailableTokens } from '../../../utils/transaction-pay';
import { useWithdrawTokenFilter } from '../../../hooks/pay/useWithdrawTokenFilter';
import { EthAccountType, SolAccountType } from '@metamask/keyring-api';
import { Hex } from '@metamask/utils';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { EMPTY_ADDRESS } from '../../../../../../constants/transaction';
import { usePerpsPaymentToken } from '../../../../../UI/Perps/hooks/usePerpsPaymentToken';
import { markPerpsPaymentTokenSelection } from '../../../../../UI/Perps/utils/perpsPaymentTokenSelection';
import { usePerpsBalanceTokenFilter } from '../../../../../UI/Perps/hooks/usePerpsBalanceTokenFilter';
import { usePredictPaymentToken } from '../../../../../UI/Predict/hooks/usePredictPaymentToken';
import { usePredictBalanceTokenFilter } from '../../../../../UI/Predict/hooks/usePredictBalanceTokenFilter';
import {
  buildPaymentTokenMock,
  evmAssetId,
} from '../../../__mocks__/pay-token.mock';

const mockRenderNoFeeTag = jest.fn(() => null);
const mockEnsurePayToken = jest.fn().mockResolvedValue(undefined);
const mockClearPaymentOverride = jest.fn();
const mockFindNetworkClientIdByChainId = jest
  .fn()
  .mockReturnValue('network-client-1');

jest.mock('../../../hooks/tokens/useEnsurePayToken', () => ({
  useEnsurePayToken: () => mockEnsurePayToken,
}));

jest.mock('../../../hooks/pay/usePayWithNoFeeToken', () => ({
  usePayWithNoFeeToken: () => ({
    noFeeToken: undefined,
    isNoFeeToken: () => false,
    renderNoFeeTag: mockRenderNoFeeTag,
    renderNoFeeTagForToken: () => null,
  }),
}));
jest.mock('../../../hooks/pay/sections/useClearPaymentOverride', () => ({
  useClearPaymentOverride: () => mockClearPaymentOverride,
}));
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayWithdraw');
jest.mock('../../../hooks/pay/useWithdrawTokenFilter');
jest.mock('../../../../../UI/PayWith/PayWithModal', () => ({
  PayWithModal: jest.fn(() => null),
}));
jest.mock('../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => null,
}));
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../utils/transaction-pay', () => ({
  ...jest.requireActual('../../../utils/transaction-pay'),
  getAvailableTokens: jest.fn(),
}));
jest.mock('../../../../../UI/Perps/hooks/usePerpsPaymentToken');
jest.mock('../../../../../UI/Perps/hooks/usePerpsBalanceTokenFilter');
jest.mock('../../../../../UI/Perps/utils/perpsPaymentTokenSelection');
jest.mock('../../../../../UI/Predict/hooks/usePredictPaymentToken');
jest.mock('../../../../../UI/Predict/hooks/usePredictBalanceTokenFilter');

jest.mock('../../../hooks/send/useAccountTokens', () => {
  // Return a stable reference to avoid infinite re-render loops.
  // Returning `[]` inline creates a new array on every call, which makes
  // `useSendTokens` → `Asset.tokens` → `NetworkFilter` effect fire in a
  // loop when the tokenFilter is an identity function (withdraw mode).
  const stableEmptyTokens: never[] = [];
  return { useAccountTokens: () => stableEmptyTokens };
});

jest.mock('../../../hooks/send/metrics/useAssetSelectionMetrics', () => ({
  useAssetSelectionMetrics: () => ({
    captureAssetSelected: jest.fn(),
    setAssetListSize: jest.fn(),
    setNoneAssetFilterMethod: jest.fn(),
    setSearchAssetFilterMethod: jest.fn(),
  }),
}));

const CHAIN_ID_1_MOCK = CHAIN_IDS.MAINNET as Hex;
const CHAIN_ID_2_MOCK = '0x2' as Hex;

const TOKENS_MOCK = [
  {
    accountType: EthAccountType.Eoa,
    address: NATIVE_TOKEN_ADDRESS,
    balance: '1.23',
    balanceInSelectedCurrency: '$1.23',
    chainId: CHAIN_ID_1_MOCK,
    decimals: 18,
    name: 'Native Token 1',
    standard: TokenStandard.ERC20,
    symbol: 'NTV1',
  },
  {
    accountType: EthAccountType.Eoa,
    address: '0x123',
    balance: '2.34',
    balanceInSelectedCurrency: '$2.34',
    chainId: CHAIN_ID_1_MOCK,
    decimals: 6,
    name: 'Test Token 1',
    standard: TokenStandard.ERC20,
    symbol: 'TST1',
  },
  {
    accountType: EthAccountType.Eoa,
    address: '0x234',
    balance: '0',
    balanceInSelectedCurrency: '$0.00',
    chainId: CHAIN_ID_1_MOCK,
    decimals: 6,
    name: 'Test Token 2',
    standard: TokenStandard.ERC20,
    symbol: 'TST2',
  },
  {
    accountType: EthAccountType.Eoa,
    address: '0x345',
    balance: '3.45',
    balanceInSelectedCurrency: '$3.45',
    chainId: CHAIN_ID_1_MOCK,
    decimals: 6,
    name: 'Test Token 3',
    standard: TokenStandard.ERC721,
    symbol: 'TST3',
  },
  {
    accountType: SolAccountType.DataAccount,
    address: '0x456',
    balance: '4.56',
    balanceInSelectedCurrency: '$4.56',
    chainId: CHAIN_ID_1_MOCK,
    decimals: 6,
    name: 'Test Token 4',
    standard: TokenStandard.ERC20,
    symbol: 'TST4',
  },
  {
    accountType: EthAccountType.Eoa,
    address: '0x567',
    balance: '5.67',
    balanceInSelectedCurrency: '$5.67',
    chainId: CHAIN_ID_2_MOCK,
    decimals: 6,
    name: 'Test Token 5',
    standard: TokenStandard.ERC20,
    symbol: 'TST5',
  },
  {
    accountType: EthAccountType.Eoa,
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    balance: '6.78',
    balanceInSelectedCurrency: '$6.78',
    chainId: CHAIN_ID_1_MOCK,
    decimals: 6,
    name: 'USD Coin',
    standard: TokenStandard.ERC20,
    symbol: 'USDC',
  },
] as AssetType[];

const REQUIRED_TOKENS_MOCK = [] as TransactionPayRequiredToken[];

const MUSD_ALLOWLIST_MOCK = {
  [CHAIN_ID_1_MOCK]: ['USDC'],
};

function render({ minimumFiatBalance }: { minimumFiatBalance?: number } = {}) {
  return renderScreen(
    PayWithModal,
    {
      name: Routes.CONFIRMATION_PAY_WITH_MODAL,
    },
    {
      state: merge(
        {},
        initialState,
        transactionApprovalControllerMock,
        simpleSendTransactionControllerMock,
        otherControllersMock,
        {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensAllowlist: MUSD_ALLOWLIST_MOCK,
                },
              },
            },
          },
        },
      ),
    },
    {
      minimumFiatBalance,
    },
  );
}

describe('PayWithModal', () => {
  const setPayTokenMock = jest.fn();
  const onPerpsPaymentTokenChangeMock = jest.fn();
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayWithdrawMock = jest.mocked(useTransactionPayWithdraw);
  const getAvailableTokensMock = jest.mocked(getAvailableTokens);
  const useWithdrawTokenFilterMock = jest.mocked(useWithdrawTokenFilter);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );
  const usePerpsPaymentTokenMock = jest.mocked(usePerpsPaymentToken);
  const usePerpsBalanceTokenFilterMock = jest.mocked(
    usePerpsBalanceTokenFilter,
  );
  const onPredictPaymentTokenChangeMock = jest.fn();
  const usePredictPaymentTokenMock = jest.mocked(usePredictPaymentToken);
  const usePredictBalanceTokenFilterMock = jest.mocked(
    usePredictBalanceTokenFilter,
  );

  beforeEach(() => {
    jest.clearAllMocks();

    useTransactionPayWithdrawMock.mockReturnValue({
      isWithdraw: false,
      canSelectWithdrawToken: false,
    });

    jest.mocked(useTransactionPayFiatPayment).mockReturnValue(undefined);

    getAvailableTokensMock.mockReturnValue(TOKENS_MOCK);
    useWithdrawTokenFilterMock.mockReturnValue(
      jest.fn((tokens: AssetType[]) => tokens),
    );
    useTransactionPayRequiredTokensMock.mockReturnValue(REQUIRED_TOKENS_MOCK);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: NATIVE_TOKEN_ADDRESS,
        chainId: CHAIN_ID_1_MOCK,
      }),
      setPayToken: setPayTokenMock,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      chainId: CHAIN_ID_1_MOCK,
      networkClientId: '',
      status: TransactionStatus.unapproved,
      time: 0,
      txParams: {
        from: EMPTY_ADDRESS,
      },
      type: TransactionType.simpleSend,
    });

    usePerpsPaymentTokenMock.mockReturnValue({
      onPaymentTokenChange: onPerpsPaymentTokenChangeMock,
    });

    usePerpsBalanceTokenFilterMock.mockReturnValue(
      jest.fn((tokens: AssetType[]) => tokens),
    );

    usePredictPaymentTokenMock.mockReturnValue({
      onPaymentTokenChange: onPredictPaymentTokenChangeMock,
      isPredictBalanceSelected: true,
      selectedPaymentToken: null,
      resetSelectedPaymentToken: jest.fn(),
    });

    usePredictBalanceTokenFilterMock.mockReturnValue(
      jest.fn((tokens: AssetType[]) => tokens),
    );
  });

  it('renders tokens', () => {
    const { getByText } = render();

    expect(getByText('Native Token 1')).toBeDefined();
    expect(getByText('1.23 NTV1')).toBeDefined();
    expect(getByText('$1.23')).toBeDefined();

    expect(getByText('Test Token 1')).toBeDefined();
    expect(getByText('2.34 TST1')).toBeDefined();
    expect(getByText('$2.34')).toBeDefined();
  });

  describe('on token select', () => {
    it('sets pay asset', async () => {
      const { findByText } = render();

      fireEvent.press(await findByText('Test Token 1'));

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKENS_MOCK[1].address, CHAIN_ID_1_MOCK),
      });
    });

    it('does not call setPayToken when the selected token matches the current payToken', async () => {
      const { findByText } = render();

      fireEvent.press(await findByText('Native Token 1'));

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('clears paymentOverride when a new token is selected', async () => {
      const { findByText } = render();

      fireEvent.press(await findByText('Test Token 1'));

      await waitFor(() => {
        expect(mockClearPaymentOverride).toHaveBeenCalled();
      });
    });

    it('clears paymentOverride when the selected token matches the current payToken', async () => {
      const { findByText } = render();

      fireEvent.press(await findByText('Native Token 1'));

      await waitFor(() => {
        expect(mockClearPaymentOverride).toHaveBeenCalled();
      });
    });

    it('does not clear paymentOverride until a token is selected', async () => {
      const { findByText } = render();

      await findByText('Test Token 1');

      expect(mockClearPaymentOverride).not.toHaveBeenCalled();
    });

    it.each([
      TransactionType.perpsDepositAndOrder,
      TransactionType.perpsLighterDepositAndOrder,
    ])(
      'calls onPerpsPaymentTokenChange via close callback when type is %s',
      async (type) => {
        useTransactionMetadataRequestMock.mockReturnValue({
          id: transactionIdMock,
          chainId: CHAIN_ID_1_MOCK,
          networkClientId: '',
          status: TransactionStatus.unapproved,
          time: 0,
          txParams: { from: EMPTY_ADDRESS },
          type,
        });

        const { findByText } = render();

        fireEvent.press(await findByText('Test Token 1'));

        expect(onPerpsPaymentTokenChangeMock).toHaveBeenCalledWith(
          expect.objectContaining({
            address: TOKENS_MOCK[1].address,
            chainId: TOKENS_MOCK[1].chainId,
          }),
        );
        // Selecting a Perps token via this nested picker must mark the selection
        // so PerpsPayRow doesn't misread the sheet close as a dismissal.
        expect(markPerpsPaymentTokenSelection).toHaveBeenCalled();
      },
    );

    it('calls onPredictPaymentTokenChange via close callback when type is predictDepositAndOrder', async () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        chainId: CHAIN_ID_1_MOCK,
        networkClientId: '',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: EMPTY_ADDRESS },
        type: TransactionType.predictDepositAndOrder,
      });

      const { findByText } = render();

      fireEvent.press(await findByText('Test Token 1'));

      expect(onPredictPaymentTokenChangeMock).toHaveBeenCalledWith(
        expect.objectContaining({
          address: TOKENS_MOCK[1].address,
          chainId: TOKENS_MOCK[1].chainId,
        }),
      );
      expect(setPayTokenMock).not.toHaveBeenCalled();
    });
  });

  it('uses perpsBalanceTokenFilter when transaction type is perpsDepositAndOrder', () => {
    const perpsFilterFn = jest.fn((tokens: AssetType[]) => tokens);
    usePerpsBalanceTokenFilterMock.mockReturnValue(perpsFilterFn);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      chainId: CHAIN_ID_1_MOCK,
      networkClientId: '',
      status: TransactionStatus.unapproved,
      time: 0,
      txParams: { from: EMPTY_ADDRESS },
      type: TransactionType.perpsDepositAndOrder,
    });

    render();

    expect(perpsFilterFn).toHaveBeenCalledWith(TOKENS_MOCK);
  });

  it('does not use perpsBalanceTokenFilter when transaction type is perpsLighterDepositAndOrder', () => {
    const perpsFilterFn = jest.fn((tokens: AssetType[]) => tokens);
    usePerpsBalanceTokenFilterMock.mockReturnValue(perpsFilterFn);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      chainId: CHAIN_ID_1_MOCK,
      networkClientId: '',
      status: TransactionStatus.unapproved,
      time: 0,
      txParams: { from: EMPTY_ADDRESS },
      type: TransactionType.perpsLighterDepositAndOrder,
    });

    render();

    expect(perpsFilterFn).not.toHaveBeenCalled();
  });

  it('uses predictBalanceTokenFilter when transaction type is predictDepositAndOrder', () => {
    const predictFilterFn = jest.fn((tokens: AssetType[]) => tokens);
    usePredictBalanceTokenFilterMock.mockReturnValue(predictFilterFn);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      chainId: CHAIN_ID_1_MOCK,
      networkClientId: '',
      status: TransactionStatus.unapproved,
      time: 0,
      txParams: { from: EMPTY_ADDRESS },
      type: TransactionType.predictDepositAndOrder,
    });

    render();

    expect(predictFilterFn).toHaveBeenCalledWith(TOKENS_MOCK);
  });

  describe('withdraw mode', () => {
    beforeEach(() => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });

      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        chainId: CHAIN_ID_1_MOCK,
        networkClientId: '',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: EMPTY_ADDRESS },
        type: TransactionType.predictWithdraw,
        nestedTransactions: [{ type: TransactionType.predictWithdraw }],
      });
    });

    it('shows "Select a token" title for withdrawal transactions', () => {
      const { getByText } = render();
      expect(getByText('Select a token')).toBeDefined();
    });

    it('bypasses getAvailableTokens for withdrawal transactions', () => {
      render();
      // For withdrawals, getAvailableTokens should NOT be called since
      // withdrawals use a separate token filter path
      expect(getAvailableTokensMock).not.toHaveBeenCalled();
    });

    it('uses withdrawTokenFilter for withdrawal transactions', () => {
      const withdrawFilterFn = jest.fn((tokens: AssetType[]) => tokens);
      useWithdrawTokenFilterMock.mockReturnValue(withdrawFilterFn);

      render();

      expect(withdrawFilterFn).toHaveBeenCalledWith(expect.any(Array));
      expect(getAvailableTokensMock).not.toHaveBeenCalled();
    });

    it('does not render no-fee tags for withdrawal transactions', async () => {
      const withdrawToken = {
        accountType: EthAccountType.Eoa,
        address: '0xWithdrawToken',
        balance: '1',
        balanceInSelectedCurrency: '$1.00',
        chainId: CHAIN_ID_1_MOCK,
        decimals: 6,
        name: 'Withdraw Token',
        standard: TokenStandard.ERC20,
        symbol: 'WITHDRAW',
      } as AssetType;
      useWithdrawTokenFilterMock.mockReturnValue(
        jest.fn(() => [withdrawToken]),
      );

      const { findByText } = render();

      expect(await findByText('Withdraw Token')).toBeOnTheScreen();
      expect(mockRenderNoFeeTag).not.toHaveBeenCalled();
    });

    it('renders no-fee tags for Money Account withdrawals', async () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        chainId: CHAIN_ID_1_MOCK,
        networkClientId: '',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: EMPTY_ADDRESS },
        type: TransactionType.moneyAccountWithdraw,
        nestedTransactions: [{ type: TransactionType.moneyAccountWithdraw }],
      });

      const withdrawToken = {
        accountType: EthAccountType.Eoa,
        address: '0xWithdrawToken',
        balance: '1',
        balanceInSelectedCurrency: '$1.00',
        chainId: CHAIN_ID_1_MOCK,
        decimals: 6,
        name: 'Withdraw Token',
        standard: TokenStandard.ERC20,
        symbol: 'WITHDRAW',
      } as AssetType;
      useWithdrawTokenFilterMock.mockReturnValue(
        jest.fn(() => [withdrawToken]),
      );

      const { findByText } = render();

      expect(await findByText('Withdraw Token')).toBeOnTheScreen();
      expect(mockRenderNoFeeTag).toHaveBeenCalled();
    });

    it('awaits ensurePayToken before calling setPayToken for zero-balance withdraw token', async () => {
      const callOrder: string[] = [];

      mockEnsurePayToken.mockImplementation(
        async () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              callOrder.push('ensurePayToken');
              resolve();
            }, 0);
          }),
      );

      setPayTokenMock.mockImplementation(() => {
        callOrder.push('setPayToken');
      });

      const zeroBalanceToken = {
        accountType: EthAccountType.Eoa,
        address: '0xZeroBalanceToken',
        balance: '0',
        balanceInSelectedCurrency: '$0.00',
        chainId: CHAIN_ID_1_MOCK,
        decimals: 6,
        name: 'Zero Token',
        standard: TokenStandard.ERC20,
        symbol: 'ZERO',
      } as AssetType;

      useWithdrawTokenFilterMock.mockReturnValue(
        jest.fn(() => [zeroBalanceToken]),
      );

      const { findByText } = render();

      fireEvent.press(await findByText('Zero Token'));

      await waitFor(() => {
        expect(setPayTokenMock).toHaveBeenCalled();
      });

      expect(mockEnsurePayToken).toHaveBeenCalled();
      expect(callOrder).toStrictEqual(['ensurePayToken', 'setPayToken']);
    });

    it('passes token metadata to ensurePayToken for zero-balance token', async () => {
      const zeroBalanceToken = {
        accountType: EthAccountType.Eoa,
        address: '0xZeroBalanceToken',
        balance: '0',
        balanceInSelectedCurrency: '$0.00',
        chainId: CHAIN_ID_1_MOCK,
        decimals: 6,
        image: 'https://example.com/token.png',
        name: 'Zero Token',
        standard: TokenStandard.ERC20,
        symbol: 'ZERO',
      } as AssetType;

      useWithdrawTokenFilterMock.mockReturnValue(
        jest.fn(() => [zeroBalanceToken]),
      );

      const { findByText } = render();

      fireEvent.press(await findByText('Zero Token'));

      expect(mockEnsurePayToken).toHaveBeenCalledWith(
        expect.objectContaining({
          address: '0xZeroBalanceToken',
          symbol: 'ZERO',
          decimals: 6,
          name: 'Zero Token',
        }),
      );
    });
  });

  describe('shared picker for standard deposits', () => {
    beforeEach(() => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        chainId: CHAIN_ID_1_MOCK,
        networkClientId: '',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: EMPTY_ADDRESS },
        type: TransactionType.perpsDeposit,
      });
    });

    it('applies the selected asset only after the shared sheet dismisses', () => {
      const assetId = evmAssetId(TOKENS_MOCK[6].address, CHAIN_ID_1_MOCK);
      getAvailableTokensMock.mockReturnValue([
        { ...TOKENS_MOCK[6], caipAssetId: assetId },
        { ...TOKENS_MOCK[1], disabled: true, disabledMessage: 'Unavailable' },
      ]);

      render();
      const picker = jest.mocked(SharedPayWithModal).mock.lastCall?.[0];
      expect(picker?.options[0].balanceFiat).toBe('$6.78');
      expect(picker?.options[1]).toMatchObject({
        disabled: true,
        disabledMessage: 'Unavailable',
      });
      act(() => picker?.onSelect(assetId));
      expect(setPayTokenMock).not.toHaveBeenCalled();

      act(() => picker?.onDismiss?.());

      expect(setPayTokenMock).toHaveBeenCalledWith({ assetId });
      expect(mockClearPaymentOverride).toHaveBeenCalledTimes(1);
    });

    it('preserves the current choice when the sheet dismisses without selection', () => {
      getAvailableTokensMock.mockReturnValue([TOKENS_MOCK[6]]);
      render();
      const picker = jest.mocked(SharedPayWithModal).mock.lastCall?.[0];
      expect(picker).toBeDefined();

      act(() => picker?.onDismiss?.());

      expect(setPayTokenMock).not.toHaveBeenCalled();
      expect(mockClearPaymentOverride).not.toHaveBeenCalled();
    });

    it('uses the full picker when assets span multiple networks', () => {
      getAvailableTokensMock.mockReturnValue([TOKENS_MOCK[5], TOKENS_MOCK[6]]);

      render();

      expect(SharedPayWithModal).not.toHaveBeenCalled();
    });
  });

  describe('no-fee tags by flow', () => {
    const setFlow = (type: TransactionType) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        chainId: CHAIN_ID_1_MOCK,
        networkClientId: '',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: EMPTY_ADDRESS },
        type,
        nestedTransactions: [{ type }],
      });
    };

    it('renders no-fee tags for Money Account deposits', async () => {
      setFlow(TransactionType.moneyAccountDeposit);

      const { findByText } = render();

      expect(await findByText('TST1')).toBeOnTheScreen();
      expect(mockRenderNoFeeTag).toHaveBeenCalled();
    });

    it('renders no-fee tags for membership subscription deposits', async () => {
      setFlow(TransactionType.membershipSubscription);

      const { findByText } = render();

      expect(await findByText('TST1')).toBeOnTheScreen();
      expect(mockRenderNoFeeTag).toHaveBeenCalled();
    });

    it.each([
      ['perps deposit', TransactionType.perpsDepositAndOrder],
      ['lighter perps deposit', TransactionType.perpsLighterDepositAndOrder],
      ['predict deposit', TransactionType.predictDepositAndOrder],
    ])('does not render no-fee tags for %s', async (_label, type) => {
      setFlow(type);

      const { findByText } = render();

      expect(await findByText('TST1')).toBeOnTheScreen();
      expect(mockRenderNoFeeTag).not.toHaveBeenCalled();
    });
  });

  describe('fiat payment', () => {
    it('passes fiatPayment to getAvailableTokens', () => {
      const fiatPaymentMock = { selectedPaymentMethodId: 'pm-card' };
      jest
        .mocked(useTransactionPayFiatPayment)
        .mockReturnValue(fiatPaymentMock);

      render();

      expect(getAvailableTokensMock).toHaveBeenCalledWith(
        expect.objectContaining({ fiatPayment: fiatPaymentMock }),
      );
    });
  });

  describe('minimumUsableTokenBalance', () => {
    it('passes minimumUsableTokenBalance from feature flag to getAvailableTokens', () => {
      renderScreen(
        PayWithModal,
        {
          name: Routes.CONFIRMATION_PAY_WITH_MODAL,
        },
        {
          state: merge(
            {},
            initialState,
            transactionApprovalControllerMock,
            simpleSendTransactionControllerMock,
            otherControllersMock,
            {
              engine: {
                backgroundState: {
                  RemoteFeatureFlagController: {
                    remoteFeatureFlags: {
                      confirmations_pay_tokens: {
                        minimumUsableTokenBalance: 0.01,
                      },
                    },
                  },
                },
              },
            },
          ),
        },
      );

      expect(getAvailableTokensMock).toHaveBeenCalledWith(
        expect.objectContaining({ minimumUsableTokenBalance: 0.01 }),
      );
    });
  });
});
