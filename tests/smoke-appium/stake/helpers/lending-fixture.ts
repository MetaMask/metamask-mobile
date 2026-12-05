import FixtureBuilder, {
  DEFAULT_FIXTURE_ACCOUNT,
} from '../../../framework/fixtures/FixtureBuilder.js';
import { AnvilPort } from '../../../framework/fixtures/FixtureUtils.js';
import { AnvilManager } from '../../../seeder/anvil-manager.js';
import { createAnvilClients } from '../../../seeder/anvil-clients.js';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { merge } from 'lodash';
import { keccak256, encodePacked, pad, toHex, type Hex } from 'viem';
import type { AssetsControllerState } from '@metamask/assets-controller';

/** Forked Aave `supply` can exceed viem's default HTTP timeout on cold Infura fetches. */
const AAVE_SEED_RPC_TIMEOUT_MS = 120_000;
const AAVE_SUPPLY_MAX_ATTEMPTS = 2;

/** Lowercase USDC mainnet address — must stay lowercase so the earn selector lookup matches. */
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const ETH_NATIVE = '0x0000000000000000000000000000000000000000';
const AAVE_USDC_OUTPUT_TOKEN = '0x98c23e9d8f34fefb1b7bd6a91b7ff122f4e16f5c';
const MAINNET_NATIVE_ASSET_ID = 'eip155:1/slip44:60';
const USDC_ASSET_ID = `eip155:1/erc20:${USDC_MAINNET}`;
const AAVE_USDC_ASSET_ID = `eip155:1/erc20:${AAVE_USDC_OUTPUT_TOKEN}`;

export interface LendingFixtureOptions {
  /** When true, seed an existing lending position for withdrawal tests. */
  hasExistingPosition?: boolean;
  /** USDC balance to seed in the fixture (default: 10 000). */
  usdcBalance?: number;
}

/**
 * USDC balanceOf mapping is at storage slot 9 (FiatTokenV2_1).
 * slot = keccak256(abi.encode(address, 9))
 */
const USDC_BALANCE_SLOT = 9n;

async function seedUsdcBalance(
  node: AnvilManager,
  account: Hex,
  amount: bigint,
): Promise<void> {
  const { testClient } = node.getProvider();
  const slot = keccak256(
    encodePacked(
      ['bytes32', 'bytes32'],
      [pad(account, { size: 32 }), pad(toHex(USDC_BALANCE_SLOT), { size: 32 })],
    ),
  );
  await testClient.setStorageAt({
    address: USDC_MAINNET as Hex,
    index: slot,
    value: pad(toHex(amount), { size: 32 }),
  });
}

const ERC20_APPROVE_ABI = [
  {
    name: 'approve',
    type: 'function',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

const ERC20_BALANCE_OF_ABI = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const AAVE_SUPPLY_ABI = [
  {
    name: 'supply',
    type: 'function',
    inputs: [
      { name: 'asset', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'onBehalfOf', type: 'address' },
      { name: 'referralCode', type: 'uint16' },
    ],
    outputs: [],
  },
] as const;

const AAVE_POOL = '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2';

async function seedAethUsdcViaDeposit(
  node: AnvilManager,
  account: Hex,
  amount: bigint,
): Promise<void> {
  const port = node.getPort() ?? AnvilPort();
  // Longer timeout than default Anvil clients — supply pulls heavy fork state.
  const { testClient, walletClient, publicClient } = createAnvilClients(
    Number(CHAIN_IDS.MAINNET),
    port,
    { timeout: AAVE_SEED_RPC_TIMEOUT_MS },
  );

  await testClient.impersonateAccount({ address: account });

  try {
    // Each supply attempt must be preceded by a fresh approve — a successful
    // first supply consumes allowance, so bare supply retries would fail.
    let lastError: unknown;
    for (let attempt = 1; attempt <= AAVE_SUPPLY_MAX_ATTEMPTS; attempt++) {
      try {
        const approveTx = await walletClient.writeContract({
          account,
          address: USDC_MAINNET as Hex,
          abi: ERC20_APPROVE_ABI,
          functionName: 'approve',
          args: [AAVE_POOL as Hex, amount],
        });
        const approveReceipt = await publicClient.waitForTransactionReceipt({
          hash: approveTx,
        });
        if (approveReceipt.status !== 'success') {
          throw new Error(
            `Aave seed approve reverted (status=${approveReceipt.status}, hash=${approveTx}, attempt=${attempt})`,
          );
        }

        const supplyTx = await walletClient.writeContract({
          account,
          address: AAVE_POOL as Hex,
          abi: AAVE_SUPPLY_ABI,
          functionName: 'supply',
          args: [USDC_MAINNET as Hex, amount, account, 0],
        });
        const supplyReceipt = await publicClient.waitForTransactionReceipt({
          hash: supplyTx,
        });
        if (supplyReceipt.status !== 'success') {
          throw new Error(
            `Aave seed supply reverted (status=${supplyReceipt.status}, hash=${supplyTx}, attempt=${attempt})`,
          );
        }

        const aTokenBalance = await publicClient.readContract({
          address: AAVE_USDC_OUTPUT_TOKEN as Hex,
          abi: ERC20_BALANCE_OF_ABI,
          functionName: 'balanceOf',
          args: [account],
        });
        if (aTokenBalance <= 0n) {
          throw new Error(
            `Aave seed supply mined but aEthUSDC balanceOf(${account}) is ${aTokenBalance} (hash=${supplyTx})`,
          );
        }
        return;
      } catch (error) {
        lastError = error;
        if (attempt === AAVE_SUPPLY_MAX_ATTEMPTS) {
          break;
        }
      }
    }
    throw new Error(
      `Aave seed failed after ${AAVE_SUPPLY_MAX_ATTEMPTS} attempt(s): ${
        lastError instanceof Error ? lastError.message : String(lastError)
      }`,
    );
  } finally {
    await testClient.stopImpersonatingAccount({ address: account });
  }
}

/**
 * Base fee applied to the first block mined on the fork. The Anvil fork starts
 * from the latest mainnet block and inherits its live base fee, which can
 * exceed the mocked gas API max fee (30 gwei) during congestion. Transactions
 * priced below the base fee are never mined, so the approve/withdraw tx stays
 * pending. Later blocks derive their base fee from this value (EIP-1559), and
 * the near-empty fork blocks keep it low.
 */
const FORK_BASE_FEE_PER_GAS = 1_000_000_000n;

async function pinForkBaseFee(node: AnvilManager): Promise<void> {
  const { testClient } = node.getProvider();
  await testClient.setNextBlockBaseFeePerGas({
    baseFeePerGas: FORK_BASE_FEE_PER_GAS,
  });
}

// TEMPORARY (MMQA-2693 validation): simulate a congested mainnet fork.
async function forceHighForkBaseFee(node: AnvilManager): Promise<void> {
  const { testClient } = node.getProvider();
  await testClient.setNextBlockBaseFeePerGas({
    baseFeePerGas: 100_000_000_000n,
  });
}

export async function createLendingFixture(
  node: AnvilManager,
  options: LendingFixtureOptions = {},
): Promise<ReturnType<FixtureBuilder['build']>> {
  const { hasExistingPosition = false, usdcBalance = 10000 } = options;

  const rpcPort =
    node instanceof AnvilManager ? (node.getPort() ?? AnvilPort()) : undefined;

  const usdcMinimalUnits = BigInt(usdcBalance) * 10n ** 6n;
  await seedUsdcBalance(node, DEFAULT_FIXTURE_ACCOUNT as Hex, usdcMinimalUnits);

  if (hasExistingPosition) {
    const depositAmount = usdcMinimalUnits / 2n;
    await seedAethUsdcViaDeposit(
      node,
      DEFAULT_FIXTURE_ACCOUNT as Hex,
      depositAmount,
    );
  }

  await forceHighForkBaseFee(node);
  await pinForkBaseFee(node);

  const fixture = new FixtureBuilder()
    .withNetworkController({
      chainId: CHAIN_IDS.MAINNET,
      rpcUrl: `http://localhost:${rpcPort ?? AnvilPort()}`,
      type: 'custom',
      nickname: 'Ethereum Mainnet',
      ticker: 'ETH',
    })
    .withNetworkEnabledMap({ eip155: { [CHAIN_IDS.MAINNET]: true } })
    .withMetaMetricsOptIn()
    .withTokens(
      [
        {
          address: toChecksumHexAddress(ETH_NATIVE),
          symbol: 'ETH',
          decimals: 18,
          name: 'Ethereum',
        },
        {
          address: toChecksumHexAddress(USDC_MAINNET),
          symbol: 'USDC',
          decimals: 6,
          name: 'USDCoin',
        },
        ...(hasExistingPosition
          ? [
              {
                address: toChecksumHexAddress(AAVE_USDC_OUTPUT_TOKEN),
                symbol: 'aEthUSDC',
                decimals: 6,
                name: 'Aave Ethereum USDC',
              },
            ]
          : []),
      ],
      CHAIN_IDS.MAINNET,
    )
    .withTokenRates(CHAIN_IDS.MAINNET, toChecksumHexAddress(ETH_NATIVE), 3000.0)
    .withTokenRates(
      CHAIN_IDS.MAINNET,
      toChecksumHexAddress(USDC_MAINNET),
      0.000333,
    )
    .withTokenRates(
      CHAIN_IDS.MAINNET,
      toChecksumHexAddress(AAVE_USDC_OUTPUT_TOKEN),
      0.000333,
    )
    .withMainnetUsdcBalance({
      hasUsdcBalance: true,
      usdcBalance,
    })
    .build();

  // Seed feature flags directly so they're available on first render
  // (API mock has a race condition with the initial paint)
  merge(fixture.state.engine.backgroundState, {
    RemoteFeatureFlagController: {
      remoteFeatureFlags: {
        earnStablecoinLendingEnabled: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
        earnPooledStakingEnabled: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      },
    },
  });

  const backgroundState = fixture.state.engine.backgroundState;
  const selectedAccountId =
    backgroundState.AccountsController.internalAccounts.selectedAccount;
  const existingAssetsController = (backgroundState.AssetsController ??
    {}) as Partial<AssetsControllerState>;
  const existingCustomAssets =
    existingAssetsController.customAssets?.[selectedAccountId] ?? [];
  const now = Date.now();
  const depositedAmount = hasExistingPosition ? usdcBalance / 2 : 0;

  backgroundState.AssetsController = {
    ...existingAssetsController,
    selectedCurrency: 'usd',
    assetsInfo: {
      ...existingAssetsController.assetsInfo,
      [MAINNET_NATIVE_ASSET_ID]: {
        type: 'native',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
      [USDC_ASSET_ID]: {
        type: 'erc20',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      },
      ...(hasExistingPosition
        ? {
            [AAVE_USDC_ASSET_ID]: {
              type: 'erc20',
              symbol: 'aEthUSDC',
              name: 'Aave Ethereum USDC',
              decimals: 6,
            },
          }
        : {}),
    },
    assetsBalance: {
      ...existingAssetsController.assetsBalance,
      [selectedAccountId]: {
        ...existingAssetsController.assetsBalance?.[selectedAccountId],
        [MAINNET_NATIVE_ASSET_ID]: {
          amount: '10',
        },
        [USDC_ASSET_ID]: {
          amount: String(usdcBalance),
        },
        ...(hasExistingPosition
          ? {
              [AAVE_USDC_ASSET_ID]: {
                amount: String(depositedAmount),
              },
            }
          : {}),
      },
    },
    assetsPrice: {
      ...existingAssetsController.assetsPrice,
      [MAINNET_NATIVE_ASSET_ID]: {
        assetPriceType: 'fungible' as const,
        price: 3000,
        usdPrice: 3000,
        lastUpdated: now,
      },
      [USDC_ASSET_ID]: {
        assetPriceType: 'fungible' as const,
        price: 1,
        usdPrice: 1,
        lastUpdated: now,
      },
      ...(hasExistingPosition
        ? {
            [AAVE_USDC_ASSET_ID]: {
              assetPriceType: 'fungible' as const,
              price: 1,
              usdPrice: 1,
              lastUpdated: now,
            },
          }
        : {}),
    },
    customAssets: {
      ...existingAssetsController.customAssets,
      [selectedAccountId]: [
        ...new Set([
          ...existingCustomAssets,
          USDC_ASSET_ID,
          ...(hasExistingPosition ? [AAVE_USDC_ASSET_ID] : []),
        ]),
      ],
    },
  };

  return fixture;
}
