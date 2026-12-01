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

  describe('AVATAR_MARKER_PRESSED', () => {
    it('parses a non-empty list of string ids', () => {
      expect(
        parseWebViewMessage({
          type: 'AVATAR_MARKER_PRESSED',
          payload: { ids: ['p1:t1', 'p2:t1'] },
        }),
      ).toEqual({
        type: 'AVATAR_MARKER_PRESSED',
        payload: { ids: ['p1:t1', 'p2:t1'] },
      });
    });

    it.each([
      ['missing ids', {}],
      ['empty ids', { ids: [] }],
      ['non-array ids', { ids: 'p1:t1' }],
      ['a non-string id', { ids: ['p1:t1', 42] }],
      ['an empty-string id', { ids: [''] }],
    ])('returns null for %s', (_label, payload) => {
      expect(
        parseWebViewMessage({ type: 'AVATAR_MARKER_PRESSED', payload }),
      ).toBeNull();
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
});
