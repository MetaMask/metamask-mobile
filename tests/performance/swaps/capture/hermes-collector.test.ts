import {
  buildDrainDiagnosticsExpression,
  buildInstallDiagnosticsExpression,
  extractCdpEvaluationValue,
  parseRuntimeCapture,
} from './hermes-collector';

describe('Swaps performance Hermes collector', () => {
  const quoteCapture = {
    enabled: false,
    startedAt: 100,
    renders: {},
    console: [],
    network: [
      {
        timestamp: 100,
        method: 'GET',
        host: 'bridge.test',
        path: '/getQuoteStream',
        quoteStream: { matchesScenarioRequest: false },
      },
    ],
  };

  it('builds a sanitized bounded collector', () => {
    const expression = buildInstallDiagnosticsExpression();

    expect(expression).toContain('__SWAPS_PERF_ANALYSIS__');
    expect(expression).toContain("return ':id'");
    expect(expression).toContain('capture.network.length>1000');
    expect(expression).not.toContain('headers:');
  });

  it('builds a drain expression that disables the collector', () => {
    const drain = buildDrainDiagnosticsExpression();

    expect(drain).toContain('capture.enabled=false');
  });

  it('extracts a nested Hermes evaluation value', () => {
    const output = {
      method: 'Runtime.evaluate',
      result: { result: { result: { type: 'string', value: '{"ok":true}' } } },
    };

    const result = extractCdpEvaluationValue(output);

    expect(result).toBe('{"ok":true}');
  });

  it('parses current captures and ignores legacy markers', () => {
    const capture = {
      enabled: false,
      startedAt: 100,
      renders: { BridgeView: { count: 1, timestamps: [110] } },
      network: [
        {
          timestamp: 120,
          method: 'GET',
          host: 'example.test',
          path: '/quote',
        },
      ],
      console: [{ timestamp: 130, level: 'warn', message: 'warning' }],
    };

    const result = parseRuntimeCapture(capture);

    expect(result).toEqual(capture);
    expect(
      parseRuntimeCapture({
        ...capture,
        markers: [{ name: 'scenario:start', timestamp: 100 }],
      }),
    ).toEqual(capture);
  });

  it('rejects a runtime capture without required buffers', () => {
    const value = { enabled: true, startedAt: 100 };

    const result = parseRuntimeCapture(value);

    expect(result).toBeNull();
  });

  it('accepts a failed quote stream entry without response milestones', () => {
    expect(parseRuntimeCapture(quoteCapture)).toEqual(quoteCapture);
  });

  it.each([
    null,
    {},
    { matchesScenarioRequest: 'true' },
    { matchesScenarioRequest: true, headersAt: '100' },
    { matchesScenarioRequest: true, firstQuoteAt: '100' },
  ])('rejects malformed quote stream milestones (%j)', (quoteStream) => {
    const network = [{ ...quoteCapture.network[0], quoteStream }];

    expect(parseRuntimeCapture({ ...quoteCapture, network })).toBeNull();
  });
});
