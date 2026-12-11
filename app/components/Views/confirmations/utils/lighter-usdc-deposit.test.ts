import { LIGHTER_BRIDGE_CONFIG } from '@metamask/perps-controller/constants/lighterConfig';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex, decodeFunctionData, parseAbi } from 'viem';

import {
  LIGHTER_PERPS_ROUTE_TYPE,
  LIGHTER_USDC_DEPOSIT_ASSET_INDEX,
  buildLighterUsdcDepositTransaction,
  getLighterUsdcDepositAmountCalls,
  isLighterAccountCreationDeposit,
} from './lighter-usdc-deposit';

const USER = '0x1111111111111111111111111111111111111111' as Hex;
const { bridgeContract, usdcContract } = LIGHTER_BRIDGE_CONFIG.mainnet;

const ERC20_ABI = parseAbi([
  'function approve(address spender, uint256 amount)',
]);
const DEPOSIT_ABI = parseAbi([
  'function deposit(address _to, uint16 _assetIndex, uint8 _routeType, uint256 _amount)',
]);

describe('buildLighterUsdcDepositTransaction', () => {
  it('approves mainnet USDC for the Lighter contract and deposits it to perps', () => {
    const built = buildLighterUsdcDepositTransaction(USER, 1_500_000n);

    expect(built.approve.to.toLowerCase()).toBe(usdcContract.toLowerCase());
    expect(built.deposit.to.toLowerCase()).toBe(bridgeContract.toLowerCase());
    expect(built.deposit.data.startsWith('0x8a857083')).toBe(true);
    expect(built.requiredAsset).toStrictEqual({
      address: usdcContract,
      amount: '0x16e360',
      standard: 'erc20',
    });

    expect(
      decodeFunctionData({ abi: ERC20_ABI, data: built.approve.data }),
    ).toStrictEqual({
      args: [bridgeContract, 1_500_000n],
      functionName: 'approve',
    });
    expect(
      decodeFunctionData({ abi: DEPOSIT_ABI, data: built.deposit.data }),
    ).toStrictEqual({
      args: [
        USER,
        LIGHTER_USDC_DEPOSIT_ASSET_INDEX,
        LIGHTER_PERPS_ROUTE_TYPE,
        1_500_000n,
      ],
      functionName: 'deposit',
    });
  });
});

describe('isLighterAccountCreationDeposit', () => {
  it('is true for a Lighter deposit that carries the approve and deposit calls', () => {
    const built = buildLighterUsdcDepositTransaction(USER, 1_000_000n);

    expect(
      isLighterAccountCreationDeposit({
        nestedTransactions: [built.approve, built.deposit],
        type: TransactionType.perpsLighterDeposit,
      } as unknown as TransactionMeta),
    ).toBe(true);
  });

  it('is false for a deposit into an existing account, which has no calldata', () => {
    expect(
      isLighterAccountCreationDeposit({
        txParams: { from: USER, to: USER },
        type: TransactionType.perpsLighterDeposit,
      } as unknown as TransactionMeta),
    ).toBe(false);
  });

  it('is false for a Hyperliquid deposit', () => {
    const built = buildLighterUsdcDepositTransaction(USER, 1_000_000n);

    expect(
      isLighterAccountCreationDeposit({
        nestedTransactions: [built.approve, built.deposit],
        type: TransactionType.perpsDeposit,
      } as unknown as TransactionMeta),
    ).toBe(false);
  });

  it('is false when there is no transaction', () => {
    expect(isLighterAccountCreationDeposit(undefined)).toBe(false);
  });
});

describe('getLighterUsdcDepositAmountCalls', () => {
  it('re-encodes the approve and deposit for the entered USDC amount', () => {
    const placeholder = buildLighterUsdcDepositTransaction(USER, 0n);

    const calls = getLighterUsdcDepositAmountCalls(
      {
        id: 'tx-1',
        nestedTransactions: [placeholder.approve, placeholder.deposit],
        txParams: { from: USER },
        type: TransactionType.perpsLighterDeposit,
      } as never,
      '1.5',
    );

    const updated = buildLighterUsdcDepositTransaction(USER, 1_500_000n);
    expect(calls).toStrictEqual([
      { nestedTransactionIndex: 0, transactionData: updated.approve.data },
      { nestedTransactionIndex: 1, transactionData: updated.deposit.data },
    ]);
  });

  it('returns no calls for a deposit without calldata', () => {
    const calls = getLighterUsdcDepositAmountCalls(
      {
        id: 'tx-1',
        txParams: { from: USER, to: USER },
        type: TransactionType.perpsLighterDeposit,
      } as never,
      '1.5',
    );

    expect(calls).toStrictEqual([]);
  });

  it('returns undefined when the confirmation is not a Lighter deposit', () => {
    const calls = getLighterUsdcDepositAmountCalls(
      {
        id: 'tx-1',
        txParams: { data: '0xa9059cbb', from: USER },
        type: TransactionType.perpsDeposit,
      } as never,
      '1.5',
    );

    expect(calls).toBeUndefined();
  });

  it('returns undefined when the deposit has no from address', () => {
    const placeholder = buildLighterUsdcDepositTransaction(USER, 0n);

    const calls = getLighterUsdcDepositAmountCalls(
      {
        id: 'tx-1',
        nestedTransactions: [placeholder.approve, placeholder.deposit],
        txParams: {},
        type: TransactionType.perpsLighterDeposit,
      } as never,
      '1',
    );

    expect(calls).toBeUndefined();
  });

  it('returns an empty list when the amount is negative', () => {
    const placeholder = buildLighterUsdcDepositTransaction(USER, 0n);

    const calls = getLighterUsdcDepositAmountCalls(
      {
        id: 'tx-1',
        nestedTransactions: [placeholder.approve, placeholder.deposit],
        txParams: { from: USER },
        type: TransactionType.perpsLighterDeposit,
      } as never,
      '-1',
    );

    expect(calls).toStrictEqual([]);
  });

  it('updates the deposit when the confirmation has no approve call', () => {
    const placeholder = buildLighterUsdcDepositTransaction(USER, 0n);

    const calls = getLighterUsdcDepositAmountCalls(
      {
        id: 'tx-1',
        nestedTransactions: [placeholder.deposit],
        txParams: { from: USER },
        type: TransactionType.perpsLighterDeposit,
      } as never,
      '1',
    );

    const updated = buildLighterUsdcDepositTransaction(USER, 1_000_000n);
    expect(calls).toStrictEqual([
      { nestedTransactionIndex: 0, transactionData: updated.deposit.data },
    ]);
  });
});
