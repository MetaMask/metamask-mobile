import {
  LIGHTER_BRIDGE_CONFIG,
  LIGHTER_L1_DEPOSIT_SELECTOR,
  LIGHTER_L1_USDC_ASSET_INDEX,
  LIGHTER_PERPS_ROUTE_TYPE,
} from '@metamask/perps-controller/constants/lighterConfig';
import type { TransactionMeta } from '@metamask/transaction-controller';
import {
  decodeFunctionData,
  encodeFunctionData,
  parseAbi,
  type Hex,
} from 'viem';

export { LIGHTER_USDC_DECIMALS } from '@metamask/perps-controller/constants/lighterConfig';

const ERC20_ABI = parseAbi([
  'function approve(address spender, uint256 amount)',
]);

const LIGHTER_DEPOSIT_ABI = parseAbi([
  'function deposit(address _to, uint16 _assetIndex, uint8 _routeType, uint256 _amount)',
]);

/**
 * Builds a legacy approval and deposit fixture for Perps activity tests.
 *
 * Confirmation flows use `PerpsController:getDepositDescriptor` instead.
 *
 * @param userAddress - L1 address credited by the deposit.
 * @param amount - USDC amount in base units.
 * @returns The approval and deposit calls.
 */
export function buildLighterUsdcDepositTransaction(
  userAddress: Hex,
  amount: bigint,
): {
  approve: { to: Hex; data: Hex; value: '0x0' };
  deposit: { to: Hex; data: Hex; value: '0x0' };
} {
  const { bridgeContract, usdcContract } = LIGHTER_BRIDGE_CONFIG.mainnet;

  const approveData = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [bridgeContract, amount],
  });
  const depositData = encodeFunctionData({
    abi: LIGHTER_DEPOSIT_ABI,
    functionName: 'deposit',
    args: [
      userAddress,
      LIGHTER_L1_USDC_ASSET_INDEX,
      LIGHTER_PERPS_ROUTE_TYPE,
      amount,
    ],
  });

  return {
    approve: { to: usdcContract, data: approveData, value: '0x0' },
    deposit: { to: bridgeContract, data: depositData, value: '0x0' },
  } as const;
}

/**
 * Extracts the USDC base-unit amount from a Lighter L1 `deposit(...)` call
 * in `nestedTransactions` or `txParams.data`, if present and decodable.
 *
 * Used by Perps activity history. Confirmation construction belongs to
 * `PerpsController` deposit builders.
 *
 * @param transactionMeta - Transaction metadata to inspect.
 * @returns Base-unit USDC amount string (6 decimals), or undefined if absent.
 */
export function getLighterUsdcDepositCalldataAmount(
  transactionMeta: TransactionMeta,
): string | undefined {
  const candidates = [
    ...(transactionMeta.nestedTransactions?.map((nested) => nested.data) ?? []),
    transactionMeta.txParams?.data,
  ];

  for (const data of candidates) {
    if (!data?.toLowerCase().startsWith(LIGHTER_L1_DEPOSIT_SELECTOR)) {
      continue;
    }

    try {
      const decoded = decodeFunctionData({
        abi: LIGHTER_DEPOSIT_ABI,
        data: data as Hex,
      });
      const amount = decoded.args[3];
      return amount.toString();
    } catch {
      continue;
    }
  }

  return undefined;
}
