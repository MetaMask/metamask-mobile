import { merge } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import {
  useAutomaticTransactionPayToken,
  SetPayTokenRequest,
} from './useAutomaticTransactionPayToken';
import { useTransactionPayToken } from './useTransactionPayToken';
import {
  simpleSendTransactionControllerMock,
  transactionIdMock,
} from '../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import {
  MetaMaskPayTokensFlags,
  selectMetaMaskPayTokensFlags,
  selectRelayFixedSpread,
} from '../../../../../selectors/featureFlagController/confirmations';
import { RelayFixedSpreadConfig } from '../../utils/relayFixedSpread';
import { isHardwareAccount } from '../../../../../util/address';
import { CHAIN_IDS, TransactionType } from '@metamask/transaction-controller';
import {
  PaymentOverride,
  TransactionPayRequiredToken,
} from '@metamask/transaction-pay-controller';
import { Hex } from '@metamask/utils';
import {
  useTransactionPayFiatPayment,
  useTransactionPayRequiredTokens,
} from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import { AssetType } from '../../types/token';
import { useWithdrawTokenFilter } from './useWithdrawTokenFilter';
import { useRampsPaymentMethods } from '../../../../UI/Ramp/hooks/useRampsPaymentMethods';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { MUSD_TOKEN_ADDRESS } from '../../../../UI/Earn/constants/musd';
import { selectLastWithdrawTokenByType } from '../../../../../selectors/transactionController';
import { selectPaymentOverrideByTransactionId } from '../../../../../selectors/transactionPayController';
import { useIsFiatPaymentAvailable } from './useIsFiatPaymentAvailable';
import { useMMPayFiatConfig } from './useMMPayFiatConfig';
import { useAutomaticMoneyAccountPayToken } from './useAutomaticMoneyAccountPayToken';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import {
  buildPaymentTokenMock,
  evmAssetId,
} from '../../__mocks__/pay-token.mock';
import Engine from '../../../../../core/Engine';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      TransactionPayController: {
        updateFiatPayment: jest.fn(),
      },
    },
  },
}));

jest.mock('./useIsMoneyAccountFlagDefault');
jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../transactions/useTransactionAccountOverride');
jest.mock('./useTransactionPayToken');
jest.mock('../../../../../util/address');
jest.mock('../../../../../selectors/transactionPayController');
jest.mock('./useTransactionPayData');
jest.mock('./useTransactionPayAvailableTokens');
jest.mock('./useWithdrawTokenFilter');
jest.mock('../../../../UI/Ramp/hooks/useRampsPaymentMethods');
jest.mock('./useIsFiatPaymentAvailable');
jest.mock('./useMMPayFiatConfig');
jest.mock('./useAutomaticMoneyAccountPayToken');
jest.mock('../../../../../selectors/transactionController', () => ({
  ...jest.requireActual('../../../../../selectors/transactionController'),
  selectLastWithdrawTokenByType: jest.fn(),
}));
jest.mock(
  '../../../../../selectors/featureFlagController/confirmations',
  () => ({
    ...jest.requireActual(
      '../../../../../selectors/featureFlagController/confirmations',
    ),
    selectMetaMaskPayTokensFlags: jest.fn(),
    selectRelayFixedSpread: jest.fn(),
  }),
);

const TOKEN_ADDRESS_1_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const TOKEN_ADDRESS_2_MOCK = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
const TOKEN_ADDRESS_3_MOCK = '0xabc1234567890abcdef1234567890abcdef12345678';
const PREFERRED_TOKEN_ADDRESS_MOCK =
  '0x9999999999999999999999999999999999999999';
const CHAIN_ID_1_MOCK = '0x1';
const CHAIN_ID_2_MOCK = '0x2';
const PREFERRED_CHAIN_ID_MOCK = '0x3';

const STATE_MOCK = merge(
  {},
  simpleSendTransactionControllerMock,
  transactionApprovalControllerMock,
  {
    engine: {
      backgroundState: {
        TransactionController: {
          transactions: [
            {
              type: TransactionType.perpsDeposit,
            },
          ],
        },
      },
    },
  },
);

function runHook({
  autoSelectFiatPayment = false,
  disable = false,
  preferredToken,
}: {
  autoSelectFiatPayment?: boolean;
  disable?: boolean;
  preferredToken?: SetPayTokenRequest;
} = {}) {
  return renderHookWithProvider(
    () =>
      useAutomaticTransactionPayToken({
        autoSelectFiatPayment,
        disable,
        preferredToken,
      }),
    {
      state: STATE_MOCK,
    },
  );
}

describe('useAutomaticTransactionPayToken', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );
  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );
  const useWithdrawTokenFilterMock = jest.mocked(useWithdrawTokenFilter);
  const isHardwareAccountMock = jest.mocked(isHardwareAccount);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const selectMetaMaskPayTokensFlagsMock = jest.mocked(
    selectMetaMaskPayTokensFlags,
  );
  const selectRelayFixedSpreadMock = jest.mocked(selectRelayFixedSpread);
  const useAutomaticMoneyAccountPayTokenMock = jest.mocked(
    useAutomaticMoneyAccountPayToken,
  );
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );
  const useTransactionAccountOverrideMock = jest.mocked(
    useTransactionAccountOverride,
  );

  const setPayTokenMock: jest.MockedFn<
    ReturnType<typeof useTransactionPayToken>['setPayToken']
  > = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });

    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK as Hex,
        chainId: CHAIN_ID_1_MOCK as Hex,
      } as TransactionPayRequiredToken,
    ]);

    isHardwareAccountMock.mockReturnValue(false);
    useWithdrawTokenFilterMock.mockReturnValue((tokens) => tokens);

    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: { default: [], overrides: {} },
      minimumRequiredTokenBalance: 0,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    selectRelayFixedSpreadMock.mockReturnValue({ routes: [] });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.perpsDeposit,
      txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
    } as never);

    useTransactionAccountOverrideMock.mockReturnValue(undefined);

    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);

    jest.mocked(useRampsPaymentMethods).mockReturnValue({
      paymentMethods: [],
      selectedPaymentMethod: null,
      setSelectedPaymentMethod: jest.fn(),
      isLoading: false,
      isFetching: false,
      status: 'success',
      isSuccess: true,
      error: null,
    });

    jest.mocked(useIsFiatPaymentAvailable).mockReturnValue(false);
    jest.mocked(useMMPayFiatConfig).mockReturnValue({
      enabledTransactionTypes: [],
      maxDelayMinutesForPaymentMethods: 10,
    });

    useAutomaticMoneyAccountPayTokenMock.mockReturnValue({
      isPending: false,
      shouldSelect: false,
    });
    jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(false);
  });

  it('selects first token', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_3_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('does not select token when no tokens with balance and fiat unavailable', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [] as AssetType[],
      hasTokens: false,
    });

    runHook();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does nothing if no required tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);

    runHook();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects the first EVM target token if hardware wallet', () => {
    useTransactionPayRequiredTokensMock.mockReturnValue([
      { address: '0xabc', assetId: 'solana:mainnet/token:abc' },
      { address: TOKEN_ADDRESS_1_MOCK, chainId: CHAIN_ID_1_MOCK },
    ] as never);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_3_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    isHardwareAccountMock.mockReturnValue(true);

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('selected nothing if disabled', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook({ disable: true });

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects preferred payment token when provided with available tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(
        PREFERRED_TOKEN_ADDRESS_MOCK,
        PREFERRED_CHAIN_ID_MOCK,
      ),
    });
  });

  it('ignores preferred payment token when using hardware wallet', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_3_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    isHardwareAccountMock.mockReturnValue(true);

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('does not select token when preferred payment token provided but no tokens available and fiat unavailable', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [] as AssetType[],
      hasTokens: false,
    });

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects first available token when preferred token not in available tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('selects preferred token with highest fiat balance among eligible tokens', () => {
    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          perpsDeposit: [
            {
              address: TOKEN_ADDRESS_2_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              successRate: 0.7,
            },
            {
              address: TOKEN_ADDRESS_1_MOCK,
              chainId: CHAIN_ID_1_MOCK,
              successRate: 0.95,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 5,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 10 },
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 20 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('selects higher balance token over higher successRate token', () => {
    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          perpsDeposit: [
            {
              address: TOKEN_ADDRESS_1_MOCK,
              chainId: CHAIN_ID_1_MOCK,
              successRate: 0.95,
            },
            {
              address: TOKEN_ADDRESS_2_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              successRate: 0.7,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 10,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 15 },
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 500 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('skips preferred token from flags if balance is below minimum', () => {
    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          perpsDeposit: [
            {
              address: TOKEN_ADDRESS_1_MOCK,
              chainId: CHAIN_ID_1_MOCK,
              successRate: 0.95,
            },
            {
              address: TOKEN_ADDRESS_2_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              successRate: 0.7,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 15,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 20 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('falls back to first available token when no preferred tokens meet minimum balance', () => {
    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          perpsDeposit: [
            {
              address: TOKEN_ADDRESS_1_MOCK,
              chainId: CHAIN_ID_1_MOCK,
              successRate: 0.95,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 100,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 5 },
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('uses override tokens for predict deposit transactions', () => {
    const predictStateMock = merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      {
        engine: {
          backgroundState: {
            TransactionController: {
              transactions: [
                {
                  type: TransactionType.predictDeposit,
                },
              ],
            },
          },
        },
      },
    );

    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          predictDeposit: [
            {
              address: TOKEN_ADDRESS_2_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              successRate: 0.9,
            },
          ],
          perpsDeposit: [
            {
              address: TOKEN_ADDRESS_3_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              successRate: 0.8,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 0,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.predictDeposit,
      txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
    } as never);

    renderHookWithProvider(() => useAutomaticTransactionPayToken(), {
      state: predictStateMock,
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('prefers preferred token over last used token for money account withdraw', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          balance: '1',
          chainId: CHAIN_ID_2_MOCK,
          symbol: 'USDC',
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          balance: '1',
          chainId: PREFERRED_CHAIN_ID_MOCK,
          symbol: 'mUSD',
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountWithdraw,
      txParams: { from: '0x123' },
    } as never);

    jest.mocked(selectLastWithdrawTokenByType).mockReturnValue({
      address: TOKEN_ADDRESS_2_MOCK,
      chainId: CHAIN_ID_2_MOCK,
    });

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(
        PREFERRED_TOKEN_ADDRESS_MOCK,
        PREFERRED_CHAIN_ID_MOCK,
      ),
    });
  });

  it('falls back to last used token for money account withdraw when preferred token is unavailable', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          balance: '1',
          chainId: CHAIN_ID_2_MOCK,
          symbol: 'USDC',
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountWithdraw,
      txParams: { from: '0x123' },
    } as never);

    jest.mocked(selectLastWithdrawTokenByType).mockReturnValue({
      address: TOKEN_ADDRESS_2_MOCK,
      chainId: CHAIN_ID_2_MOCK,
    });

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('selects the required destination token for a withdraw when no preferred, last used, or flag token matches', () => {
    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK as Hex,
        chainId: CHAIN_ID_1_MOCK as Hex,
      } as TransactionPayRequiredToken,
    ]);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          symbol: 'USDC',
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountWithdraw,
      txParams: { from: '0x123' },
    } as never);

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('does not auto-select a token for a withdraw when there is no required destination token', () => {
    useTransactionPayRequiredTokensMock.mockReturnValue([]);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          symbol: 'USDC',
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountWithdraw,
      txParams: { from: '0x123' },
    } as never);

    runHook();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects last used token for predict withdraw from nested transaction history', () => {
    const predictWithdrawStateMock = merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      {
        engine: {
          backgroundState: {
            TransactionController: {
              transactions: [
                {
                  id: transactionIdMock,
                  nestedTransactions: [
                    { type: TransactionType.predictWithdraw },
                  ],
                  status: 'unapproved',
                  time: 200,
                  txParams: { from: '0x123' },
                  type: TransactionType.batch,
                },
                {
                  id: 'previous-predict-withdraw',
                  metamaskPay: {
                    chainId: CHAIN_ID_2_MOCK,
                    tokenAddress: TOKEN_ADDRESS_2_MOCK,
                  },
                  nestedTransactions: [
                    { type: TransactionType.predictWithdraw },
                  ],
                  status: 'confirmed',
                  time: 100,
                  txParams: { from: '0x123' },
                  type: TransactionType.batch,
                },
              ],
            },
          },
        },
      },
    );

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          balance: '1',
          chainId: CHAIN_ID_2_MOCK,
          symbol: 'BNB',
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          balance: '1',
          chainId: PREFERRED_CHAIN_ID_MOCK,
          symbol: 'MUSD',
        },
      ] as AssetType[],
      hasTokens: true,
    });
    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          predictWithdraw: [
            {
              address: PREFERRED_TOKEN_ADDRESS_MOCK,
              chainId: PREFERRED_CHAIN_ID_MOCK,
              successRate: 1,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 0,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.batch,
      nestedTransactions: [{ type: TransactionType.predictWithdraw }],
      txParams: { from: '0x123' },
    } as never);

    jest.mocked(selectLastWithdrawTokenByType).mockReturnValue({
      address: TOKEN_ADDRESS_2_MOCK,
      chainId: CHAIN_ID_2_MOCK,
    });

    renderHookWithProvider(() => useAutomaticTransactionPayToken(), {
      state: predictWithdrawStateMock,
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('treats missing fiat balance as 0 for minimum balance check', () => {
    selectMetaMaskPayTokensFlagsMock.mockReturnValue({
      preferredTokens: {
        default: [],
        overrides: {
          perpsDeposit: [
            {
              address: TOKEN_ADDRESS_1_MOCK,
              chainId: CHAIN_ID_1_MOCK,
              successRate: 0.95,
            },
            {
              address: TOKEN_ADDRESS_2_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              successRate: 0.7,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 5,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    });

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('does not re-select when payToken is already set and from unchanged', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
      setPayToken: setPayTokenMock,
    });

    runHook();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('re-selects pay token when from address changes', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.perpsDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook();

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
    setPayTokenMock.mockClear();

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.perpsDeposit,
      txParams: { from: '0xAddress2' },
    } as never);

    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
    });
  });

  it('does not re-select pay token on accountOverride change when auto-selecting fiat payment', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook({ autoSelectFiatPayment: true });

    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('re-selects pay token on accountOverride change in fiat flow after a pay token was selected', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
      setPayToken: setPayTokenMock,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook({ autoSelectFiatPayment: true });

    setPayTokenMock.mockClear();

    // Changing the account clears the pay token in the controller, so the
    // latch is what must allow the re-selection.
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });
    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');

    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('re-selects pay token on accountOverride change when not auto-selecting fiat payment', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook();

    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');

    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('re-selects pay token once tokens load for a newly selected accountOverride', () => {
    const fundedTokens = {
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    };

    useTransactionPayAvailableTokensMock.mockReturnValue(fundedTokens);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook();

    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionPayAvailableTokensMock.mockReturnValue(fundedTokens);

    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('re-selects pay token when switching back from an unfunded accountOverride', () => {
    const fundedTokens = {
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    };

    useTransactionPayAvailableTokensMock.mockReturnValue(fundedTokens);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');

    const { rerender } = runHook();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideB');
    rerender(undefined);

    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideC');
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });
    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideB');
    useTransactionPayAvailableTokensMock.mockReturnValue(fundedTokens);
    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
    });
  });

  it('does not re-select pay token again after the pending account change is handled', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 10 },
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook();

    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');
    rerender(undefined);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 20 },
        },
      ] as AssetType[],
      hasTokens: true,
    });
    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
  });

  it('does not re-select pay token when accountOverride changes for post-quote withdraws', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountWithdraw,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue('0xOverrideA');

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does not re-select pay token on from change for post-quote withdraws', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
      setPayToken: setPayTokenMock,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.predictWithdraw,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook();

    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.predictWithdraw,
      txParams: { from: '0xAddress2' },
    } as never);

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does not re-select on from change when disabled', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.perpsDeposit,
      txParams: { from: '0xAddress1' },
    } as never);

    const { rerender } = runHook({ disable: true });

    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.perpsDeposit,
      txParams: { from: '0xAddress2' },
    } as never);

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('re-selects pay token when payment override changes to MoneyAccount', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    const { rerender } = runHook();

    // Initial selection fires
    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
    setPayTokenMock.mockClear();

    // Simulate switching to money account
    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
    });
  });

  it('does not re-select MUSD when a Solana source sets the money override on a Money Account deposit', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });
    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
    } as never);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        balanceFiat: '300',
        balanceHuman: '2',
        balanceRaw: '2000000000',
        balanceUsd: '300',
        decimals: 9,
        symbol: 'SOL',
      },
      setPayToken: setPayTokenMock,
    });

    const { rerender } = runHook();
    setPayTokenMock.mockClear();

    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does not re-select on money override change when disabled', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    const { rerender } = runHook({ disable: true });

    expect(setPayTokenMock).not.toHaveBeenCalled();

    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('re-selects MUSD on money override change for post-quote transactions', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.batch,
      nestedTransactions: [{ type: TransactionType.moneyAccountWithdraw }],
      txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
    } as never);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
      setPayToken: setPayTokenMock,
    });

    const { rerender } = runHook();

    expect(setPayTokenMock).not.toHaveBeenCalled();
    setPayTokenMock.mockClear();

    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    rerender(undefined);

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
    });
  });

  it('does not re-select when money override has not changed', () => {
    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    const { rerender } = runHook();

    // Initial selection + money-override detection both fire on first render
    expect(setPayTokenMock).toHaveBeenCalledTimes(2);
    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
    });
    setPayTokenMock.mockClear();

    // Rerender with same override — money override useEffect should not fire again
    rerender(undefined);

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects MUSD on MONAD when payment override is MoneyAccount', () => {
    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
    });
  });

  it('selects MUSD on MONAD when payment override is MoneyAccount even in post-quote flow', () => {
    jest
      .mocked(selectPaymentOverrideByTransactionId)
      .mockReturnValue(PaymentOverride.MoneyAccount);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: transactionIdMock,
      type: TransactionType.moneyAccountWithdraw,
      txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
    } as never);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as AssetType[],
      hasTokens: true,
    });

    runHook({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    });

    // MoneyAccount override takes priority over preferredToken —
    // getBestToken returns MUSD unconditionally when isMoneyPaymentOverride is true
    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
    });
  });

  describe('money account deposit zero-balance tokens', () => {
    const musdPreferredFlags = {
      preferredTokens: {
        default: [],
        overrides: {
          moneyAccountDeposit: [
            {
              address: MUSD_TOKEN_ADDRESS,
              chainId: CHAIN_IDS.MONAD,
              successRate: 100,
            },
          ],
        },
      },
      minimumRequiredTokenBalance: 0,
      minimumUsableTokenBalance: 0,
      blockedTokens: {
        default: {
          chainIds: [],
          tokens: [],
        },
        overrides: {},
      },
    } as MetaMaskPayTokensFlags;

    beforeEach(() => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
      } as never);
    });

    it('selects the highest balance token over a zero-balance preferred token', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue(musdPreferredFlags);

      // Sorted by fiat balance descending, matching `useAccountTokens`.
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 50 },
          },
          {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            fiat: { balance: 0 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
      });
    });

    it('selects the preferred token when it has a balance', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue(musdPreferredFlags);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 50 },
          },
          {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            fiat: { balance: 10 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
      });
    });

    it('selects the highest balance token over a zero-balance no-fee token', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue({
        preferredTokens: { default: [], overrides: {} },
        minimumRequiredTokenBalance: 0,
        minimumUsableTokenBalance: 0,
        blockedTokens: {
          default: {
            chainIds: [],
            tokens: [],
          },
          overrides: {},
        },
      });

      selectRelayFixedSpreadMock.mockReturnValue({
        routes: [
          {
            sourceChain: CHAIN_ID_2_MOCK,
            sourceToken: TOKEN_ADDRESS_2_MOCK,
            targetChain: CHAIN_ID_2_MOCK,
            targetToken: TOKEN_ADDRESS_2_MOCK,
          },
        ],
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 50 },
          },
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
            fiat: { balance: 0 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
      });
    });

    it('selects a funded token over a zero-balance explicit preferred token', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 50 },
          },
          {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            fiat: { balance: 0 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook({
        preferredToken: {
          address: MUSD_TOKEN_ADDRESS,
          chainId: CHAIN_IDS.MONAD,
        },
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
      });
    });

    it('selects the highest balance token over a zero-balance preferred token for membership subscription deposits', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        type: TransactionType.membershipSubscription,
        txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
      } as never);
      selectMetaMaskPayTokensFlagsMock.mockReturnValue(musdPreferredFlags);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 50 },
          },
          {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            fiat: { balance: 0 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
      });
    });

    it('does not select a token when every balance is zero', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue(musdPreferredFlags);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            fiat: { balance: 0 },
          },
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 0 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('still selects a zero-balance preferred token for perps deposits', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionIdMock,
        type: TransactionType.perpsDeposit,
        txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
      } as never);

      selectMetaMaskPayTokensFlagsMock.mockReturnValue({
        ...musdPreferredFlags,
        preferredTokens: {
          default: [],
          overrides: {
            perpsDeposit:
              musdPreferredFlags.preferredTokens.overrides.moneyAccountDeposit,
          },
        },
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            fiat: { balance: 50 },
          },
          {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            fiat: { balance: 0 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
      });
    });
  });

  describe('no-fee token preference', () => {
    it('selects no-fee token over first available when no preferred tokens match', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue({
        preferredTokens: { default: [], overrides: {} },
        minimumRequiredTokenBalance: 5,
        minimumUsableTokenBalance: 0,
        blockedTokens: {
          default: {
            chainIds: [],
            tokens: [],
          },
          overrides: {},
        },
      });

      selectRelayFixedSpreadMock.mockReturnValue({
        routes: [
          {
            sourceChain: CHAIN_ID_2_MOCK,
            sourceToken: TOKEN_ADDRESS_2_MOCK,
            targetChain: CHAIN_ID_2_MOCK,
            targetToken: TOKEN_ADDRESS_2_MOCK,
          },
        ],
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            symbol: 'ETH',
            fiat: { balance: 10 },
          },
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
            symbol: 'USDC',
            fiat: { balance: 10 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
      });
    });

    it('does not select no-fee token when balance below minimum', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue({
        preferredTokens: { default: [], overrides: {} },
        minimumRequiredTokenBalance: 15,
        minimumUsableTokenBalance: 0,
        blockedTokens: {
          default: {
            chainIds: [],
            tokens: [],
          },
          overrides: {},
        },
      });

      selectRelayFixedSpreadMock.mockReturnValue({
        routes: [
          {
            sourceChain: CHAIN_ID_2_MOCK,
            sourceToken: TOKEN_ADDRESS_2_MOCK,
            targetChain: CHAIN_ID_2_MOCK,
            targetToken: TOKEN_ADDRESS_2_MOCK,
          },
        ],
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            symbol: 'ETH',
            fiat: { balance: 10 },
          },
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
            symbol: 'USDC',
            fiat: { balance: 10 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
      });
    });

    it('selects preferred flag tokens over no-fee tokens', () => {
      selectMetaMaskPayTokensFlagsMock.mockReturnValue({
        preferredTokens: {
          default: [],
          overrides: {
            perpsDeposit: [
              {
                address: TOKEN_ADDRESS_1_MOCK,
                chainId: CHAIN_ID_1_MOCK,
                successRate: 0.95,
              },
            ],
          },
        },
        minimumRequiredTokenBalance: 5,
        minimumUsableTokenBalance: 0,
        blockedTokens: {
          default: {
            chainIds: [],
            tokens: [],
          },
          overrides: {},
        },
      });

      selectRelayFixedSpreadMock.mockReturnValue({
        routes: [
          {
            sourceChain: CHAIN_ID_2_MOCK,
            sourceToken: TOKEN_ADDRESS_2_MOCK,
            targetChain: CHAIN_ID_2_MOCK,
            targetToken: TOKEN_ADDRESS_2_MOCK,
          },
        ],
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            symbol: 'ETH',
            fiat: { balance: 10 },
          },
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
            symbol: 'USDC',
            fiat: { balance: 10 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
      });
    });

    it.each([
      ['perpsWithdraw', TransactionType.perpsWithdraw],
      ['predictWithdraw', TransactionType.predictWithdraw],
      ['moneyAccountWithdraw', TransactionType.moneyAccountWithdraw],
    ])(
      'does not auto-select a no-fee token for %s (no pre-quote subsidy signal)',
      (_label, type) => {
        selectMetaMaskPayTokensFlagsMock.mockReturnValue({
          preferredTokens: { default: [], overrides: {} },
          minimumRequiredTokenBalance: 5,
          minimumUsableTokenBalance: 0,
          blockedTokens: {
            default: {
              chainIds: [],
              tokens: [],
            },
            overrides: {},
          },
        });

        selectRelayFixedSpreadMock.mockReturnValue({
          routes: [
            {
              sourceChain: CHAIN_ID_2_MOCK,
              sourceToken: TOKEN_ADDRESS_2_MOCK,
              targetChain: CHAIN_ID_2_MOCK,
              targetToken: TOKEN_ADDRESS_2_MOCK,
            },
          ],
        });

        useTransactionMetadataRequestMock.mockReturnValue({
          id: transactionIdMock,
          type,
          txParams: { from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164' },
        } as never);

        useTransactionPayAvailableTokensMock.mockReturnValue({
          availableTokens: [
            {
              address: TOKEN_ADDRESS_2_MOCK,
              chainId: CHAIN_ID_2_MOCK,
              symbol: 'USDC',
              fiat: { balance: 10 },
            },
          ] as AssetType[],
          hasTokens: true,
        });

        runHook();

        // Withdraws never auto-select the subsidized no-fee source token
        // (TOKEN_ADDRESS_2); they resolve to the required destination token
        // (TOKEN_ADDRESS_1) so quotes can be fetched.
        expect(setPayTokenMock).not.toHaveBeenCalledWith({
          assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
        });
        expect(setPayTokenMock).toHaveBeenCalledWith({
          assetId: evmAssetId(TOKEN_ADDRESS_1_MOCK, CHAIN_ID_1_MOCK),
        });
      },
    );
  });

  describe('money account fallback', () => {
    it('does not select a token while money account auto-select is pending', () => {
      useAutomaticMoneyAccountPayTokenMock.mockReturnValue({
        isPending: true,
        shouldSelect: false,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('does not select a token when money account auto-select should run', () => {
      useAutomaticMoneyAccountPayTokenMock.mockReturnValue({
        isPending: false,
        shouldSelect: true,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [] as AssetType[],
        hasTokens: false,
      });

      runHook();

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });
  });

  describe('money account flag default', () => {
    beforeEach(() => {
      jest.mocked(useIsMoneyAccountFlagDefault).mockReturnValue(true);
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
          },
        ] as AssetType[],
        hasTokens: true,
      });
    });

    it('waits for the money account override instead of selecting a token', () => {
      runHook();

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('selects MUSD once the money account override is applied', () => {
      const { rerender } = runHook();

      jest
        .mocked(selectPaymentOverrideByTransactionId)
        .mockReturnValue(PaymentOverride.MoneyAccount);

      rerender(undefined);

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(MUSD_TOKEN_ADDRESS, CHAIN_IDS.MONAD),
      });
    });
  });

  describe('disabled dust tokens', () => {
    it('skips disabled dust token and selects the enabled token', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            disabled: true,
            fiat: { balance: 0.005 },
          },
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
            disabled: false,
            fiat: { balance: 5 },
          },
        ] as AssetType[],
        hasTokens: true,
      });

      runHook();

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: evmAssetId(TOKEN_ADDRESS_2_MOCK, CHAIN_ID_2_MOCK),
      });
    });

    it('falls back to fiat payment when all tokens are disabled and fiat is available', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            disabled: true,
            fiat: { balance: 0.005 },
          },
        ] as AssetType[],
        hasTokens: false,
      });

      jest.mocked(useIsFiatPaymentAvailable).mockReturnValue(true);
      jest.mocked(useRampsPaymentMethods).mockReturnValue({
        paymentMethods: [{ id: 'pm-card', name: 'Card' }] as never,
        selectedPaymentMethod: null,
        setSelectedPaymentMethod: jest.fn(),
        isLoading: false,
        isFetching: false,
        status: 'success',
        isSuccess: true,
        error: null,
      });

      runHook();

      expect(setPayTokenMock).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).toHaveBeenCalledWith({
        transactionId: transactionIdMock,
        callback: expect.any(Function),
      });
    });

    it('selects no token when all tokens are disabled and fiat is unavailable', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          {
            address: TOKEN_ADDRESS_1_MOCK,
            chainId: CHAIN_ID_1_MOCK,
            disabled: true,
            fiat: { balance: 0.005 },
          },
        ] as AssetType[],
        hasTokens: false,
      });

      jest.mocked(useIsFiatPaymentAvailable).mockReturnValue(false);

      runHook();

      expect(setPayTokenMock).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).not.toHaveBeenCalled();
    });
  });
});
