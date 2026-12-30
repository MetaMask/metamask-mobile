import { ethers } from 'ethers';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { TransactionType } from '@metamask/transaction-controller';
import type {
  WithdrawalAccount,
  WithdrawalAutoramp,
} from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import ReduxService from '../../../../../core/redux/ReduxService';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../../selectors/moneyAccountController';
import { getProviderByChainId } from '../../../../../util/notifications/methods/common';
import { addTransactionBatch } from '../../../../../util/transaction-controller';
import { decodeErc20Transfer } from '../../../../../util/transactions/erc20-transfer';
import { selectMoneyAccountAccessBlockReason } from '../../../Money/selectors/visibility';
import {
  selectBankWithdrawReadiness,
  selectCanWithdrawToSomeoneElse,
} from './bankWithdrawReadiness';
import { submitBankWithdrawal } from './submitBankWithdrawal';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: { NetworkController: { findNetworkClientIdByChainId: jest.fn() } },
  },
}));
jest.mock('../../../../../core/redux/ReduxService', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn() } },
}));
jest.mock(
  '../../../../../selectors/featureFlagController/moneyAccount',
  () => ({
    selectMoneyAccountVaultConfig: jest.fn(),
    selectMoneyAccountPremiumVaultConfig: jest.fn(),
  }),
);
jest.mock('../../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
}));
jest.mock('../../../../../util/notifications/methods/common', () => ({
  getProviderByChainId: jest.fn(),
}));
jest.mock('../../../../../util/transaction-controller', () => ({
  addTransactionBatch: jest.fn(),
}));
jest.mock('../../../Money/selectors/visibility', () => ({
  selectMoneyAccountAccessBlockReason: jest.fn(),
}));
jest.mock('./bankWithdrawReadiness', () => ({
  selectBankWithdrawReadiness: jest.fn(),
  selectCanWithdrawToSomeoneElse: jest.fn(),
}));

const MONAD = '0x8f';
const MONEY_ACCOUNT = '0x2222222222222222222222222222222222222222';
const DEPOSIT_ADDRESS = '0x5555555555555555555555555555555555555555';
const TELLER = '0x86821f179ead9f0b3c79b2f8def0227eebfdc9f9';
const PREMIUM_TELLER = '0x9999999999999999999999999999999999999999';
const VAULT = '0xb5f07d769dd60fe54c97dd53101181073ddf21b2';
const PREMIUM_VAULT = '0x8888888888888888888888888888888888888888';

const checking: WithdrawalAccount = {
  id: 'checking',
  currency: 'USD',
  status: 'Registered',
  isThirdParty: false,
};
const autoramp: WithdrawalAutoramp = {
  id: 'autoramp-1',
  status: 'Approved',
  currency: 'USD',
  depositAddress: DEPOSIT_ADDRESS,
  accountId: 'checking',
};

const vault = (tellerAddress: string, boringVault: string) =>
  ({
    chainId: MONAD,
    tellerAddress,
    boringVault,
    accountantAddress: '0x800ebc3b74f67eac27c9cce4e4ff28b17cdca173',
    lensAddress: '0x846a7832022350434b5cc006d07cc9c782469660',
  }) as ReturnType<typeof selectMoneyAccountVaultConfig>;

/** Answers the vault's rate (1:1) and how many shares the account holds. */
const givenShares = (shares: Record<string, number>) =>
  jest.mocked(getProviderByChainId).mockReturnValue({
    _isProvider: true,
    getBlockNumber: async () => 1,
    resolveName: async (name: string) => name,
    call: async ({ to }: { to: Promise<string> }) =>
      ethers.utils.defaultAbiCoder.encode(
        ['uint256'],
        [shares[(await to).toLowerCase()] ?? 1_000_000],
      ),
  } as unknown as ReturnType<typeof getProviderByChainId>);

const givenSaved = (
  account: Partial<WithdrawalAccount> = {},
  ramp: Partial<WithdrawalAutoramp> = {},
) =>
  jest.mocked(ReduxService.store.getState).mockReturnValue({
    engine: {
      backgroundState: {
        RampsController: {
          withdrawalAccounts: [{ ...checking, ...account }],
          withdrawalAutoramps: [{ ...autoramp, ...ramp }],
        },
      },
    },
  } as unknown as ReturnType<typeof ReduxService.store.getState>);

const submit = async (musdAmount = '25.000001') =>
  submitBankWithdrawal({ accountId: 'checking', musdAmount });

const submittedBatch = () => jest.mocked(addTransactionBatch).mock.calls[0][0];

describe('submitBankWithdrawal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    givenSaved();
    givenShares({ [VAULT]: 100_000_000 });
    jest
      .mocked(selectMoneyAccountVaultConfig)
      .mockReturnValue(vault(TELLER, VAULT));
    jest
      .mocked(selectMoneyAccountPremiumVaultConfig)
      .mockReturnValue(undefined);
    jest.mocked(selectPrimaryMoneyAccount).mockReturnValue({
      address: MONEY_ACCOUNT,
    } as ReturnType<typeof selectPrimaryMoneyAccount>);
    jest.mocked(selectMoneyAccountAccessBlockReason).mockReturnValue(undefined);
    jest.mocked(selectBankWithdrawReadiness).mockReturnValue({
      status: 'ready',
    });
    jest.mocked(selectCanWithdrawToSomeoneElse).mockReturnValue(false);
    jest
      .mocked(Engine.context.NetworkController.findNetworkClientIdByChainId)
      .mockReturnValue('monad');
    jest.mocked(addTransactionBatch).mockResolvedValue({ batchId: '0xbatch' });
  });

  it('sends the exact amount to the deposit address of the account', async () => {
    await submit();

    const { transactions } = submittedBatch();
    expect(transactions.map(({ type }) => type)).toStrictEqual([
      TransactionType.moneyAccountWithdraw,
      TransactionType.tokenMethodTransfer,
    ]);
    expect(
      decodeErc20Transfer(
        transactions[1].params.data,
        TransactionType.tokenMethodTransfer,
      ),
    ).toStrictEqual({ recipient: DEPOSIT_ADDRESS, amount: '25000001' });
  });

  it('is sponsored and asks for no second confirmation', async () => {
    const { batchId } = await submit();

    expect(submittedBatch()).toMatchObject({
      batchId,
      from: MONEY_ACCOUNT,
      isGasFeeSponsored: true,
      isInternal: true,
      networkClientId: 'monad',
      origin: ORIGIN_METAMASK,
      requireApproval: false,
    });
  });

  it('takes from both vaults in one batch when neither covers the amount', async () => {
    jest
      .mocked(selectMoneyAccountPremiumVaultConfig)
      .mockReturnValue(vault(PREMIUM_TELLER, PREMIUM_VAULT));
    givenShares({ [VAULT]: 20_000_000, [PREMIUM_VAULT]: 20_000_000 });

    await submit('30');

    const { transactions } = submittedBatch();
    expect(transactions.map(({ params }) => params.to)).toStrictEqual([
      TELLER,
      PREMIUM_TELLER,
      expect.any(String),
    ]);
    expect(
      decodeErc20Transfer(
        transactions[2].params.data,
        TransactionType.tokenMethodTransfer,
      ),
    ).toStrictEqual({ recipient: DEPOSIT_ADDRESS, amount: '30000000' });
  });

  it.each([
    ['is not registered', { status: 'RegistrationPending' }, {}],
    ['is not approved for payouts', {}, { status: 'Authorized' }],
    ['has no deposit address', {}, { depositAddress: undefined }],
    ['has an invalid deposit address', {}, { depositAddress: '0x123' }],
    ['pays out to another account', {}, { accountId: 'savings' }],
    ['is no longer saved', { id: 'savings' }, {}],
  ])('refuses an account that %s', async (_, account, ramp) => {
    givenSaved(account, ramp);

    await expect(submit()).rejects.toMatchObject({
      reason: 'account_not_ready',
    });
    expect(addTransactionBatch).not.toHaveBeenCalled();
  });

  it.each(['0', '-1', '', 'abc', '1.0000001'])(
    'refuses the amount "%s"',
    async (musdAmount) => {
      await expect(submit(musdAmount)).rejects.toMatchObject({
        reason: 'invalid_amount',
      });
      expect(addTransactionBatch).not.toHaveBeenCalled();
    },
  );

  it('refuses when withdrawals are off for the user', async () => {
    jest.mocked(selectBankWithdrawReadiness).mockReturnValue({
      status: 'not-eligible',
    });

    await expect(submit()).rejects.toMatchObject({ reason: 'unavailable' });
    expect(addTransactionBatch).not.toHaveBeenCalled();
  });

  it('pays someone else only when MoonPay allows it', async () => {
    givenSaved({ isThirdParty: true });
    await expect(submit()).rejects.toMatchObject({ reason: 'unavailable' });

    jest.mocked(selectCanWithdrawToSomeoneElse).mockReturnValue(true);
    await submit();

    expect(addTransactionBatch).toHaveBeenCalledTimes(1);
  });

  it('refuses while Money accounts are blocked', async () => {
    jest
      .mocked(selectMoneyAccountAccessBlockReason)
      .mockReturnValue('geo_blocked');

    await expect(submit()).rejects.toMatchObject({ reason: 'geo_blocked' });
    expect(addTransactionBatch).not.toHaveBeenCalled();
  });

  it('refuses a vault on another chain than the deposit address', async () => {
    jest.mocked(selectMoneyAccountVaultConfig).mockReturnValue({
      ...vault(TELLER, VAULT),
      chainId: '0x1',
    } as ReturnType<typeof selectMoneyAccountVaultConfig>);

    await expect(submit()).rejects.toThrow('Missing Money Account vault');
    expect(addTransactionBatch).not.toHaveBeenCalled();
  });

  it('sends nothing when the vaults hold less than the amount', async () => {
    givenShares({ [VAULT]: 10_000_000 });

    await expect(submit()).rejects.toThrow('Insufficient');
    expect(addTransactionBatch).not.toHaveBeenCalled();
  });

  it('says when the relay refuses to pay the network fee', async () => {
    const refusal = new Error(
      'Sentinel: Relay: Transaction failed - FAILED_SPONSORSHIP_RULE - denied',
    );
    jest.mocked(addTransactionBatch).mockRejectedValue(refusal);

    await expect(submit()).rejects.toMatchObject({
      reason: 'sponsorship_refused',
      message: expect.stringContaining('FAILED_SPONSORSHIP_RULE'),
    });
  });

  it('passes on any other failure', async () => {
    const failure = new Error('relay down');
    jest.mocked(addTransactionBatch).mockRejectedValue(failure);

    await expect(submit()).rejects.toBe(failure);
  });
});
