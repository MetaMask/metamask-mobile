import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  applyMoneyAccountOverride,
  formatAmountForDisplay,
  getAvailableTokens,
  getBlockedTokensForTransactionType,
  getNetworkFeeUsdBN,
  getRequiredBalance,
  getTokenAddress,
  getTokenTransferData,
  hasNonZeroRequiredAsset,
  hasUnpricedRequiredAsset,
  isEvmRequiredToken,
  isMatchingPayToken,
  isNetworkFeeUnavailable,
  isTokenBlocked,
  payBalanceUsd,
  replaceAccountInNestedTransactions,
  resolvePreferredPayToken,
} from './transaction-pay';
import { updateAtomicBatchData } from '../../../../util/transaction-controller';
import Logger from '../../../../util/Logger';
import { MUSD_TOKEN_ADDRESS } from '../../../UI/Earn/constants/musd';
import { PERPS_MINIMUM_DEPOSIT } from '../constants/perps';
import { PREDICT_MINIMUM_DEPOSIT } from '../constants/predict';
import { NATIVE_TOKEN_ADDRESS } from '../constants/tokens';
import { EthAccountType, SolAccountType } from '@metamask/keyring-api';
import { AssetType, TokenStandard } from '../types/token';
import {
  PaymentOverride,
  TransactionPayRequiredToken,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { CaipAssetType, Hex } from '@metamask/utils';
import type {
  BlockedTokensListConfig,
  BlockedTokensConfig,
} from '../../../../selectors/featureFlagController/confirmations';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import { buildPaymentTokenMock, evmAssetId } from '../__mocks__/pay-token.mock';

jest.mock('../../../../util/transaction-controller', () => ({
  updateAtomicBatchData: jest.fn(),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      TransactionPayController: {
        setTransactionConfig: jest.fn(),
        updateFiatPayment: jest.fn(),
      },
    },
  },
}));

const CHAIN_ID_MOCK = '0x1';
const TO_MOCK = '0x0987654321098765432109876543210987654321';

const TOKEN_TRANSFER_DATA_MOCK =
  '0xa9059cbb0000000000000000000000007e5f4552091a69125d5dfcb7b8c2659029395bdf000000000000000000000000000000000000000000000000000000000000012c;';

const TOKEN_MOCK = {
  accountType: EthAccountType.Eoa,
  address: NATIVE_TOKEN_ADDRESS,
  balance: '1.23',
  balanceInSelectedCurrency: '$1.23',
  caipAssetId: evmAssetId(NATIVE_TOKEN_ADDRESS, CHAIN_ID_MOCK),
  chainId: CHAIN_ID_MOCK,
  decimals: 18,
  name: 'Native Token 1',
  standard: TokenStandard.ERC20,
  symbol: 'NTV1',
} as AssetType;

const ERC20_TOKEN_MOCK = {
  ...TOKEN_MOCK,
  address: '0x1234567890abcdef1234567890abcdef12345678',
  caipAssetId: evmAssetId(
    '0x1234567890abcdef1234567890abcdef12345678',
    CHAIN_ID_MOCK,
  ),
  name: 'Test Token',
  symbol: 'TST',
  balance: '2.34',
} as AssetType;

describe('Transaction Pay Utils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getRequiredBalance', () => {
    it.each([
      TransactionType.perpsDeposit,
      TransactionType.perpsLighterDeposit,
      TransactionType.perpsLighterDepositAndOrder,
    ])('returns value if transaction type is %s', (type) => {
      const transactionMeta = {
        type,
      } as TransactionMeta;

      expect(getRequiredBalance(transactionMeta)).toBe(PERPS_MINIMUM_DEPOSIT);
    });

    it('returns value if transaction type is predict deposit', () => {
      const transactionMeta = {
        nestedTransactions: [{ type: TransactionType.predictDeposit }],
      } as TransactionMeta;

      expect(getRequiredBalance(transactionMeta)).toBe(PREDICT_MINIMUM_DEPOSIT);
    });

    it.each([TransactionType.simpleSend, TransactionType.perpsDepositAndOrder])(
      'returns undefined if transaction type is %s',
      (type) => {
        const transactionMeta = {
          type,
        } as TransactionMeta;

        expect(getRequiredBalance(transactionMeta)).toBeUndefined();
      },
    );
  });

  describe('getTokenTransferData', () => {
    it('returns undefined if no token transfer data', () => {
      const transactionMeta = {
        txParams: {
          data: '0x1234',
          to: TO_MOCK,
        },
      } as TransactionMeta;

      expect(getTokenTransferData(transactionMeta)).toBeUndefined();
    });

    it('returns data from single transaction token transfer', () => {
      const transactionMeta = {
        txParams: {
          data: TOKEN_TRANSFER_DATA_MOCK,
          to: TO_MOCK,
        },
      } as TransactionMeta;

      expect(getTokenTransferData(transactionMeta)).toStrictEqual({
        data: TOKEN_TRANSFER_DATA_MOCK,
        to: TO_MOCK,
        index: undefined,
      });
    });

    it('returns data from nested transaction token transfer', () => {
      const transactionMeta = {
        txParams: {
          data: '0x1234',
          to: '0x5678',
        },
        nestedTransactions: [
          {
            data: '0x123456',
            to: '0x567890',
          },
          {
            data: TOKEN_TRANSFER_DATA_MOCK,
            to: TO_MOCK,
          },
        ],
      } as unknown as TransactionMeta;

      expect(getTokenTransferData(transactionMeta)).toStrictEqual({
        data: TOKEN_TRANSFER_DATA_MOCK,
        to: TO_MOCK,
        index: 1,
      });
    });
  });

  describe('isEvmRequiredToken', () => {
    it.each([
      ['a token without an asset ID', undefined, true],
      [
        'an EVM asset ID',
        'eip155:42161/erc20:0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        true,
      ],
      ['a Lighter balance', 'lighter:mainnet/perps:usdc', true],
      ['a Hyperliquid balance', 'hyperliq:mainnet/perps:usdc', true],
      [
        'a Solana asset ID',
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        false,
      ],
    ])('returns whether %s is an EVM token', (_name, assetId, expected) => {
      expect(
        isEvmRequiredToken({ assetId: assetId as CaipAssetType | undefined }),
      ).toBe(expected);
    });
  });

  describe('getTokenAddress', () => {
    it('ignores the stand-in address of a non-EVM required asset', () => {
      const transactionMeta = {
        requiredAssets: [
          { address: '0xabc', assetId: 'solana:mainnet/token:abc' },
        ],
        txParams: { to: '0x123' },
      } as unknown as TransactionMeta;

      expect(getTokenAddress(transactionMeta)).toBe('0x123');
    });

    it('returns token address from nested token transfer', () => {
      const transactionMeta = {
        txParams: {
          data: '0x1234',
          to: '0x5678',
        },
        nestedTransactions: [
          {
            data: '0x123456',
            to: '0x567890',
          },
          {
            data: TOKEN_TRANSFER_DATA_MOCK,
            to: TO_MOCK,
          },
        ],
      } as unknown as TransactionMeta;

      expect(getTokenAddress(transactionMeta)).toBe(TO_MOCK);
    });

    it('returns to param if no nested transfer', () => {
      const transactionMeta = {
        txParams: {
          data: TOKEN_TRANSFER_DATA_MOCK,
          to: TO_MOCK,
        },
      } as TransactionMeta;

      expect(getTokenAddress(transactionMeta)).toBe(TO_MOCK);
    });

    it('returns first requiredAsset address if no nested transfer and requiredAssets present', () => {
      const requiredAssetAddress =
        '0xrequiredAssetAddress00000000000000000000' as Hex;
      const transactionMeta = {
        txParams: {
          data: '0x1234',
          to: TO_MOCK,
        },
        requiredAssets: [
          {
            address: requiredAssetAddress,
            amount: '0x1' as Hex,
            standard: 'erc20',
          },
        ],
      } as TransactionMeta;

      expect(getTokenAddress(transactionMeta)).toBe(requiredAssetAddress);
    });

    it('falls back to txParams.to when requiredAssets is empty', () => {
      const transactionMeta = {
        txParams: {
          data: '0x1234',
          to: TO_MOCK,
        },
        requiredAssets: [],
      } as unknown as TransactionMeta;

      expect(getTokenAddress(transactionMeta)).toBe(TO_MOCK);
    });
  });

  describe('getAvailableTokens', () => {
    it('returns tokens if balance', () => {
      const result = getAvailableTokens({
        tokens: [TOKEN_MOCK] as AssetType[],
      });

      expect(result).toMatchObject([TOKEN_MOCK]);
    });

    it('returns token with zero balance if required token', async () => {
      const tokenWithZeroBalance = {
        ...TOKEN_MOCK,
        balance: '0',
        balanceInSelectedCurrency: '$0.00',
      } as AssetType;

      const result = getAvailableTokens({
        tokens: [tokenWithZeroBalance] as AssetType[],
        requiredTokens: [
          {
            address: TOKEN_MOCK.address as Hex,
            chainId: TOKEN_MOCK.chainId as Hex,
          } as TransactionPayRequiredToken,
        ],
      });

      expect(result).toMatchObject([tokenWithZeroBalance]);
    });

    it('returns token with zero balance if payment token', async () => {
      const tokenWithZeroBalance = {
        ...TOKEN_MOCK,
        balance: '0',
        balanceInSelectedCurrency: '$0.00',
      } as AssetType;

      const result = getAvailableTokens({
        tokens: [tokenWithZeroBalance] as AssetType[],
        payToken: buildPaymentTokenMock({
          address: TOKEN_MOCK.address,
          chainId: TOKEN_MOCK.chainId as Hex,
        }),
      });

      expect(result).toMatchObject([tokenWithZeroBalance]);
    });

    it('does not return token if no balance', async () => {
      const tokenWithZeroBalance = {
        ...TOKEN_MOCK,
        balance: '0',
        balanceInSelectedCurrency: '$0.00',
      } as AssetType;

      const result = getAvailableTokens({
        tokens: [tokenWithZeroBalance] as AssetType[],
      });

      expect(result).toStrictEqual([]);
    });

    it('does not return token if not ERC-20', async () => {
      const tokenWithWrongStandard = {
        ...TOKEN_MOCK,
        standard: TokenStandard.ERC721,
      } as AssetType;

      const result = getAvailableTokens({
        tokens: [tokenWithWrongStandard] as AssetType[],
      });

      expect(result).toStrictEqual([]);
    });

    it('does not return token if account type is not EVM', async () => {
      const tokenWithWrongAccountType = {
        ...TOKEN_MOCK,
        accountType: SolAccountType.DataAccount,
      } as AssetType;

      const result = getAvailableTokens({
        tokens: [tokenWithWrongAccountType] as AssetType[],
      });

      expect(result).toStrictEqual([]);
    });

    it('does not return token if on testnet', async () => {
      const tokenOnTestNet = {
        ...TOKEN_MOCK,
        chainId: CHAIN_IDS.SEPOLIA,
      } as AssetType;

      const result = getAvailableTokens({
        tokens: [tokenOnTestNet] as AssetType[],
      });

      expect(result).toStrictEqual([]);
    });

    it('does not throw and excludes token with undefined address', () => {
      const tokenWithoutAddress = {
        ...TOKEN_MOCK,
        address: undefined,
      } as unknown as AssetType;

      expect(() =>
        getAvailableTokens({
          tokens: [tokenWithoutAddress],
        }),
      ).not.toThrow();

      const result = getAvailableTokens({
        tokens: [tokenWithoutAddress],
      });

      expect(result).toStrictEqual([]);
    });

    it('does not throw when payToken is undefined and a candidate token has undefined address', () => {
      const tokenWithoutAddress = {
        ...TOKEN_MOCK,
        address: undefined,
        balance: '0',
      } as unknown as AssetType;

      expect(() =>
        getAvailableTokens({
          payToken: undefined,
          tokens: [tokenWithoutAddress, ERC20_TOKEN_MOCK],
        }),
      ).not.toThrow();
    });

    describe('disabled', () => {
      it('keeps token enabled when native balance is zero', () => {
        const result = getAvailableTokens({
          tokens: [ERC20_TOKEN_MOCK, { ...TOKEN_MOCK, balance: '0' }],
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
      });

      it('marks token as enabled when native balance exists', () => {
        const result = getAvailableTokens({
          tokens: [ERC20_TOKEN_MOCK, TOKEN_MOCK],
        });

        expect(result).toHaveLength(2);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
      });

      it('keeps token enabled when native token is not found in tokens list', () => {
        const result = getAvailableTokens({
          tokens: [ERC20_TOKEN_MOCK],
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
      });
    });

    describe('fiatPayment', () => {
      it('clears isSelected on all tokens when fiat payment is active', () => {
        const result = getAvailableTokens({
          tokens: [TOKEN_MOCK],
          payToken: buildPaymentTokenMock({
            address: TOKEN_MOCK.address,
            chainId: TOKEN_MOCK.chainId as Hex,
          }),
          fiatPayment: { selectedPaymentMethodId: 'pm-card' },
        });

        expect(result).toHaveLength(1);
        expect(result[0].isSelected).toBe(false);
      });

      it('preserves isSelected when fiat payment has no selected method', () => {
        const result = getAvailableTokens({
          tokens: [TOKEN_MOCK],
          payToken: buildPaymentTokenMock({
            address: TOKEN_MOCK.address,
            chainId: TOKEN_MOCK.chainId as Hex,
          }),
          fiatPayment: {},
        });

        expect(result).toHaveLength(1);
        expect(result[0].isSelected).toBe(true);
      });
    });

    describe('blockedTokens', () => {
      it('marks token as disabled when its chain is in blocklist chainIds', () => {
        const blockedTokens: BlockedTokensListConfig = {
          chainIds: [CHAIN_ID_MOCK],
          tokens: [],
        };

        const result = getAvailableTokens({
          tokens: [TOKEN_MOCK, ERC20_TOKEN_MOCK],
          blockedTokens,
        });

        expect(result).toHaveLength(2);
        expect(result[0].disabled).toBe(true);
        expect(result[0].disabledMessage).toBe(
          strings('pay_with_modal.not_supported'),
        );
        expect(result[1].disabled).toBe(true);
        expect(result[1].disabledMessage).toBe(
          strings('pay_with_modal.not_supported'),
        );
      });

      it('marks specific token as disabled when address+chainId matches blocklist', () => {
        const blockedTokens: BlockedTokensListConfig = {
          chainIds: [],
          tokens: [
            {
              address: ERC20_TOKEN_MOCK.address,
              chainId: ERC20_TOKEN_MOCK.chainId as string,
            },
          ],
        };

        const result = getAvailableTokens({
          tokens: [TOKEN_MOCK, ERC20_TOKEN_MOCK],
          blockedTokens,
        });

        expect(result).toHaveLength(2);
        expect(result[0].disabled).toBe(false);
        expect(result[1].disabled).toBe(true);
        expect(result[1].disabledMessage).toBe(
          strings('pay_with_modal.not_supported'),
        );
      });

      it('sorts blocked tokens to the bottom of the list', () => {
        const blockedTokens: BlockedTokensListConfig = {
          chainIds: [],
          tokens: [
            {
              address: TOKEN_MOCK.address,
              chainId: TOKEN_MOCK.chainId as string,
            },
          ],
        };

        const result = getAvailableTokens({
          tokens: [TOKEN_MOCK, ERC20_TOKEN_MOCK],
          blockedTokens,
        });

        expect(result).toHaveLength(2);
        expect(result[0].address).toBe(ERC20_TOKEN_MOCK.address);
        expect(result[0].disabled).toBe(false);
        expect(result[1].address).toBe(TOKEN_MOCK.address);
        expect(result[1].disabled).toBe(true);
      });

      it('does not disable non-blocked tokens', () => {
        const blockedTokens: BlockedTokensListConfig = {
          chainIds: ['0x999'],
          tokens: [{ address: '0xunrelated', chainId: '0x999' }],
        };

        const result = getAvailableTokens({
          tokens: [TOKEN_MOCK, ERC20_TOKEN_MOCK],
          blockedTokens,
        });

        expect(result).toHaveLength(2);
        expect(result[0].disabled).toBe(false);
        expect(result[1].disabled).toBe(false);
      });

      it('keeps token enabled when token is not blocked and native balance is zero', () => {
        const blockedTokens: BlockedTokensListConfig = {
          chainIds: [],
          tokens: [],
        };

        const result = getAvailableTokens({
          tokens: [ERC20_TOKEN_MOCK, { ...TOKEN_MOCK, balance: '0' }],
          blockedTokens,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
      });
    });

    describe('minimumUsableTokenBalance', () => {
      it('marks token as disabled when fiat balance is below minimumUsableTokenBalance', () => {
        const dustToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.001',
          fiat: { balance: 0.005 },
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [dustToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(true);
        expect(result[0].disabledMessage).toBe(
          strings('pay_with_modal.balance_too_low'),
        );
      });

      it('uses balanceInSelectedCurrencyAmount when present to evaluate dust threshold', () => {
        const dustToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.001',
          balanceInSelectedCurrencyAmount: 0.009,
          fiat: { balance: 1.5 },
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [dustToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(true);
        expect(result[0].disabledMessage).toBe(
          strings('pay_with_modal.balance_too_low'),
        );
      });

      it('keeps token enabled when balance equals or exceeds minimumUsableTokenBalance', () => {
        const exactToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.01',
          fiat: { balance: 0.01 },
        } as AssetType;
        const fundedToken = {
          ...TOKEN_MOCK,
          balance: '1',
          fiat: { balance: 10 },
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [exactToken, fundedToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(2);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
        expect(result[1].disabled).toBe(false);
        expect(result[1].disabledMessage).toBeUndefined();
      });

      it('keeps token enabled when minimumUsableTokenBalance is 0', () => {
        const dustToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.001',
          fiat: { balance: 0.005 },
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [dustToken],
          minimumUsableTokenBalance: 0,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
      });

      it('keeps token enabled when fiat value is missing', () => {
        const unpricedToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '10',
          balanceInSelectedCurrencyAmount: undefined,
          fiat: undefined,
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [unpricedToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(false);
        expect(result[0].disabledMessage).toBeUndefined();
      });

      it('keeps currently selected dust payToken in list and marks it disabled', () => {
        const dustSelectedToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.001',
          fiat: { balance: 0.005 },
        } as AssetType;

        const result = getAvailableTokens({
          payToken: buildPaymentTokenMock({
            address: ERC20_TOKEN_MOCK.address,
            chainId: ERC20_TOKEN_MOCK.chainId as Hex,
          }),
          tokens: [dustSelectedToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(1);
        expect(result[0].isSelected).toBe(true);
        expect(result[0].disabled).toBe(true);
        expect(result[0].disabledMessage).toBe(
          strings('pay_with_modal.balance_too_low'),
        );
      });

      it('keeps dust required token in list and marks it disabled', () => {
        const dustRequiredToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.001',
          fiat: { balance: 0.005 },
        } as AssetType;

        const result = getAvailableTokens({
          requiredTokens: [
            {
              address: ERC20_TOKEN_MOCK.address as Hex,
              chainId: ERC20_TOKEN_MOCK.chainId as Hex,
              skipIfBalance: false,
            } as TransactionPayRequiredToken,
          ],
          tokens: [dustRequiredToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(true);
        expect(result[0].disabledMessage).toBe(
          strings('pay_with_modal.balance_too_low'),
        );
      });

      it('prefers not_supported over balance_too_low when token is both blocked and dust', () => {
        const blockedDustToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '0.001',
          fiat: { balance: 0.005 },
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [blockedDustToken],
          blockedTokens: {
            chainIds: [ERC20_TOKEN_MOCK.chainId as string],
            tokens: [],
          },
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(1);
        expect(result[0].disabled).toBe(true);
        expect(result[0].disabledMessage).toBe(
          strings('pay_with_modal.not_supported'),
        );
      });

      it('sorts dust tokens to the bottom of the list', () => {
        const dustToken = {
          ...TOKEN_MOCK,
          balance: '0.001',
          fiat: { balance: 0.005 },
        } as AssetType;
        const usableToken = {
          ...ERC20_TOKEN_MOCK,
          balance: '5',
          fiat: { balance: 5 },
        } as AssetType;

        const result = getAvailableTokens({
          tokens: [dustToken, usableToken],
          minimumUsableTokenBalance: 0.01,
        });

        expect(result).toHaveLength(2);
        expect(result[0].address).toBe(usableToken.address);
        expect(result[0].disabled).toBe(false);
        expect(result[1].address).toBe(dustToken.address);
        expect(result[1].disabled).toBe(true);
      });
    });
  });

  describe('getBlockedTokensForTransactionType', () => {
    const defaultBlocked: BlockedTokensListConfig = {
      chainIds: ['0x1'],
      tokens: [],
    };

    const perpsBlocked: BlockedTokensListConfig = {
      chainIds: ['0xa4b1'],
      tokens: [{ address: '0xabc', chainId: '0x1' }],
    };

    const config: BlockedTokensConfig = {
      default: defaultBlocked,
      overrides: {
        perpsDeposit: perpsBlocked,
      },
    };

    it('returns override when transaction type has an override', () => {
      expect(
        getBlockedTokensForTransactionType(config, 'perpsDeposit'),
      ).toEqual(perpsBlocked);
    });

    it('returns default when transaction type has no override', () => {
      expect(
        getBlockedTokensForTransactionType(config, 'predictDeposit'),
      ).toEqual(defaultBlocked);
    });

    it('returns default when transaction type is undefined', () => {
      expect(getBlockedTokensForTransactionType(config, undefined)).toEqual(
        defaultBlocked,
      );
    });

    it('returns safe defaults when override has missing chainIds or tokens', () => {
      const partialConfig = {
        default: defaultBlocked,
        overrides: {
          perpsDeposit: {} as BlockedTokensListConfig,
        },
      };

      const result = getBlockedTokensForTransactionType(
        partialConfig,
        'perpsDeposit',
      );
      expect(result).toEqual({ chainIds: [], tokens: [] });
    });
  });

  describe('isTokenBlocked', () => {
    const blockedConfig: BlockedTokensListConfig = {
      chainIds: ['0xa4b1'],
      tokens: [{ address: '0xabc', chainId: '0x1' }],
    };

    it('returns true when token chain is in blocked chainIds', () => {
      expect(
        isTokenBlocked({ address: '0xany', chainId: '0xa4b1' }, blockedConfig),
      ).toBe(true);
    });

    it('returns true when token address+chainId matches a blocked token', () => {
      expect(
        isTokenBlocked({ address: '0xABC', chainId: '0x1' }, blockedConfig),
      ).toBe(true);
    });

    it('returns false when token does not match any blocked entry', () => {
      expect(
        isTokenBlocked({ address: '0xdef', chainId: '0x89' }, blockedConfig),
      ).toBe(false);
    });

    it('returns false with empty blocked config', () => {
      expect(
        isTokenBlocked(
          { address: '0xabc', chainId: '0x1' },
          { chainIds: [], tokens: [] },
        ),
      ).toBe(false);
    });
  });

  describe('replaceAccountInNestedTransactions', () => {
    const TRANSACTION_ID = 'tx-1';
    const OLD_ADDRESS = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const NEW_ADDRESS = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const OLD_WORD =
      '000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const NEW_WORD =
      '000000000000000000000000bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const SELECTOR = '0x23b872dd';

    const updateAtomicBatchDataMock = jest.mocked(updateAtomicBatchData);
    const loggerErrorMock = jest.mocked(Logger.error);

    beforeEach(() => {
      updateAtomicBatchDataMock.mockResolvedValue('0x');
    });

    it('replaces the old address word in nested transaction data', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [{ data: `${SELECTOR}${OLD_WORD}` as Hex }],
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).toHaveBeenCalledTimes(1);
      expect(updateAtomicBatchDataMock).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID,
        transactionIndex: 0,
        transactionData: `${SELECTOR}${NEW_WORD}`,
      });
    });

    it('replaces every occurrence within the same nested transaction data', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [
          { data: `${SELECTOR}${OLD_WORD}${OLD_WORD}` as Hex },
        ],
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID,
        transactionIndex: 0,
        transactionData: `${SELECTOR}${NEW_WORD}${NEW_WORD}`,
      });
    });

    it('matches address case-insensitively and writes lowercase output', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [
          { data: `${SELECTOR}${OLD_WORD.toUpperCase()}` as Hex },
        ],
        oldAddress: OLD_ADDRESS.toUpperCase(),
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID,
        transactionIndex: 0,
        transactionData: `${SELECTOR}${NEW_WORD}`,
      });
    });

    it('preserves the original index when only some nested transactions match', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [
          { data: '0xdeadbeef' },
          { data: `${SELECTOR}${OLD_WORD}` as Hex },
          { data: undefined },
        ],
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).toHaveBeenCalledTimes(1);
      expect(updateAtomicBatchDataMock).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID,
        transactionIndex: 1,
        transactionData: `${SELECTOR}${NEW_WORD}`,
      });
    });

    it('does nothing when oldAddress is undefined', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [{ data: `${SELECTOR}${OLD_WORD}` as Hex }],
        oldAddress: undefined,
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('does nothing when nestedTransactions is undefined or empty', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: undefined,
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [],
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('does nothing when old and new addresses are the same', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [{ data: `${SELECTOR}${OLD_WORD}` as Hex }],
        oldAddress: OLD_ADDRESS,
        newAddress: OLD_ADDRESS.toUpperCase(),
      });

      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('skips nested transactions whose data does not contain the old word', () => {
      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [{ data: '0xdeadbeef' }],
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });

      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('logs an error when updateAtomicBatchData rejects', async () => {
      const error = new Error('boom');
      updateAtomicBatchDataMock.mockRejectedValueOnce(error);

      replaceAccountInNestedTransactions({
        transactionId: TRANSACTION_ID,
        nestedTransactions: [{ data: `${SELECTOR}${OLD_WORD}` as Hex }],
        oldAddress: OLD_ADDRESS,
        newAddress: NEW_ADDRESS,
      });

      await Promise.resolve();
      await Promise.resolve();

      expect(loggerErrorMock).toHaveBeenCalledWith(
        error,
        'Failed to update account in nested transaction',
      );
    });
  });

  describe('isMatchingPayToken', () => {
    it('returns true when address and chainId match (case-insensitive)', () => {
      expect(
        isMatchingPayToken(
          { address: '0xABC', chainId: '0x1' },
          { address: '0xabc', chainId: '0x1' },
        ),
      ).toBe(true);
    });

    it('returns false when only address matches', () => {
      expect(
        isMatchingPayToken(
          { address: '0xabc', chainId: '0x1' },
          { address: '0xabc', chainId: '0x89' },
        ),
      ).toBe(false);
    });

    it('returns false when only chainId matches', () => {
      expect(
        isMatchingPayToken(
          { address: '0xabc', chainId: '0x1' },
          { address: '0xdef', chainId: '0x1' },
        ),
      ).toBe(false);
    });

    it('returns false when the token is undefined', () => {
      expect(
        isMatchingPayToken(undefined, { address: '0xabc', chainId: '0x1' }),
      ).toBe(false);
    });

    it('returns false when the target is undefined', () => {
      expect(
        isMatchingPayToken({ address: '0xabc', chainId: '0x1' }, undefined),
      ).toBe(false);
    });

    it('returns false when both arguments are undefined', () => {
      expect(isMatchingPayToken(undefined, undefined)).toBe(false);
    });

    it('returns false when the token has missing address or chainId fields', () => {
      expect(
        isMatchingPayToken(
          { chainId: '0x1' },
          { address: '0xabc', chainId: '0x1' },
        ),
      ).toBe(false);
      expect(
        isMatchingPayToken(
          { address: '0xabc' },
          { address: '0xabc', chainId: '0x1' },
        ),
      ).toBe(false);
    });
  });

  describe('resolvePreferredPayToken', () => {
    const OVERRIDE = {
      address: '0xabc' as Hex,
      chainId: '0x1' as Hex,
    };

    const withdrawTransactionMeta = {
      id: 'tx-1',
      type: TransactionType.moneyAccountWithdraw,
    } as unknown as TransactionMeta;

    const otherTransactionMeta = {
      id: 'tx-2',
      type: TransactionType.simpleSend,
    } as unknown as TransactionMeta;

    it('returns the explicit override when provided', () => {
      const result = resolvePreferredPayToken({
        override: OVERRIDE,
        transactionMeta: withdrawTransactionMeta,
      });

      expect(result).toBe(OVERRIDE);
    });

    it('returns the mUSD Monad fallback for moneyAccountWithdraw transactions when no override is provided', () => {
      const result = resolvePreferredPayToken({
        override: undefined,
        transactionMeta: withdrawTransactionMeta,
      });

      expect(result).toStrictEqual({
        address: MUSD_TOKEN_ADDRESS,
        chainId: CHAIN_IDS.MONAD,
      });
    });

    it('returns undefined for non-withdraw transactions when no override is provided', () => {
      const result = resolvePreferredPayToken({
        override: undefined,
        transactionMeta: otherTransactionMeta,
      });

      expect(result).toBeUndefined();
    });

    it('returns undefined when transactionMeta is undefined and no override is provided', () => {
      const result = resolvePreferredPayToken({
        override: undefined,
        transactionMeta: undefined,
      });

      expect(result).toBeUndefined();
    });

    it('prefers the override over the moneyAccountWithdraw fallback', () => {
      const result = resolvePreferredPayToken({
        override: OVERRIDE,
        transactionMeta: withdrawTransactionMeta,
      });

      expect(result).toBe(OVERRIDE);
      expect(result?.address).not.toBe(MUSD_TOKEN_ADDRESS);
    });
  });

  describe('applyMoneyAccountOverride', () => {
    const TRANSACTION_ID = 'tx-override-1';
    const MONEY_ADDRESS = '0xabc1111111111111111111111111111111111111';

    const setTransactionConfigMock = jest.mocked(
      Engine.context.TransactionPayController.setTransactionConfig,
    );
    const updateFiatPaymentMock = jest.mocked(
      Engine.context.TransactionPayController.updateFiatPayment,
    );

    function buildTransactionMeta(
      type: TransactionType,
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta {
      return {
        id: TRANSACTION_ID,
        type,
        ...overrides,
      } as TransactionMeta;
    }

    function runConfigCallback(): Record<string, unknown> {
      const config: Record<string, unknown> = {};
      setTransactionConfigMock.mock.calls[0][1](config);
      return config;
    }

    it('sets paymentOverride and atomic:false for perpsWithdraw', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        MONEY_ADDRESS,
        buildTransactionMeta(TransactionType.perpsWithdraw),
      );

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.atomic).toBe(false);
      expect(config.refundTo).toBeUndefined();
    });

    it('sets paymentOverride and atomic:false for predictWithdraw', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        MONEY_ADDRESS,
        buildTransactionMeta(TransactionType.predictWithdraw),
      );

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.atomic).toBe(false);
      expect(config.refundTo).toBeUndefined();
    });

    it('sets paymentOverride and refundTo but leaves atomic unset for moneyAccountDeposit', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        MONEY_ADDRESS,
        buildTransactionMeta(TransactionType.moneyAccountDeposit),
      );

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.atomic).toBeUndefined();
      expect(config.refundTo).toBe(MONEY_ADDRESS);
    });

    it.each([
      TransactionType.perpsDeposit,
      TransactionType.perpsLighterDeposit,
      TransactionType.perpsDepositAndOrder,
      TransactionType.perpsLighterDepositAndOrder,
      TransactionType.predictDeposit,
      TransactionType.predictDepositAndOrder,
    ] as const)(
      'sets refundTo but leaves atomic unset for %s',
      (transactionType) => {
        applyMoneyAccountOverride(
          TRANSACTION_ID,
          MONEY_ADDRESS,
          buildTransactionMeta(transactionType),
        );

        const config = runConfigCallback();

        expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
        expect(config.atomic).toBeUndefined();
        expect(config.refundTo).toBe(MONEY_ADDRESS);
      },
    );

    it('sets only paymentOverride for moneyAccountWithdraw (no atomic or refundTo)', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        MONEY_ADDRESS,
        buildTransactionMeta(TransactionType.moneyAccountWithdraw),
      );

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.atomic).toBeUndefined();
      expect(config.refundTo).toBeUndefined();
    });

    it('sets atomic:false when moneyAccountAddress is undefined for perps/predict withdraws', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        undefined,
        buildTransactionMeta(TransactionType.perpsWithdraw),
      );

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.atomic).toBe(false);
      expect(config.refundTo).toBeUndefined();
    });

    it('omits refundTo when moneyAccountAddress is undefined for moneyAccountDeposit', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        undefined,
        buildTransactionMeta(TransactionType.moneyAccountDeposit),
      );

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.refundTo).toBeUndefined();
    });

    it('sets paymentOverride and refundTo when transactionMeta is undefined', () => {
      applyMoneyAccountOverride(TRANSACTION_ID, MONEY_ADDRESS, undefined);

      const config = runConfigCallback();

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.atomic).toBeUndefined();
      expect(config.refundTo).toBe(MONEY_ADDRESS);
    });

    it('clears selectedPaymentMethodId via updateFiatPayment', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        MONEY_ADDRESS,
        buildTransactionMeta(TransactionType.moneyAccountDeposit),
      );

      expect(updateFiatPaymentMock).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID,
        callback: expect.any(Function),
      });

      const fp = { selectedPaymentMethodId: 'some-method' } as Record<
        string,
        unknown
      >;
      updateFiatPaymentMock.mock.calls[0][0].callback(fp);

      expect(fp.selectedPaymentMethodId).toBeUndefined();
    });

    it('preserves isMaxAmount when switching to Money Account', () => {
      applyMoneyAccountOverride(
        TRANSACTION_ID,
        MONEY_ADDRESS,
        buildTransactionMeta(TransactionType.predictDeposit),
      );

      const config: Record<string, unknown> = { isMaxAmount: true };
      setTransactionConfigMock.mock.calls[0][1](config);

      expect(config.paymentOverride).toBe(PaymentOverride.MoneyAccount);
      expect(config.isMaxAmount).toBe(true);
    });
  });

  describe('formatAmountForDisplay', () => {
    it('returns whole numbers unchanged', () => {
      expect(formatAmountForDisplay('500')).toBe('500');
    });

    it.each(['12.', '12.3', '12.34', '0.05'])(
      'returns %s unchanged when already within two decimals',
      (amount) => {
        expect(formatAmountForDisplay(amount)).toBe(amount);
      },
    );

    it('truncates rather than rounds so the result never exceeds the balance', () => {
      // The displayed value is re-typable through the keypad, so rounding up
      // would let the user enter an amount above their balance.
      expect(formatAmountForDisplay('50.389')).toBe('50.38');
    });

    it('never carries into the whole part', () => {
      expect(formatAmountForDisplay('1.999')).toBe('1.99');
    });

    it('truncates a long exact balance to cents', () => {
      expect(formatAmountForDisplay('2160.6159999')).toBe('2160.61');
    });

    it('truncates an amount using a comma separator', () => {
      expect(formatAmountForDisplay('50,389')).toBe('50.38');
    });

    it('returns the input unchanged when it is not a parseable number', () => {
      expect(formatAmountForDisplay('1.2.3')).toBe('1.2.3');
    });
  });

  describe('payBalanceUsd', () => {
    it('returns the display-currency amount as a string', () => {
      expect(payBalanceUsd(15)).toBe('15');
    });

    it('returns 0 when the amount is missing', () => {
      expect(payBalanceUsd(undefined)).toBe('0');
    });

    it('returns 0 when the amount is not finite', () => {
      expect(payBalanceUsd(Number.NaN)).toBe('0');
    });
  });

  function buildTransactionMetaMock(
    overrides: Partial<TransactionMeta> = {},
  ): TransactionMeta {
    return {
      chainId: CHAIN_ID_MOCK,
      id: 'tx-1',
      networkClientId: 'mainnet',
      status: TransactionStatus.unapproved,
      time: 0,
      txParams: { from: '0x1234' },
      ...overrides,
    };
  }

  describe('hasNonZeroRequiredAsset', () => {
    it('returns false when transactionMeta is undefined', () => {
      expect(hasNonZeroRequiredAsset(undefined)).toBe(false);
    });

    it('returns true when requiredAssets has a positive amount', () => {
      expect(
        hasNonZeroRequiredAsset(
          buildTransactionMetaMock({
            requiredAssets: [
              { address: TO_MOCK, amount: '0x1', standard: 'erc20' },
            ],
          }),
        ),
      ).toBe(true);
    });

    it('returns false when requiredAssets has only zero amounts', () => {
      expect(
        hasNonZeroRequiredAsset(
          buildTransactionMetaMock({
            requiredAssets: [
              { address: TO_MOCK, amount: '0x0', standard: 'erc20' },
            ],
          }),
        ),
      ).toBe(false);
    });

    it('detects non-zero ERC-20 transfer calldata', () => {
      expect(
        hasNonZeroRequiredAsset(
          buildTransactionMetaMock({
            txParams: {
              data: TOKEN_TRANSFER_DATA_MOCK.replace(';', ''),
              from: '0x1234',
              to: TO_MOCK,
            },
          }),
        ),
      ).toBe(true);
    });

    it('detects non-zero native txParams.value', () => {
      expect(
        hasNonZeroRequiredAsset(
          buildTransactionMetaMock({
            txParams: { from: '0x1234', value: '0xde0b6b3a7640000' },
          }),
        ),
      ).toBe(true);
    });
  });

  describe('hasUnpricedRequiredAsset', () => {
    function buildRequiredTokenMock(
      overrides: Partial<TransactionPayRequiredToken> = {},
    ): TransactionPayRequiredToken {
      return {
        address: TO_MOCK,
        allowUnderMinimum: false,
        amountFiat: '0',
        amountHuman: '0',
        amountRaw: '0',
        amountUsd: '0',
        balanceFiat: '0',
        balanceHuman: '0',
        balanceRaw: '0',
        balanceUsd: '0',
        chainId: CHAIN_ID_MOCK,
        decimals: 6,
        skipIfBalance: false,
        symbol: 'USDC',
        ...overrides,
      };
    }

    it('returns false when transactionMeta is undefined', () => {
      expect(
        hasUnpricedRequiredAsset({
          requiredTokens: [],
          transactionMeta: undefined,
        }),
      ).toBe(false);
    });

    it('returns true when a non-zero requiredAsset has no priced requiredToken entry', () => {
      expect(
        hasUnpricedRequiredAsset({
          requiredTokens: [],
          transactionMeta: buildTransactionMetaMock({
            requiredAssets: [
              {
                address: TO_MOCK,
                amount: '0x989680',
                standard: 'erc20',
              },
            ],
          }),
        }),
      ).toBe(true);
    });

    it('returns false when requiredAsset matches a priced requiredToken', () => {
      expect(
        hasUnpricedRequiredAsset({
          requiredTokens: [
            buildRequiredTokenMock({
              address: TO_MOCK.toUpperCase() as Hex,
              amountUsd: '10',
            }),
          ],
          transactionMeta: buildTransactionMetaMock({
            requiredAssets: [
              {
                address: TO_MOCK,
                amount: '0x989680',
                standard: 'erc20',
              },
            ],
          }),
        }),
      ).toBe(false);
    });

    it('returns true when ERC-20 transfer calldata has no priced requiredToken', () => {
      const txMeta = buildTransactionMetaMock({
        txParams: {
          data: TOKEN_TRANSFER_DATA_MOCK.replace(';', ''),
          from: '0x1234',
          to: TO_MOCK,
        },
      });

      expect(
        hasUnpricedRequiredAsset({
          requiredTokens: [],
          transactionMeta: txMeta,
        }),
      ).toBe(true);
    });

    it('returns false when ERC-20 transfer calldata matches a priced requiredToken', () => {
      const txMeta = buildTransactionMetaMock({
        txParams: {
          data: TOKEN_TRANSFER_DATA_MOCK.replace(';', ''),
          from: '0x1234',
          to: TO_MOCK,
        },
      });

      expect(
        hasUnpricedRequiredAsset({
          requiredTokens: [buildRequiredTokenMock({ amountUsd: '1' })],
          transactionMeta: txMeta,
        }),
      ).toBe(false);
    });

    it('returns true for native value transfer when nativeUsdRate and requiredTokens are missing', () => {
      const txMeta = buildTransactionMetaMock({
        txParams: { from: '0x1234', value: '0x1' },
      });

      expect(
        hasUnpricedRequiredAsset({
          nativeUsdRate: undefined,
          requiredTokens: [],
          transactionMeta: txMeta,
        }),
      ).toBe(true);
    });

    it('returns false for native value transfer when nativeUsdRate is positive', () => {
      const txMeta = buildTransactionMetaMock({
        txParams: { from: '0x1234', value: '0x1' },
      });

      expect(
        hasUnpricedRequiredAsset({
          nativeUsdRate: 2000,
          requiredTokens: [],
          transactionMeta: txMeta,
        }),
      ).toBe(false);
    });
  });

  describe('getNetworkFeeUsdBN', () => {
    function buildTotalsMock(
      overrides: {
        sourceNetworkUsd?: string;
        targetNetworkUsd?: string;
      } = {},
    ): TransactionPayTotals {
      return {
        estimatedDuration: 30,
        fees: {
          metaMask: { fiat: '0', usd: '0' },
          provider: { fiat: '0', usd: '0' },
          sourceNetwork: {
            estimate: {
              fiat: '0',
              human: '0',
              raw: '0',
              usd: overrides.sourceNetworkUsd as string,
            },
            max: { fiat: '0', human: '0', raw: '0', usd: '0' },
          },
          targetNetwork: {
            fiat: '0',
            usd: overrides.targetNetworkUsd as string,
          },
        },
        sourceAmount: { fiat: '0', human: '0', raw: '0', usd: '0' },
        targetAmount: { fiat: '0', usd: '0' },
        total: { fiat: '0', usd: '0' },
      };
    }

    it('sums source and target network fees in USD', () => {
      const result = getNetworkFeeUsdBN(
        buildTotalsMock({
          sourceNetworkUsd: '0.20',
          targetNetworkUsd: '0.03',
        }),
      );

      expect(result?.toNumber()).toBeCloseTo(0.23);
    });

    it('returns undefined when totals are missing', () => {
      expect(getNetworkFeeUsdBN(undefined)).toBeUndefined();
    });

    it('returns undefined when sourceNetwork fee is missing', () => {
      expect(
        getNetworkFeeUsdBN(buildTotalsMock({ targetNetworkUsd: '0' })),
      ).toBeUndefined();
    });

    it('returns undefined when targetNetwork fee is missing', () => {
      expect(
        getNetworkFeeUsdBN(buildTotalsMock({ sourceNetworkUsd: '0' })),
      ).toBeUndefined();
    });
  });

  describe('isNetworkFeeUnavailable', () => {
    function setupUnavailable(
      overrides: Partial<Parameters<typeof isNetworkFeeUnavailable>[0]> = {},
    ): boolean {
      const totals: TransactionPayTotals = {
        estimatedDuration: 30,
        fees: {
          metaMask: { fiat: '0', usd: '0' },
          provider: { fiat: '0', usd: '0' },
          sourceNetwork: {
            estimate: { fiat: '0', human: '0', raw: '0', usd: '0' },
            max: { fiat: '0', human: '0', raw: '0', usd: '0' },
          },
          targetNetwork: { fiat: '0', usd: '0' },
        },
        sourceAmount: { fiat: '0', human: '0', raw: '0', usd: '0' },
        targetAmount: { fiat: '0', usd: '0' },
        total: { fiat: '0', usd: '0' },
      };

      return isNetworkFeeUnavailable({
        hasQuotes: false,
        hasSourceAmounts: false,
        isFiatPayment: false,
        paidByMetaMask: false,
        totals,
        transactionMeta: buildTransactionMetaMock(),
        ...overrides,
      });
    }

    it('returns true on a direct route when network fee is zero', () => {
      expect(setupUnavailable()).toBe(true);
    });

    it('returns true when totals are undefined', () => {
      expect(setupUnavailable({ totals: undefined })).toBe(true);
    });

    it('returns false on a direct route when network fee is positive', () => {
      const result = setupUnavailable({
        totals: {
          estimatedDuration: 30,
          fees: {
            metaMask: { fiat: '0', usd: '0' },
            provider: { fiat: '0', usd: '0' },
            sourceNetwork: {
              estimate: { fiat: '0', human: '0', raw: '0', usd: '0.20' },
              max: { fiat: '0', human: '0', raw: '0', usd: '0' },
            },
            targetNetwork: { fiat: '0', usd: '0' },
          },
          sourceAmount: { fiat: '0', human: '0', raw: '0', usd: '0' },
          targetAmount: { fiat: '0', usd: '0' },
          total: { fiat: '0', usd: '0' },
        },
      });

      expect(result).toBe(false);
    });

    it.each([
      { label: 'quoted', overrides: { hasQuotes: true } },
      { label: 'fiat', overrides: { isFiatPayment: true } },
      { label: 'paidByMetaMask', overrides: { paidByMetaMask: true } },
    ])('returns false for $label flows', ({ overrides }) => {
      expect(setupUnavailable(overrides)).toBe(false);
    });

    it('returns false when gas is sponsored without source amounts', () => {
      const result = setupUnavailable({
        transactionMeta: buildTransactionMetaMock({
          isGasFeeSponsored: true,
        }),
      });

      expect(result).toBe(false);
    });

    it('returns true when gas is sponsored with source amounts and fee is zero on a direct route', () => {
      const result = setupUnavailable({
        hasSourceAmounts: true,
        transactionMeta: buildTransactionMetaMock({
          isGasFeeSponsored: true,
        }),
      });

      expect(result).toBe(true);
    });
  });
});
