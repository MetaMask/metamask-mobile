import type { IndexedPack } from '../../../services/clients/CollectiblesApi.types';
import { devnetPendingPurchase as pack } from '../../../testUtils/indexedPurchase';
import { SolScope } from '@metamask/keyring-api';
import {
  INDEXED_PURCHASE_LOOKBACK,
  isRecentPartnerPurchase,
} from './indexedPurchase';

const { buyer, purchase: payment } = pack;
const now = Date.parse(payment.occurredAt);

describe('isRecentPartnerPurchase', () => {
  it('accepts a paid pack for the current buyer before a recipient is recorded', () => {
    expect(isRecentPartnerPurchase(pack, buyer.address, now)).toBe(true);
  });

  it.each<[string, Partial<IndexedPack>]>([
    ['another network', { chainId: SolScope.Mainnet }],
    ['another partner', { packType: 'other:pokemon_25' }],
    ['another buyer', { buyer: { ...buyer, address: 'other' } }],
    ['a missing original memo', { external_id: null }],
    [
      'a missing payment signature',
      { purchase: { ...payment, transactionId: '' } },
    ],
    [
      'a settled refund',
      { status: 'refunded', refund: { ...payment, recipient: buyer } },
    ],
  ])('rejects %s', (_reason, overrides) => {
    const indexed = { ...pack, ...overrides };

    expect(isRecentPartnerPurchase(indexed, buyer.address, now)).toBe(false);
  });

  it('excludes purchases outside the requested three-hour history window', () => {
    const afterDeadline = now + INDEXED_PURCHASE_LOOKBACK + 1;

    expect(isRecentPartnerPurchase(pack, buyer.address, afterDeadline)).toBe(
      false,
    );
  });
});
