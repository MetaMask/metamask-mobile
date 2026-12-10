import { TransactionStatus } from '@metamask/transaction-controller';
import type {
  ActivityKind,
  ActivityListItem,
  Status,
} from '../../../../util/activity-adapters';
import { MonetizedPrimitive } from '../../MetaMetrics.types';
import { TransactionDetailLocation } from './constants';
import { getActivityDetailsOpenedProperties } from './activityItem';

const createItem = (
  overrides: Partial<{
    type: ActivityKind;
    status: Status;
    chainId: string;
    data: object;
  }> = {},
): ActivityListItem =>
  ({
    type: 'send',
    chainId: 'eip155:1',
    status: 'success',
    timestamp: 1,
    hash: '0xabc',
    data: { from: '0x1', to: '0x2' },
    ...overrides,
  }) as ActivityListItem;

describe('getActivityDetailsOpenedProperties', () => {
  it('builds the payload for a confirmed EVM send on the Activity screen', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem(),
      TransactionDetailLocation.Home,
    );

    expect(result).toStrictEqual({
      transaction_type: 'simple_send',
      transaction_status: TransactionStatus.confirmed,
      location: 'home',
      chain_id_source: '1',
      chain_id_destination: '1',
    });
  });

  it('passes the asset details location through', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem(),
      TransactionDetailLocation.AssetDetails,
    );

    expect(result.location).toBe('asset_details');
  });

  it.each([
    ['pending', TransactionStatus.submitted],
    ['success', TransactionStatus.confirmed],
    ['failed', TransactionStatus.failed],
    ['cancelled', TransactionStatus.dropped],
  ] as const)('maps row status %s to %s', (status, expected) => {
    const result = getActivityDetailsOpenedProperties(
      createItem({ status }),
      TransactionDetailLocation.Home,
    );

    expect(result.transaction_status).toBe(expected);
  });

  it.each([
    ['send', 'simple_send', undefined],
    ['receive', 'incoming', undefined],
    ['contractInteraction', 'contract_interaction', undefined],
    ['approveSpendingCap', 'token_method_approve', undefined],
    ['revokeSpendingCap', 'token_method_approve', undefined],
    ['stake', 'staking_deposit', undefined],
    ['claim', 'staking_claim', undefined],
    ['swap', 'swap', MonetizedPrimitive.Swaps],
    ['buy', 'ramp_buy', MonetizedPrimitive.Ramps],
    ['sell', 'ramp_sell', MonetizedPrimitive.Ramps],
    ['rampBuy', 'ramp_buy', MonetizedPrimitive.Ramps],
    ['perpsOpenLong', 'perps_trade', MonetizedPrimitive.Perps],
    ['perpsCloseShortStopLoss', 'perps_trade', MonetizedPrimitive.Perps],
    ['limitLong', 'perps_order', MonetizedPrimitive.Perps],
    ['perpsPaidFundingFees', 'perps_funding', MonetizedPrimitive.Perps],
    ['perpsAddFunds', 'perps_deposit', MonetizedPrimitive.Perps],
    ['perpsWithdraw', 'perps_withdrawal', MonetizedPrimitive.Perps],
    ['predictionPlaced', 'predict_buy', MonetizedPrimitive.Predict],
    ['predictionCashedOut', 'predict_sell', MonetizedPrimitive.Predict],
    ['predictionClaimWinnings', 'predict_claim', MonetizedPrimitive.Predict],
    ['predictionSettled', 'prediction_settled', MonetizedPrimitive.Predict],
    ['predictionsAddFunds', 'predict_deposit', MonetizedPrimitive.Predict],
  ] as const)(
    'maps kind %s to transaction_type %s',
    (type, expectedType, expectedPrimitive) => {
      const result = getActivityDetailsOpenedProperties(
        createItem({ type }),
        TransactionDetailLocation.Home,
      );

      expect(result.transaction_type).toBe(expectedType);
      expect(result.monetized_primitive).toBe(expectedPrimitive);
    },
  );

  it('omits monetized_primitive when the row has none', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem({ type: 'receive' }),
      TransactionDetailLocation.Home,
    );

    expect(result).not.toHaveProperty('monetized_primitive');
  });

  it.each([
    ['send', { from: '0x1', to: '0xMONEY' }, 'money_account_deposit'],
    ['receive', { from: '0xMONEY', to: '0x1' }, 'money_account_withdraw'],
  ] as const)(
    'reports a %s to or from a Money account as %s',
    (type, data, expectedType) => {
      const result = getActivityDetailsOpenedProperties(
        createItem({ type, data }),
        TransactionDetailLocation.Home,
        ['0xmoney'],
      );

      expect(result.transaction_type).toBe(expectedType);
      expect(result.monetized_primitive).toBe(MonetizedPrimitive.MoneyAccount);
    },
  );

  it('keeps a plain send when the recipient is not a Money account', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem(),
      TransactionDetailLocation.Home,
      ['0xmoney'],
    );

    expect(result.transaction_type).toBe('simple_send');
    expect(result).not.toHaveProperty('monetized_primitive');
  });

  it.each(['send', 'receive'] as const)(
    'keeps the non-EVM %s type, as the legacy non-EVM rows did',
    (type) => {
      const result = getActivityDetailsOpenedProperties(
        createItem({
          type,
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        }),
        TransactionDetailLocation.AssetDetails,
      );

      expect(result.transaction_type).toBe(type);
    },
  );

  it('keeps CAIP-2 chain IDs for a bridge from a non-EVM chain', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem({
        type: 'bridge',
        chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        data: {
          sourceToken: {
            assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
            direction: 'out',
          },
          destinationToken: { assetId: 'eip155:1/slip44:60', direction: 'in' },
        },
      }),
      TransactionDetailLocation.Home,
    );

    expect(result.chain_id_source).toBe(
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    );
    expect(result.chain_id_destination).toBe('eip155:1');
  });

  it('sends the hex Arbitrum chain for Perps rows, as the Perps screens do', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem({ type: 'perpsOpenLong', chainId: 'eip155:42161' }),
      TransactionDetailLocation.Home,
    );

    expect(result.chain_id_source).toBe('0xa4b1');
    expect(result.chain_id_destination).toBe('0xa4b1');
  });

  it('keeps the CAIP-2 chain ID for non-EVM rows', () => {
    const solana = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

    const result = getActivityDetailsOpenedProperties(
      createItem({ chainId: solana }),
      TransactionDetailLocation.Home,
    );

    expect(result.chain_id_source).toBe(solana);
    expect(result.chain_id_destination).toBe(solana);
  });

  it('reads the destination chain of a bridge from the destination token', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem({
        type: 'bridge',
        chainId: 'eip155:8453',
        data: {
          sourceToken: { assetId: 'eip155:8453/slip44:60', direction: 'out' },
          destinationToken: {
            assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
            direction: 'in',
          },
        },
      }),
      TransactionDetailLocation.Home,
    );

    expect(result).toMatchObject({
      transaction_type: 'bridge',
      chain_id_source: '8453',
      chain_id_destination: '1151111081099710',
      monetized_primitive: MonetizedPrimitive.Swaps,
    });
  });

  it('falls back to the source chain when a bridge has no destination asset', () => {
    const result = getActivityDetailsOpenedProperties(
      createItem({ type: 'bridge', chainId: 'eip155:10', data: {} }),
      TransactionDetailLocation.Home,
    );

    expect(result.chain_id_destination).toBe('10');
  });
});
