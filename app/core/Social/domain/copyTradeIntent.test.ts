import { buildCopyTradeIntentOptions } from './copyTradeIntent';

describe('buildCopyTradeIntentOptions', () => {
  it.each([
    { product: 'swaps', quoteId: 'quote-1' },
    { product: 'perps', oid: 'order-1' },
  ] as const)('sends only the wire fields for $product', (execution) => {
    const origin = { commentId: 'comment-1', asset: 'BTC', authorId: 'author' };
    const caip10 = 'eip155:1:0xabc';

    const intent = buildCopyTradeIntentOptions({ origin, caip10, execution });

    expect(intent).toStrictEqual({
      origin: { kind: 'comment', id: origin.commentId },
      copierAccount: { caip10 },
      execution,
    });
  });
});
