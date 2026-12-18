import type { CopyTradeIntentResponse } from '../client/types';
import { createAuthorComment } from './positions';
import { createProfileSummary } from './profiles';

export const createCopyTradeIntentResponse = (
  overrides: Partial<CopyTradeIntentResponse> = {},
): CopyTradeIntentResponse => ({
  id: '50000000-0000-4000-8000-000000000001',
  origin: { kind: 'comment', id: createAuthorComment().uid },
  copierAccount: {
    profileId: '10000000-0000-4000-8000-000000000002',
    caip10: `eip155:8453:0x${'ba'.repeat(20)}`,
  },
  sourceAccount: {
    profileId: createProfileSummary().profileId,
    caip10: `eip155:8453:0x${'bc'.repeat(20)}`,
  },
  execution: { product: 'swaps', quoteId: 'paper-fold-quote-1' },
  payoutEligibility: { status: 'payable', reason: 'comment_source' },
  createdAt: '2025-01-02T12:03:00.000Z',
  ...overrides,
});
