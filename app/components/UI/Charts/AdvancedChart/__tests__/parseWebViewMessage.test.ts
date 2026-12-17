import { parseWebViewMessage } from '../AdvancedChart.types';

describe('parseWebViewMessage', () => {
  it('returns null for non-object input', () => {
    expect(parseWebViewMessage(null)).toBeNull();
    expect(parseWebViewMessage('nope')).toBeNull();
  });

  it('parses CHART_READY', () => {
    expect(parseWebViewMessage({ type: 'CHART_READY' })).toEqual({
      type: 'CHART_READY',
    });
  });

  describe('CHART_LAYOUT_SETTLED', () => {
    it('parses the visible bars range', () => {
      expect(
        parseWebViewMessage({
          type: 'CHART_LAYOUT_SETTLED',
          payload: { visibleFromMs: 1000, visibleToMs: 2000 },
        }),
      ).toEqual({
        type: 'CHART_LAYOUT_SETTLED',
        payload: { visibleFromMs: 1000, visibleToMs: 2000 },
      });
    });

    it.each([
      [undefined],
      [{}],
      [{ visibleFromMs: 'a', visibleToMs: Number.NaN }],
    ])('returns an empty payload for %p', (payload) => {
      expect(
        parseWebViewMessage({ type: 'CHART_LAYOUT_SETTLED', payload }),
      ).toEqual({ type: 'CHART_LAYOUT_SETTLED', payload: {} });
    });
  });

  describe('AVATAR_MARKER_PRESSED', () => {
    it('parses a non-empty list of string ids', () => {
      expect(
        parseWebViewMessage({
          type: 'AVATAR_MARKER_PRESSED',
          payload: { ids: ['a', 'b'] },
        }),
      ).toEqual({
        type: 'AVATAR_MARKER_PRESSED',
        payload: { ids: ['a', 'b'] },
      });
    });

    it.each([[[]], [['a', 2]], [['']], ['a'], [undefined]])(
      'returns null for invalid ids %p',
      (ids) => {
        expect(
          parseWebViewMessage({
            type: 'AVATAR_MARKER_PRESSED',
            payload: { ids },
          }),
        ).toBeNull();
      },
    );
  });

  it('parses VISIBLE_CANDLE_COUNT_CHANGED', () => {
    expect(
      parseWebViewMessage({
        type: 'VISIBLE_CANDLE_COUNT_CHANGED',
        payload: { candleCount: 80 },
      }),
    ).toEqual({
      type: 'VISIBLE_CANDLE_COUNT_CHANGED',
      payload: { candleCount: 80 },
    });
  });

  it('parses CHART_INTERACTED zoom with candleCount', () => {
    expect(
      parseWebViewMessage({
        type: 'CHART_INTERACTED',
        payload: { interaction_type: 'zoom', candleCount: 80 },
      }),
    ).toEqual({
      type: 'CHART_INTERACTED',
      payload: { interaction_type: 'zoom', candleCount: 80 },
    });
  });

  it('omits candleCount from CHART_INTERACTED when it is not a finite number', () => {
    expect(
      parseWebViewMessage({
        type: 'CHART_INTERACTED',
        payload: { interaction_type: 'pan', candleCount: 'nope' },
      }),
    ).toEqual({
      type: 'CHART_INTERACTED',
      payload: { interaction_type: 'pan' },
    });
  });

  describe('FETCH_OLDER_BARS_REQUEST', () => {
    const validPayload = {
      requestId: 'req-1',
      seriesGeneration: 3,
      symbol: 'BTC',
      resolution: '60',
      fromSec: 1700000000,
      toSec: 1700003600,
      oldestLoadedTimeMs: 1700000000000,
    };

    it('parses a fully-populated request (regression: getOptionalNumber must exist)', () => {
      const result = parseWebViewMessage({
        type: 'FETCH_OLDER_BARS_REQUEST',
        payload: validPayload,
      });
      expect(result).toEqual({
        type: 'FETCH_OLDER_BARS_REQUEST',
        payload: validPayload,
      });
    });

    it('includes countBack only when it is a finite number', () => {
      const withCountBack = parseWebViewMessage({
        type: 'FETCH_OLDER_BARS_REQUEST',
        payload: { ...validPayload, countBack: 500 },
      });
      expect(withCountBack).toMatchObject({
        payload: { countBack: 500 },
      });
    });

    it('returns null when a required numeric field is missing', () => {
      const { fromSec: _omitted, ...missingFromSec } = validPayload;
      expect(
        parseWebViewMessage({
          type: 'FETCH_OLDER_BARS_REQUEST',
          payload: missingFromSec,
        }),
      ).toBeNull();
    });

    it('returns null when requestId is absent', () => {
      const { requestId: _omitted, ...missingRequestId } = validPayload;
      expect(
        parseWebViewMessage({
          type: 'FETCH_OLDER_BARS_REQUEST',
          payload: missingRequestId,
        }),
      ).toBeNull();
    });
  });

  describe('FETCH_OHLCV_PAGE_REQUEST', () => {
    it('parses the request id and URL', () => {
      const payload = {
        requestId: 'ohlcv-1',
        url: 'https://price.api.cx.metamask.io/v3/ohlcv-chart/a',
      };

      expect(
        parseWebViewMessage({ type: 'FETCH_OHLCV_PAGE_REQUEST', payload }),
      ).toEqual({ type: 'FETCH_OHLCV_PAGE_REQUEST', payload });
    });

    it('returns null when the URL is missing', () => {
      expect(
        parseWebViewMessage({
          type: 'FETCH_OHLCV_PAGE_REQUEST',
          payload: { requestId: 'ohlcv-1' },
        }),
      ).toBeNull();
    });
  });
});
