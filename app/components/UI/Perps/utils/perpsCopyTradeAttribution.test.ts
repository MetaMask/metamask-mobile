import {
  buildPerpsCopyTradeAttribution,
  clearPendingPerpsCopyTradeAttribution,
  enrichPerpsTradeTransactionProperties,
  setPendingPerpsCopyTradeAttribution,
} from './perpsCopyTradeAttribution';

describe('perpsCopyTradeAttribution', () => {
  afterEach(() => {
    clearPendingPerpsCopyTradeAttribution('BTC');
    clearPendingPerpsCopyTradeAttribution('ETH');
  });

  describe('buildPerpsCopyTradeAttribution', () => {
    it('returns undefined for non-copy trades', () => {
      expect(buildPerpsCopyTradeAttribution({})).toBeUndefined();
      expect(
        buildPerpsCopyTradeAttribution({ isCopyTrade: false }),
      ).toBeUndefined();
    });

    it('returns is_copy_trade when isCopyTrade is true without origin', () => {
      expect(buildPerpsCopyTradeAttribution({ isCopyTrade: true })).toEqual({
        is_copy_trade: true,
      });
    });

    it('includes post_id and author_trader_id when copyTradeOrigin is present', () => {
      expect(
        buildPerpsCopyTradeAttribution({
          copyTradeOrigin: { commentId: 'post-1', authorId: 'trader-1' },
        }),
      ).toEqual({
        is_copy_trade: true,
        post_id: 'post-1',
        author_trader_id: 'trader-1',
      });
    });
  });

  describe('enrichPerpsTradeTransactionProperties', () => {
    it('returns original properties when no pending attribution exists', () => {
      const props = { asset: 'BTC', status: 'executed' };
      expect(enrichPerpsTradeTransactionProperties(props)).toBe(props);
    });

    it('merges pending copy-trade attribution for the matching asset', () => {
      setPendingPerpsCopyTradeAttribution('BTC', {
        is_copy_trade: true,
        post_id: 'post-1',
        author_trader_id: 'trader-1',
      });

      expect(
        enrichPerpsTradeTransactionProperties({
          asset: 'BTC',
          status: 'executed',
        }),
      ).toEqual({
        asset: 'BTC',
        status: 'executed',
        is_copy_trade: true,
        post_id: 'post-1',
        author_trader_id: 'trader-1',
      });

      expect(
        enrichPerpsTradeTransactionProperties({
          asset: 'ETH',
          status: 'executed',
        }),
      ).toEqual({
        asset: 'ETH',
        status: 'executed',
      });
    });

    it('stops enriching after attribution is cleared', () => {
      setPendingPerpsCopyTradeAttribution('BTC', {
        is_copy_trade: true,
        post_id: 'post-1',
      });
      clearPendingPerpsCopyTradeAttribution('BTC');

      expect(
        enrichPerpsTradeTransactionProperties({
          asset: 'BTC',
          status: 'executed',
        }),
      ).toEqual({
        asset: 'BTC',
        status: 'executed',
      });
    });
  });
});
