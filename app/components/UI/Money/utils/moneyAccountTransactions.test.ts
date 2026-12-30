import { ethers } from 'ethers';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import {
  MUSD_TOKEN_ADDRESS_BY_CHAIN,
  MUSD_TOKEN_ASSET_ID_BY_CHAIN,
} from '../../Earn/constants/musd';
import {
  applySlippage,
  getSharesForWithdrawal,
  buildMoneyAccountDepositBatch,
  buildMoneyAccountMultiVaultWithdrawBatch,
  buildMoneyAccountWithdrawBatch,
  updateMoneyAccountDepositTokenAmount,
  updateMoneyAccountWithdrawTokenAmount,
  getMoneyAccountDepositTransactionsData,
  getMoneyAccountWithdrawTransactionsData,
  getMoneyAccountDepositAssetId,
  syncMoneyAccountWithdrawTransfer,
} from './moneyAccountTransactions';
import ReduxService from '../../../../core/redux/ReduxService';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  selectAccountOverrideAddressByTransactionId,
  selectTransactionPaymentTokenByTransactionId,
} from '../../../../selectors/transactionPayController';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { updateAtomicBatchData } from '../../../../util/transaction-controller';
import {
  type MoneyAccountVaultConfig,
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';

jest.mock('../../Earn/constants/musd', () => ({
  MUSD_TOKEN_ADDRESS_BY_CHAIN: {} as Record<string, Hex>,
  MUSD_DECIMALS: 6,
  MUSD_TOKEN_ASSET_ID_BY_CHAIN: {
    // Monad (0x8f) mUSD CAIP-19 asset id.
    '0x8f': 'eip155:143/erc20:0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
    // Mainnet (0x1) mUSD CAIP-19 asset id.
    '0x1': 'eip155:1/erc20:0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
  } as Record<string, string>,
}));

jest.mock('../../../../core/AppConstants', () => ({
  __esModule: true,
  default: {
    ZERO_ADDRESS: '0x0000000000000000000000000000000000000000',
  },
}));

jest.mock('../../../../core/redux/ReduxService', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn() } },
}));

jest.mock('../../../../selectors/featureFlagController/moneyAccount', () => ({
  selectMoneyAccountVaultConfig: jest.fn(),
  selectMoneyAccountPremiumVaultConfig: jest.fn(),
}));

jest.mock('../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
  selectMoneyAccounts: jest.fn(),
}));

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    ...jest.requireActual(
      '../../../../selectors/multichainAccounts/accountTreeController',
    ),
    selectSelectedAccountGroupEvmInternalAccount: jest.fn(),
  }),
);

jest.mock('../../../../selectors/transactionPayController', () => ({
  selectAccountOverrideAddressByTransactionId: jest.fn(),
  selectTransactionPaymentTokenByTransactionId: jest.fn(),
}));

jest.mock('../../../../util/transaction-controller', () => ({
  updateAtomicBatchData: jest.fn(),
}));

jest.mock('../../../../util/notifications/methods/common', () => ({
  getProviderByChainId: jest.fn(),
}));
jest.mock('../../../../util/notifications/methods/common');
jest.mock('../../../../core/redux');
jest.mock('../../../../selectors/featureFlagController/moneyAccount');

const mockPreviewDeposit = jest.fn();
const mockGetRate = jest.fn();
const mockBalanceOf = jest.fn();

jest.mock('ethers', () => {
  const actualEthers = jest.requireActual('ethers');
  return {
    ...actualEthers,
    ethers: {
      ...actualEthers.ethers,
      Contract: jest.fn().mockImplementation((address, abi) => {
        const abiStr = JSON.stringify(abi);
        if (abiStr.includes('previewDeposit')) {
          return { previewDeposit: mockPreviewDeposit };
        }
        if (abiStr.includes('getRate')) {
          return {
            getRate: (overrides?: unknown) => mockGetRate(address, overrides),
          };
        }
        if (abiStr.includes('balanceOf')) {
          return {
            balanceOf: (account: string, overrides?: unknown) =>
              mockBalanceOf(address, account, overrides),
          };
        }
        return {};
      }),
      utils: actualEthers.ethers.utils,
    },
  };
});

const mockGetProviderByChainId = jest.mocked(getProviderByChainId);
const mockSelectMoneyAccountVaultConfig = jest.mocked(
  selectMoneyAccountVaultConfig,
);

const MOCK_CHAIN_ID = '0x8f' as Hex;
const MOCK_MUSD_ADDRESS = '0xaca92e438df0b2401ff60da7e4337b687a2435da' as Hex;
const MOCK_BORING_VAULT = '0xB5F07d769dD60fE54c97dd53101181073DDf21b2' as Hex;
const MOCK_TELLER = '0x86821F179eaD9F0b3C79b2f8deF0227eEBFDc9f9' as Hex;
const MOCK_ACCOUNTANT = '0x800ebc3B74F67EaC27C9CCE4E4FF28b17CdCA173' as Hex;
const MOCK_LENS = '0x846a7832022350434B5cC006d07cc9c782469660' as Hex;
const MOCK_OTHER_TOKEN_ADDRESS =
  '0x4444444444444444444444444444444444444444' as Hex;
const MOCK_PROVIDER = {} as ethers.providers.Provider;

const MOCK_VAULT_CONFIG: MoneyAccountVaultConfig = {
  chainId: MOCK_CHAIN_ID,
  boringVault: MOCK_BORING_VAULT,
  tellerAddress: MOCK_TELLER,
  accountantAddress: MOCK_ACCOUNTANT,
  lensAddress: MOCK_LENS,
};

const MOCK_DEPOSIT_ADDRESS =
  '0x5555555555555555555555555555555555555555' as Hex;

/** Saves one bank account that MoonPay pays out to. */
const givenSavedBankAccount = () =>
  (jest.mocked(ReduxService).store.getState as jest.Mock).mockReturnValue({
    engine: {
      backgroundState: {
        RampsController: {
          withdrawalAutoramps: [
            { status: 'Approved', depositAddress: MOCK_DEPOSIT_ADDRESS },
          ],
        },
      },
    },
  });

const encodeTransfer = (to: Hex, amount: bigint) =>
  new ethers.utils.Interface([
    'function transfer(address to, uint256 amount)',
  ]).encodeFunctionData('transfer', [to, amount.toString()]);

describe('moneyAccountTransactions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (MUSD_TOKEN_ADDRESS_BY_CHAIN as Record<string, Hex>)[MOCK_CHAIN_ID] =
      MOCK_MUSD_ADDRESS;
  });

  describe('applySlippage', () => {
    it('applies 0.2% slippage to a round value', () => {
      const result = applySlippage(BigInt(1000));
      expect(result).toBe(BigInt(998));
    });

    it('applies 0.2% slippage with integer truncation', () => {
      const result = applySlippage(BigInt(1));
      expect(result).toBe(BigInt(0));
    });

    it('applies 0.2% slippage to a large value', () => {
      const amount = BigInt('1000000000000000000');
      const expected = (amount * BigInt(998)) / BigInt(1000);
      expect(applySlippage(amount)).toBe(expected);
    });

    it('returns 0 for 0 input', () => {
      expect(applySlippage(BigInt(0))).toBe(BigInt(0));
    });
  });

  describe('getSharesForWithdrawal', () => {
    const SHARE_SCALAR = BigInt(1_000_000);

    it('converts amount to shares at 1:1 rate (exact division)', () => {
      const amount = BigInt(1_000_000);
      const rate = BigInt(1_000_000);
      // 1_000_000 * 1_000_000 / 1_000_000 = exact, ceiling = floor
      expect(getSharesForWithdrawal(amount, rate)).toBe(BigInt(1_000_000));
    });

    it('scales down when rate is higher than 1:1 (exact division)', () => {
      const amount = BigInt(1_000_000);
      const rate = BigInt(2_000_000);
      // 1_000_000 * 1_000_000 / 2_000_000 = exact 500_000
      expect(getSharesForWithdrawal(amount, rate)).toBe(BigInt(500_000));
    });

    it('scales up when rate is lower than 1:1 (exact division)', () => {
      const amount = BigInt(2_000_000);
      const rate = BigInt(1_000_000);
      expect(getSharesForWithdrawal(amount, rate)).toBe(BigInt(2_000_000));
    });

    it('uses ceiling division — rounds up when remainder exists', () => {
      // 1_000_000 * 1_000_000 = 1_000_000_000_000
      // floor(1_000_000_000_000 / 3_000_000) = 333_333
      // ceil should be 333_334
      const amount = BigInt(1_000_000);
      const rate = BigInt(3_000_000);
      const floorResult = (amount * SHARE_SCALAR) / rate;
      expect(floorResult).toBe(BigInt(333_333));
      expect(getSharesForWithdrawal(amount, rate)).toBe(BigInt(333_334));
    });

    it('reproduces the exact reported scenario — $1.96 at rate ~1,000,094', () => {
      // This was the failing case: floor division gave 1,959,815 shares,
      // contract mulDivDown produced 1,959,999 assetsOut < 1,960,000 minimumAssets
      const amount = BigInt(1_960_000); // $1.96 in 6 decimals
      const rate = BigInt(1_000_094);

      const floorShares = (amount * SHARE_SCALAR) / rate;
      expect(floorShares).toBe(BigInt(1_959_815)); // old buggy value

      const ceilShares = getSharesForWithdrawal(amount, rate);
      expect(ceilShares).toBe(BigInt(1_959_816)); // fixed: one more share

      // Verify: contract mulDivDown(ceilShares * rate / SCALAR) >= amount
      const assetsOut = (ceilShares * rate) / SHARE_SCALAR;
      expect(assetsOut).toBeGreaterThanOrEqual(amount);
    });

    it('reproduces the reported $1.00 scenario — was passing by luck', () => {
      const amount = BigInt(1_000_000);
      const rate = BigInt(1_000_094);

      const floorShares = (amount * SHARE_SCALAR) / rate;
      const ceilShares = getSharesForWithdrawal(amount, rate);

      // With ceiling, we get at least as many shares as floor
      expect(ceilShares).toBeGreaterThanOrEqual(floorShares);

      // Contract-side check still passes
      const assetsOut = (ceilShares * rate) / SHARE_SCALAR;
      expect(assetsOut).toBeGreaterThanOrEqual(amount);
    });

    it('handles large amounts with ceiling division', () => {
      const amount = BigInt('1000000000000'); // $1M in 6 decimals
      const rate = BigInt('1500000');
      const result = getSharesForWithdrawal(amount, rate);
      const floorResult = (amount * SHARE_SCALAR) / rate;
      // Ceiling >= floor always
      expect(result).toBeGreaterThanOrEqual(floorResult);
      // And at most 1 more than floor
      expect(result - floorResult).toBeLessThanOrEqual(1n);
    });

    it('ceiling division equals floor when division is exact', () => {
      // 2_000_000 * 1_000_000 / 500_000 = 4_000_000_000 (exact)
      const amount = BigInt(2_000_000);
      const rate = BigInt(500_000);
      const floorResult = (amount * SHARE_SCALAR) / rate;
      expect(getSharesForWithdrawal(amount, rate)).toBe(floorResult);
    });

    it('returns 0 for zero amount', () => {
      expect(getSharesForWithdrawal(0n, BigInt(1_000_000))).toBe(0n);
    });

    it('guarantees assetsOut >= amount for many rate values', () => {
      // Fuzz-like: sweep a range of rates near 1:1
      const amount = BigInt(1_960_000);
      for (let r = 999_900; r <= 1_000_200; r++) {
        const rate = BigInt(r);
        const shares = getSharesForWithdrawal(amount, rate);
        // Simulate contract mulDivDown
        const assetsOut = (shares * rate) / SHARE_SCALAR;
        expect(assetsOut).toBeGreaterThanOrEqual(amount);
      }
    });
  });

  describe('getMoneyAccountDepositAssetId', () => {
    it('returns the mapped asset id for a known chain', () => {
      expect(getMoneyAccountDepositAssetId('0x8f' as Hex)).toBe(
        MUSD_TOKEN_ASSET_ID_BY_CHAIN['0x8f'],
      );
      expect(getMoneyAccountDepositAssetId('0x1' as Hex)).toBe(
        MUSD_TOKEN_ASSET_ID_BY_CHAIN['0x1'],
      );
    });

    it('falls back to the Monad asset id for an unknown chain', () => {
      expect(getMoneyAccountDepositAssetId('0xdead' as Hex)).toBe(
        MUSD_TOKEN_ASSET_ID_BY_CHAIN['0x8f'],
      );
    });

    it('falls back to the Monad asset id when chainId is undefined', () => {
      expect(getMoneyAccountDepositAssetId(undefined)).toBe(
        MUSD_TOKEN_ASSET_ID_BY_CHAIN['0x8f'],
      );
    });
  });

  describe('buildMoneyAccountDepositBatch', () => {
    it('returns approve and deposit transactions with correct types', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountDepositBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
      });

      expect(result.approveTx.type).toBe(TransactionType.tokenMethodApprove);
      expect(result.approveTx.params.value).toBe('0x0');

      expect(result.depositTx.type).toBe(TransactionType.moneyAccountDeposit);
      expect(result.depositTx.params.to).toBe(MOCK_TELLER);
      expect(result.depositTx.params.value).toBe('0x0');
    });

    it('encodes approve data targeting the boring vault', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountDepositBatch({
        amount: BigInt(500_000),
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
      });

      expect(result.approveTx.params.data).toBeDefined();
      expect(typeof result.approveTx.params.data).toBe('string');
      expect(result.approveTx.params.data?.startsWith('0x')).toBe(true);
    });

    it('encodes a premium self-deposit with the compliance signature and vault allowance', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));
      const authorization = {
        recipient: MOCK_OTHER_TOKEN_ADDRESS,
        deadline: 1800000000,
        signature: '0x1234' as const,
      };

      const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
        amount: 500_000n,
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
        premiumAuthorization: authorization,
      });

      expect(depositTx.params.to).toBe(MOCK_TELLER);
      expect(depositTx.params.data?.slice(0, 10)).toBe('0x7bad3765');
      const coder = ethers.utils.defaultAbiCoder;
      const [deposit, recipient, referralAddress, compliance] = coder.decode(
        [
          'tuple(address,uint256,uint256)',
          'address',
          'address',
          'tuple(uint256,bytes)',
        ],
        `0x${depositTx.params.data?.slice(10)}`,
      );
      expect(deposit[0].toLowerCase()).toBe(MOCK_MUSD_ADDRESS.toLowerCase());
      expect(deposit[1].toString()).toBe('500000');
      expect(deposit[2].toString()).toBe('998000');
      expect(recipient.toLowerCase()).toBe(
        authorization.recipient.toLowerCase(),
      );
      expect(referralAddress).toBe(ethers.constants.AddressZero);
      expect(compliance[0].toNumber()).toBe(authorization.deadline);
      expect(compliance[1]).toBe(authorization.signature);
      const [spender, allowance] = coder.decode(
        ['address', 'uint256'],
        `0x${approveTx.params.data?.slice(10)}`,
      );
      expect(spender.toLowerCase()).toBe(MOCK_BORING_VAULT.toLowerCase());
      expect(allowance.toString()).toBe('500000');
    });

    it('calls previewDeposit with correct arguments', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('500000'));

      await buildMoneyAccountDepositBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
      });

      expect(mockPreviewDeposit).toHaveBeenCalledWith(
        expect.any(String),
        '1000000',
        MOCK_BORING_VAULT,
        MOCK_ACCOUNTANT,
      );
    });

    it('returns undefined data fields when initialiseWithoutData is true', async () => {
      const result = await buildMoneyAccountDepositBatch({
        amount: BigInt(0),
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
        initialiseWithoutData: true,
      });

      expect(result.approveTx.params.data).toBeUndefined();
      expect(result.depositTx.params.data).toBeUndefined();
      expect(result.approveTx.type).toBe(TransactionType.tokenMethodApprove);
      expect(result.depositTx.type).toBe(TransactionType.moneyAccountDeposit);
      expect(result.approveTx.params.to).toBe(MOCK_MUSD_ADDRESS);
      expect(result.depositTx.params.to).toBe(MOCK_TELLER);
    });

    it('skips calldata encoding but still resolves minimumMint for non-zero amounts when initialiseWithoutData is true', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountDepositBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
        initialiseWithoutData: true,
      });

      expect(result.approveTx.params.data).toBeUndefined();
      expect(result.depositTx.params.data).toBeUndefined();
    });

    it('builds calldata normally when initialiseWithoutData is false', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountDepositBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        boringVault: MOCK_BORING_VAULT,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        lensAddress: MOCK_LENS,
        provider: MOCK_PROVIDER,
        initialiseWithoutData: false,
      });

      expect(result.approveTx.params.data).toBeDefined();
      expect(result.approveTx.params.data?.startsWith('0x')).toBe(true);
      expect(result.depositTx.params.data).toBeDefined();
      expect(result.depositTx.params.data?.startsWith('0x')).toBe(true);
    });
  });

  describe('updateMoneyAccountDepositTokenAmount', () => {
    const mockTransactionMeta = {
      id: 'tx-1',
      chainId: MOCK_VAULT_CONFIG.chainId as Hex,
    } as unknown as TransactionMeta;

    beforeEach(() => {
      // Default: vault config present, provider present
      mockGetProviderByChainId.mockReturnValue(MOCK_PROVIDER as never);
      mockSelectMoneyAccountVaultConfig.mockReturnValue(MOCK_VAULT_CONFIG);
      (
        jest.mocked(ReduxService) as unknown as {
          store: { getState: jest.Mock };
        }
      ).store = { getState: jest.fn().mockReturnValue({}) };
    });

    it('returns indexed approve and deposit calls for a valid amount', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await updateMoneyAccountDepositTokenAmount(
        mockTransactionMeta,
        '1.0',
      );

      expect(result).toHaveLength(2);
      expect(result[0].nestedTransactionIndex).toBe(0);
      expect(result[0].transactionData).toMatch(/^0x/);
      expect(result[1].nestedTransactionIndex).toBe(1);
      expect(result[1].transactionData).toMatch(/^0x/);
    });

    it('calls previewDeposit with the converted amount', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      await updateMoneyAccountDepositTokenAmount(mockTransactionMeta, '1.0');

      // 1.0 USDC with 6 decimals = 1_000_000
      expect(mockPreviewDeposit).toHaveBeenCalledWith(
        expect.any(String),
        '1000000',
        MOCK_VAULT_CONFIG.boringVault,
        MOCK_VAULT_CONFIG.accountantAddress,
      );
    });

    it('returns [] when vault config is missing', async () => {
      mockSelectMoneyAccountVaultConfig.mockReturnValue(undefined);

      const result = await updateMoneyAccountDepositTokenAmount(
        mockTransactionMeta,
        '1.0',
      );

      expect(result).toEqual([]);
      expect(mockGetProviderByChainId).not.toHaveBeenCalled();
      expect(mockPreviewDeposit).not.toHaveBeenCalled();
    });

    it('returns [] when provider is missing', async () => {
      mockGetProviderByChainId.mockReturnValue(undefined as never);

      const result = await updateMoneyAccountDepositTokenAmount(
        mockTransactionMeta,
        '1.0',
      );

      expect(result).toEqual([]);
      expect(mockPreviewDeposit).not.toHaveBeenCalled();
    });

    it('rejects when previewDeposit fails so the dispatcher can log the error', async () => {
      const rpcError = new Error('RPC connection refused');
      mockPreviewDeposit.mockRejectedValue(rpcError);

      await expect(
        updateMoneyAccountDepositTokenAmount(mockTransactionMeta, '1.0'),
      ).rejects.toThrow('RPC connection refused');
    });
  });

  describe('updateMoneyAccountWithdrawTokenAmount', () => {
    const mockGetState = jest.mocked(ReduxService).store.getState as jest.Mock;
    const mockSelectVaultConfig = jest.mocked(selectMoneyAccountVaultConfig);
    const mockSelectPrimaryMoneyAccount = jest.mocked(
      selectPrimaryMoneyAccount,
    );
    const mockSelectEvmAccount = jest.mocked(
      selectSelectedAccountGroupEvmInternalAccount,
    ) as jest.Mock;
    const mockGetProviderByChainId = jest.mocked(getProviderByChainId);
    const mockSelectPaymentToken = jest.mocked(
      selectTransactionPaymentTokenByTransactionId,
    );

    const MOCK_VAULT_CONFIG = {
      chainId: MOCK_CHAIN_ID,
      boringVault: MOCK_BORING_VAULT,
      tellerAddress: MOCK_TELLER,
      accountantAddress: MOCK_ACCOUNTANT,
      lensAddress: MOCK_LENS,
    };
    const MOCK_MONEY_ACCOUNT_ADDRESS =
      '0x2222222222222222222222222222222222222222' as Hex;
    const MOCK_RECIPIENT = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex;

    const MOCK_TX_META = {
      id: 'tx-1',
      chainId: MOCK_CHAIN_ID,
      txParams: { from: MOCK_MONEY_ACCOUNT_ADDRESS },
    } as unknown as TransactionMeta;

    beforeEach(() => {
      mockGetState.mockReturnValue({});
      mockSelectVaultConfig.mockReturnValue(MOCK_VAULT_CONFIG);
      mockSelectPrimaryMoneyAccount.mockReturnValue({
        address: MOCK_MONEY_ACCOUNT_ADDRESS,
      } as ReturnType<typeof selectPrimaryMoneyAccount>);
      mockSelectEvmAccount.mockReturnValue({ address: MOCK_RECIPIENT });
      mockSelectPaymentToken.mockReturnValue(undefined);
      mockGetProviderByChainId.mockReturnValue(
        MOCK_PROVIDER as ReturnType<typeof getProviderByChainId>,
      );
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));
      mockBalanceOf.mockResolvedValue(ethers.BigNumber.from('1000000000'));
      jest
        .mocked(selectMoneyAccountPremiumVaultConfig)
        .mockReturnValue(undefined);
    });

    it('returns two UpdateTransactionPayAmountCall entries with nestedTransactionIndex 0 and 1', async () => {
      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result).toHaveLength(2);
      expect(result[0].nestedTransactionIndex).toBe(0);
      expect(result[1].nestedTransactionIndex).toBe(1);
      expect(result.map((call) => call.type)).toEqual([
        TransactionType.moneyAccountWithdraw,
        TransactionType.tokenMethodTransfer,
      ]);
    });

    it('returns calldata hex strings for both nested transactions', async () => {
      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result[0].transactionData).toBeDefined();
      expect(result[0].transactionData.startsWith('0x')).toBe(true);

      expect(result[1].transactionData).toBeDefined();
      expect(result[1].transactionData.startsWith('0x')).toBe(true);
    });

    it('returns empty array when vaultConfig is missing', async () => {
      mockSelectVaultConfig.mockReturnValue(undefined);

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result).toEqual([]);
    });

    it('returns empty array when primaryMoneyAccount is missing', async () => {
      mockSelectPrimaryMoneyAccount.mockReturnValue(undefined);

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result).toEqual([]);
    });

    it('returns empty array when the selected account group has no EVM account', async () => {
      mockSelectEvmAccount.mockReturnValue(null);

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result).toEqual([]);
    });

    it('returns empty array when provider is not available for the chain', async () => {
      mockGetProviderByChainId.mockReturnValue(
        undefined as unknown as ReturnType<typeof getProviderByChainId>,
      );

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result).toEqual([]);
    });

    it('uses recipientOverride as recipient when provided', async () => {
      const overrideAddress =
        '0x1111111111111111111111111111111111111111' as Hex;

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
        overrideAddress,
      );

      expect(result).toHaveLength(2);
      const encodedOverride = overrideAddress
        .toLowerCase()
        .replace('0x', '')
        .padStart(64, '0');
      expect(result[1].transactionData.toLowerCase()).toContain(
        encodedOverride,
      );
    });

    it("falls back to the selected account group's EVM account when recipientOverride is undefined", async () => {
      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result).toHaveLength(2);
      const encodedRecipient = MOCK_RECIPIENT.toLowerCase()
        .replace('0x', '')
        .padStart(64, '0');
      expect(result[1].transactionData.toLowerCase()).toContain(
        encodedRecipient,
      );
    });

    it.each([
      ['another token', MOCK_OTHER_TOKEN_ADDRESS, MOCK_CHAIN_ID],
      ['mUSD on another chain', MOCK_MUSD_ADDRESS, '0x1'],
    ])(
      'transfers the mUSD to the money account when receiving %s',
      async (_, address, chainId) => {
        mockSelectPaymentToken.mockReturnValue({
          assetId: `eip155:${parseInt(chainId, 16)}/erc20:${address}`,
        } as ReturnType<typeof selectTransactionPaymentTokenByTransactionId>);

        const result = await updateMoneyAccountWithdrawTokenAmount(
          MOCK_TX_META,
          '1',
        );

        expect(result[1].transactionData).toBe(
          encodeTransfer(MOCK_MONEY_ACCOUNT_ADDRESS, 1000000n),
        );
      },
    );

    it('transfers the mUSD to the recipient when receiving mUSD on the same chain', async () => {
      mockSelectPaymentToken.mockReturnValue({
        assetId: `eip155:${parseInt(MOCK_CHAIN_ID, 16)}/erc20:${MOCK_MUSD_ADDRESS}`,
      } as ReturnType<typeof selectTransactionPaymentTokenByTransactionId>);

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result[1].transactionData).toBe(
        encodeTransfer(MOCK_RECIPIENT, 1000000n),
      );
    });

    it.each([
      ['nothing else is picked', undefined, undefined],
      ['another account is picked', MOCK_RECIPIENT, undefined],
      ['another receive token is picked', undefined, MOCK_OTHER_TOKEN_ADDRESS],
    ])(
      'keeps paying the bank deposit address at a new amount when %s',
      async (_, accountOverride, receiveToken) => {
        givenSavedBankAccount();
        mockSelectPaymentToken.mockReturnValue(
          receiveToken &&
            ({
              assetId: `eip155:${parseInt(MOCK_CHAIN_ID, 16)}/erc20:${receiveToken}`,
            } as ReturnType<
              typeof selectTransactionPaymentTokenByTransactionId
            >),
        );

        const result = await updateMoneyAccountWithdrawTokenAmount(
          {
            ...MOCK_TX_META,
            nestedTransactions: [
              { type: TransactionType.moneyAccountWithdraw, data: '0x' },
              {
                type: TransactionType.tokenMethodTransfer,
                data: encodeTransfer(MOCK_DEPOSIT_ADDRESS, 1000000n) as Hex,
              },
            ],
          },
          '2',
          accountOverride,
        );

        expect(result[1].transactionData).toBe(
          encodeTransfer(MOCK_DEPOSIT_ADDRESS, 2000000n),
        );
      },
    );

    it('uses the receive token selected while the rate loads', async () => {
      mockGetRate.mockImplementation(async () => {
        mockSelectPaymentToken.mockReturnValue({
          assetId: `eip155:${parseInt(MOCK_CHAIN_ID, 16)}/erc20:${MOCK_OTHER_TOKEN_ADDRESS}`,
        } as ReturnType<typeof selectTransactionPaymentTokenByTransactionId>);
        return ethers.BigNumber.from('1000000');
      });

      const result = await updateMoneyAccountWithdrawTokenAmount(
        MOCK_TX_META,
        '1',
      );

      expect(result[1].transactionData).toBe(
        encodeTransfer(MOCK_MONEY_ACCOUNT_ADDRESS, 1000000n),
      );
    });
  });

  describe('syncMoneyAccountWithdrawTransfer', () => {
    const mockSelectAccountOverride = jest.mocked(
      selectAccountOverrideAddressByTransactionId,
    );
    const mockUpdateAtomicBatchData = jest.mocked(updateAtomicBatchData);

    const MONEY_ACCOUNT = '0x2222222222222222222222222222222222222222' as Hex;
    const RECIPIENT = '0x3333333333333333333333333333333333333333' as Hex;
    const OTHER_TOKEN = {
      address: MOCK_OTHER_TOKEN_ADDRESS,
      chainId: MOCK_CHAIN_ID,
    };
    const MUSD_TOKEN = { address: MOCK_MUSD_ADDRESS, chainId: MOCK_CHAIN_ID };

    const buildWithdrawMeta = (transferTo: Hex, amount: bigint) =>
      ({
        id: 'tx-1',
        type: TransactionType.moneyAccountWithdraw,
        chainId: MOCK_CHAIN_ID,
        txParams: { from: MONEY_ACCOUNT },
        nestedTransactions: [
          { to: MOCK_TELLER, data: '0x' },
          { to: MOCK_MUSD_ADDRESS, data: encodeTransfer(transferTo, amount) },
        ],
      }) as unknown as TransactionMeta;

    beforeEach(() => {
      mockSelectAccountOverride.mockReturnValue(RECIPIENT);
      mockUpdateAtomicBatchData.mockResolvedValue('0x');
    });

    it.each([
      ['a quoted token', OTHER_TOKEN, RECIPIENT, MONEY_ACCOUNT],
      ['same-chain mUSD', MUSD_TOKEN, MONEY_ACCOUNT, RECIPIENT],
    ])(
      'moves the transfer when the receive token changes to %s',
      (_, token, currentTarget, expectedTarget) => {
        syncMoneyAccountWithdrawTransfer(
          buildWithdrawMeta(currentTarget, 5n),
          token,
        );

        expect(mockUpdateAtomicBatchData).toHaveBeenCalledWith({
          transactionId: 'tx-1',
          transactionIndex: 1,
          transactionData: encodeTransfer(expectedTarget, 5n),
        });
      },
    );

    it('leaves the zero-amount placeholder alone', () => {
      syncMoneyAccountWithdrawTransfer(
        buildWithdrawMeta(RECIPIENT, 0n),
        OTHER_TOKEN,
      );

      expect(mockUpdateAtomicBatchData).not.toHaveBeenCalled();
    });

    it('never moves a transfer to a bank deposit address', () => {
      givenSavedBankAccount();

      syncMoneyAccountWithdrawTransfer(
        {
          ...buildWithdrawMeta(MOCK_DEPOSIT_ADDRESS, 5n),
          type: TransactionType.batch,
          nestedTransactions: [
            { type: TransactionType.moneyAccountWithdraw, data: '0x' },
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransfer(MOCK_DEPOSIT_ADDRESS, 5n) as Hex,
            },
          ],
        },
        OTHER_TOKEN,
      );

      expect(mockUpdateAtomicBatchData).not.toHaveBeenCalled();
    });

    it('ignores other transaction types', () => {
      syncMoneyAccountWithdrawTransfer(
        {
          ...buildWithdrawMeta(RECIPIENT, 5n),
          type: TransactionType.moneyAccountDeposit,
        },
        OTHER_TOKEN,
      );

      expect(mockUpdateAtomicBatchData).not.toHaveBeenCalled();
    });
  });

  describe('buildMoneyAccountWithdrawBatch', () => {
    const MOCK_MONEY_ACCOUNT_ADDRESS =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as Hex;
    const MOCK_RECIPIENT_ADDRESS =
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex;

    it('returns withdrawTx and transferTx with correct transaction types', async () => {
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      expect(result.withdrawTx.type).toBe(TransactionType.moneyAccountWithdraw);
      expect(result.withdrawTx.params.to).toBe(MOCK_TELLER);
      expect(result.withdrawTx.params.value).toBe('0x0');

      expect(result.transferTx.type).toBe(TransactionType.tokenMethodTransfer);
      expect(result.transferTx.params.value).toBe('0x0');
    });

    it('transferTx targets the USDC contract address', async () => {
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      // transferTx.to is the ERC-20 token contract (USDC), not the recipient
      expect(result.transferTx.params.to).not.toBe(MOCK_RECIPIENT_ADDRESS);
      expect(result.transferTx.params.to.startsWith('0x')).toBe(true);
    });

    it('encodes both withdraw and transfer data as hex strings', async () => {
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      expect(result.withdrawTx.params.data).toBeDefined();
      expect(result.withdrawTx.params.data?.startsWith('0x')).toBe(true);

      expect(result.transferTx.params.data).toBeDefined();
      expect(result.transferTx.params.data?.startsWith('0x')).toBe(true);
    });

    it('calls getRate on the accountant contract', async () => {
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('2000000'));

      await buildMoneyAccountWithdrawBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      expect(mockGetRate).toHaveBeenCalledTimes(1);
    });

    it('skips getRate when amount is 0 (placeholder batch)', async () => {
      const result = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(0),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      expect(mockGetRate).not.toHaveBeenCalled();
      expect(result.withdrawTx.params.data?.startsWith('0x')).toBe(true);
      expect(result.transferTx.params.data?.startsWith('0x')).toBe(true);
    });

    it('encodes the recipient address in the transfer calldata', async () => {
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(1_000_000),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      // The recipient address (lowercased, without 0x prefix) should appear in the calldata
      expect(result.transferTx.params.data?.toLowerCase()).toContain(
        MOCK_RECIPIENT_ADDRESS.toLowerCase().slice(2),
      );
    });

    it('encodes minimumAssets as amount - 1 for defense-in-depth', async () => {
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const amount = BigInt(1_960_000);
      const result = await buildMoneyAccountWithdrawBatch({
        amount,
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      // Decode withdraw calldata to verify minimumAssets = amount - 1
      const iface = new ethers.utils.Interface([
        'function withdraw(address withdrawAsset, uint256 shareAmount, uint256 minimumAssets, address to) returns (uint256 assetsOut)',
      ]);
      const withdrawData = result.withdrawTx.params.data;
      if (!withdrawData) throw new Error('Expected withdraw data');
      const decoded = iface.decodeFunctionData('withdraw', withdrawData);
      const encodedMinimumAssets = BigInt(decoded.minimumAssets.toString());
      expect(encodedMinimumAssets).toBe(amount - 1n);
    });

    it('encodes minimumAssets as 0 when amount is 0 (placeholder batch)', async () => {
      const result = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(0),
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      const iface = new ethers.utils.Interface([
        'function withdraw(address withdrawAsset, uint256 shareAmount, uint256 minimumAssets, address to) returns (uint256 assetsOut)',
      ]);
      const withdrawData = result.withdrawTx.params.data;
      if (!withdrawData) throw new Error('Expected withdraw data');
      const decoded = iface.decodeFunctionData('withdraw', withdrawData);
      expect(BigInt(decoded.minimumAssets.toString())).toBe(0n);
    });

    it('uses ceiling division for shareAmount in withdraw calldata', async () => {
      // Use a rate that produces a remainder to verify ceiling division
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000094'));

      const amount = BigInt(1_960_000);
      const result = await buildMoneyAccountWithdrawBatch({
        amount,
        chainId: MOCK_CHAIN_ID,
        tellerAddress: MOCK_TELLER,
        accountantAddress: MOCK_ACCOUNTANT,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT_ADDRESS,
        recipient: MOCK_RECIPIENT_ADDRESS,
        provider: MOCK_PROVIDER,
      });

      const iface = new ethers.utils.Interface([
        'function withdraw(address withdrawAsset, uint256 shareAmount, uint256 minimumAssets, address to) returns (uint256 assetsOut)',
      ]);
      const withdrawData = result.withdrawTx.params.data;
      if (!withdrawData) throw new Error('Expected withdraw data');
      const decoded = iface.decodeFunctionData('withdraw', withdrawData);
      const shareAmount = BigInt(decoded.shareAmount.toString());

      // With ceiling division: (1_960_000 * 1_000_000 + 1_000_094 - 1) / 1_000_094 = 1_959_816
      // Old floor division would give 1_959_815
      expect(shareAmount).toBe(BigInt(1_959_816));
    });
  });

  describe('getMoneyAccountDepositTransactionsData', () => {
    beforeEach(() => {
      mockGetProviderByChainId.mockReturnValue(MOCK_PROVIDER as never);
      mockSelectMoneyAccountVaultConfig.mockReturnValue(MOCK_VAULT_CONFIG);
      (
        jest.mocked(ReduxService) as unknown as {
          store: { getState: jest.Mock };
        }
      ).store = { getState: jest.fn().mockReturnValue({}) };
    });

    it('returns two transaction param objects for a valid amount', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await getMoneyAccountDepositTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
      );

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        to: expect.any(String),
        data: expect.stringMatching(/^0x/),
        value: '0x0',
      });
      expect(result[1]).toMatchObject({
        to: expect.any(String),
        data: expect.stringMatching(/^0x/),
        value: '0x0',
      });
    });

    it('returns [] when vault config is missing', async () => {
      mockSelectMoneyAccountVaultConfig.mockReturnValue(undefined);

      const result = await getMoneyAccountDepositTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
      );

      expect(result).toEqual([]);
      expect(mockPreviewDeposit).not.toHaveBeenCalled();
    });

    it('returns [] when provider is missing', async () => {
      mockGetProviderByChainId.mockReturnValue(undefined as never);

      const result = await getMoneyAccountDepositTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
      );

      expect(result).toEqual([]);
      expect(mockPreviewDeposit).not.toHaveBeenCalled();
    });

    it('calls previewDeposit with the converted token amount', async () => {
      mockPreviewDeposit.mockResolvedValue(ethers.BigNumber.from('1000000'));

      await getMoneyAccountDepositTransactionsData(MOCK_CHAIN_ID, '1.0');

      // 1.0 with 6 decimals = 1_000_000
      expect(mockPreviewDeposit).toHaveBeenCalledWith(
        expect.any(String),
        '1000000',
        MOCK_VAULT_CONFIG.boringVault,
        MOCK_VAULT_CONFIG.accountantAddress,
      );
    });

    it('propagates RPC errors', async () => {
      mockPreviewDeposit.mockRejectedValue(new Error('RPC timeout'));

      await expect(
        getMoneyAccountDepositTransactionsData(MOCK_CHAIN_ID, '1.0'),
      ).rejects.toThrow('RPC timeout');
    });
  });

  describe('getMoneyAccountWithdrawTransactionsData', () => {
    const mockGetState = jest.mocked(ReduxService).store.getState as jest.Mock;
    const mockSelectVaultConfig = jest.mocked(selectMoneyAccountVaultConfig);
    const mockSelectPrimaryMoneyAccount = jest.mocked(
      selectPrimaryMoneyAccount,
    );
    const mockGetProvider = jest.mocked(getProviderByChainId);
    const mockSelectEvmAccount = jest.mocked(
      selectSelectedAccountGroupEvmInternalAccount,
    ) as jest.Mock;

    const MOCK_MONEY_ACCOUNT_ADDRESS =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as Hex;
    const MOCK_RECIPIENT = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex;

    beforeEach(() => {
      mockGetState.mockReturnValue({});
      mockSelectVaultConfig.mockReturnValue(MOCK_VAULT_CONFIG);
      mockSelectPrimaryMoneyAccount.mockReturnValue({
        address: MOCK_MONEY_ACCOUNT_ADDRESS,
      } as ReturnType<typeof selectPrimaryMoneyAccount>);
      mockSelectEvmAccount.mockReturnValue({ address: MOCK_RECIPIENT });
      mockGetProvider.mockReturnValue(
        MOCK_PROVIDER as ReturnType<typeof getProviderByChainId>,
      );
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));
      mockBalanceOf.mockResolvedValue(ethers.BigNumber.from('1000000000'));
      jest
        .mocked(selectMoneyAccountPremiumVaultConfig)
        .mockReturnValue(undefined);
    });

    it('returns two transaction param objects for a valid amount', async () => {
      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
        MOCK_RECIPIENT,
      );

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        to: expect.any(String),
        data: expect.stringMatching(/^0x/),
        value: '0x0',
      });
      expect(result[1]).toMatchObject({
        to: expect.any(String),
        data: expect.stringMatching(/^0x/),
        value: '0x0',
      });
    });

    it('encodes the recipient address in the transfer calldata', async () => {
      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
        MOCK_RECIPIENT,
      );

      expect(result[1].data?.toLowerCase()).toContain(
        MOCK_RECIPIENT.toLowerCase().slice(2),
      );
    });

    it("falls back to the selected account group's EVM account", async () => {
      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
      );

      expect(result[1].data?.toLowerCase()).toContain(
        MOCK_RECIPIENT.toLowerCase().slice(2),
      );
    });

    it('returns [] when the selected account group has no EVM account', async () => {
      mockSelectEvmAccount.mockReturnValue(null);

      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
      );

      expect(result).toEqual([]);
      expect(mockGetRate).not.toHaveBeenCalled();
    });

    it('returns [] when vault config is missing', async () => {
      mockSelectVaultConfig.mockReturnValue(undefined);

      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
        MOCK_RECIPIENT,
      );

      expect(result).toEqual([]);
      expect(mockGetRate).not.toHaveBeenCalled();
    });

    it('returns [] when primary money account is missing', async () => {
      mockSelectPrimaryMoneyAccount.mockReturnValue(undefined);

      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
        MOCK_RECIPIENT,
      );

      expect(result).toEqual([]);
      expect(mockGetRate).not.toHaveBeenCalled();
    });

    it('returns [] when provider is missing', async () => {
      mockGetProvider.mockReturnValue(
        undefined as unknown as ReturnType<typeof getProviderByChainId>,
      );

      const result = await getMoneyAccountWithdrawTransactionsData(
        MOCK_CHAIN_ID,
        '1.0',
        MOCK_RECIPIENT,
      );

      expect(result).toEqual([]);
      expect(mockGetRate).not.toHaveBeenCalled();
    });
  });

  describe('buildMoneyAccountMultiVaultWithdrawBatch', () => {
    const MOCK_MONEY_ACCOUNT =
      '0x2222222222222222222222222222222222222222' as Hex;
    const MOCK_RECIPIENT = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex;
    const PREMIUM_VAULT_CONFIG: MoneyAccountVaultConfig = {
      chainId: MOCK_CHAIN_ID,
      boringVault: '0xBFeC8c2b1ccea3931a1363E4CaC27352c1C908B7',
      tellerAddress: '0xB0025a2eBc0474d4F28E975F0D3E70471246ebae',
      accountantAddress: '0xb4c9e25D3D6a4E42A7d52C21822D6016d29Ee0A2',
      lensAddress: '0x1234567890123456789012345678901234567890',
    };

    const tellerIface = new ethers.utils.Interface([
      'function withdraw(address withdrawAsset, uint256 shareAmount, uint256 minimumAssets, address to) returns (uint256 assetsOut)',
    ]);

    beforeEach(() => {
      mockBalanceOf.mockReset();
      mockGetRate.mockReset();
    });

    it('uses base vault alone when both vaults can cover the amount', async () => {
      mockBalanceOf.mockResolvedValue(ethers.BigNumber.from('10000000'));
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      const result = await buildMoneyAccountMultiVaultWithdrawBatch({
        amount: 5_000_000n,
        chainId: MOCK_CHAIN_ID,
        baseVaultConfig: MOCK_VAULT_CONFIG,
        premiumVaultConfig: PREMIUM_VAULT_CONFIG,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT,
        recipient: MOCK_RECIPIENT,
        provider: MOCK_PROVIDER,
      });

      expect(result.withdrawTxs).toHaveLength(1);
      expect(result.withdrawTxs[0].params.to).toBe(MOCK_TELLER);
      expect(result.transferTx.params.to).toBe(MOCK_MUSD_ADDRESS);
    });

    it('uses premium vault alone when base has insufficient shares', async () => {
      mockBalanceOf.mockImplementation(async (vaultAddress: string) =>
        ethers.BigNumber.from(
          vaultAddress === PREMIUM_VAULT_CONFIG.boringVault ? '10000000' : '0',
        ),
      );
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1050000'));

      const result = await buildMoneyAccountMultiVaultWithdrawBatch({
        amount: 5_000_000n,
        chainId: MOCK_CHAIN_ID,
        baseVaultConfig: MOCK_VAULT_CONFIG,
        premiumVaultConfig: PREMIUM_VAULT_CONFIG,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT,
        recipient: MOCK_RECIPIENT,
        provider: MOCK_PROVIDER,
      });

      expect(result.withdrawTxs).toHaveLength(1);
      expect(result.withdrawTxs[0].params.to).toBe(
        PREMIUM_VAULT_CONFIG.tellerAddress,
      );
      const decoded = tellerIface.decodeFunctionData(
        'withdraw',
        result.withdrawTxs[0].params.data,
      );
      expect(decoded.shareAmount.toString()).toBe(
        getSharesForWithdrawal(5_000_000n, 1_050_000n).toString(),
      );
    });

    it('splits across base and premium with different rates and emits one transfer', async () => {
      // Base: 4_000_000 shares @ 1.00 => 4_000_000 capacity
      // Premium: 6_000_000 shares @ 1.20 => 7_200_000 capacity
      // Request: 10_000_000 => 4_000_000 base + 6_000_000 premium
      mockBalanceOf.mockImplementation(async (vaultAddress: string) =>
        ethers.BigNumber.from(
          vaultAddress === MOCK_BORING_VAULT ? '4000000' : '6000000',
        ),
      );
      mockGetRate.mockImplementation(async (accountantAddress: string) =>
        ethers.BigNumber.from(
          accountantAddress === MOCK_ACCOUNTANT ? '1000000' : '1200000',
        ),
      );

      const result = await buildMoneyAccountMultiVaultWithdrawBatch({
        amount: 10_000_000n,
        chainId: MOCK_CHAIN_ID,
        baseVaultConfig: MOCK_VAULT_CONFIG,
        premiumVaultConfig: PREMIUM_VAULT_CONFIG,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT,
        recipient: MOCK_RECIPIENT,
        provider: MOCK_PROVIDER,
      });

      expect(result.withdrawTxs).toHaveLength(2);
      expect(result.withdrawTxs[0].params.to).toBe(MOCK_TELLER);
      expect(result.withdrawTxs[1].params.to).toBe(
        PREMIUM_VAULT_CONFIG.tellerAddress,
      );

      const baseDecoded = tellerIface.decodeFunctionData(
        'withdraw',
        result.withdrawTxs[0].params.data,
      );
      const premiumDecoded = tellerIface.decodeFunctionData(
        'withdraw',
        result.withdrawTxs[1].params.data,
      );
      expect(BigInt(baseDecoded.shareAmount.toString())).toBeLessThanOrEqual(
        4_000_000n,
      );
      expect(BigInt(premiumDecoded.shareAmount.toString())).toBe(5_000_000n);
      expect(result.transferTx.params.to).toBe(MOCK_MUSD_ADDRESS);
    });

    describe.each([
      [MOCK_BORING_VAULT, PREMIUM_VAULT_CONFIG.tellerAddress],
      [PREMIUM_VAULT_CONFIG.boringVault, MOCK_TELLER],
    ])('when the balance read fails for %s', (failedVault, expectedTeller) => {
      const error = new Error('Vault read failed');
      beforeEach(() => {
        mockBalanceOf.mockImplementation(async (address: string) => {
          if (address === failedVault) throw error;
          return ethers.BigNumber.from('5000000');
        });
        mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));
      });
      const options = {
        chainId: MOCK_CHAIN_ID,
        baseVaultConfig: MOCK_VAULT_CONFIG,
        premiumVaultConfig: PREMIUM_VAULT_CONFIG,
        moneyAccountAddress: MOCK_MONEY_ACCOUNT,
        recipient: MOCK_RECIPIENT,
        provider: MOCK_PROVIDER,
      };

      it('uses the other vault when it covers the full amount', async () => {
        const { withdrawTxs } = await buildMoneyAccountMultiVaultWithdrawBatch({
          ...options,
          amount: 5_000_000n,
        });
        expect(withdrawTxs.map((tx) => tx.params.to)).toEqual([expectedTeller]);
      });

      it('rethrows the original read error when the other vault is short', async () => {
        await expect(
          buildMoneyAccountMultiVaultWithdrawBatch({
            ...options,
            amount: 5_000_001n,
          }),
        ).rejects.toBe(error);
      });
    });

    it('throws when combined vault capacity is insufficient', async () => {
      mockBalanceOf.mockResolvedValue(ethers.BigNumber.from('1000000'));
      mockGetRate.mockResolvedValue(ethers.BigNumber.from('1000000'));

      await expect(
        buildMoneyAccountMultiVaultWithdrawBatch({
          amount: 3_000_000n,
          chainId: MOCK_CHAIN_ID,
          baseVaultConfig: MOCK_VAULT_CONFIG,
          premiumVaultConfig: PREMIUM_VAULT_CONFIG,
          moneyAccountAddress: MOCK_MONEY_ACCOUNT,
          recipient: MOCK_RECIPIENT,
          provider: MOCK_PROVIDER,
        }),
      ).rejects.toThrow('Insufficient Money Account vault balance');
    });

    it('throws when no vault config matches the chain', async () => {
      await expect(
        buildMoneyAccountMultiVaultWithdrawBatch({
          amount: 1_000_000n,
          chainId: MOCK_CHAIN_ID,
          baseVaultConfig: { ...MOCK_VAULT_CONFIG, chainId: '0x1' },
          premiumVaultConfig: undefined,
          moneyAccountAddress: MOCK_MONEY_ACCOUNT,
          recipient: MOCK_RECIPIENT,
          provider: MOCK_PROVIDER,
        }),
      ).rejects.toThrow('Missing Money Account vault config for chain');
    });
  });
});
