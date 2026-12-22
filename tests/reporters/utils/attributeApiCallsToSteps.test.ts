import type { MetricStep, NetworkLogEntry } from '../types';
import {
  AFTER_MAX_MS,
  attributeApiCallsToSteps,
  getAttributionWindows,
  type AttributionWindow,
  getTestWindow,
  networkLogOverlapsSteps,
  PRE_ROLL_MS,
  summarizeApiCallsByStep,
  TEST_WINDOW_TOLERANCE_MS,
  UNATTRIBUTED_STEP,
} from './attributeApiCallsToSteps';

const step = (
  name: string,
  startedAt: number,
  endedAt: number,
): MetricStep => ({
  name,
  duration: endedAt - startedAt,
  baseThreshold: null,
  threshold: null,
  startedAt,
  endedAt,
});

const windowOf = (
  name: string,
  startedAt: number,
  endedAt: number,
  source: AttributionWindow['source'],
): AttributionWindow => ({ name, startedAt, endedAt, source });

const call = (
  startedAt: number | undefined,
  url = 'https://api.example.com/a',
  status = 200,
): NetworkLogEntry => ({ method: 'GET', url, status, startedAt });

describe('attributeApiCallsToSteps', () => {
  it('assigns calls to the step window that contains their start time (inclusive)', () => {
    const { steps, attribution } = attributeApiCallsToSteps(
      [call(1_000), call(1_500), call(2_000), call(2_500, undefined, 500)],
      [step('open TDP', 1_000, 2_000), step('tap Add Funds', 2_200, 3_000)],
    );

    expect(steps).toEqual([
      expect.objectContaining({ step: 'open TDP', total: 3, failed: 0 }),
      expect.objectContaining({ step: 'tap Add Funds', total: 1, failed: 1 }),
    ]);
    expect(attribution).toMatchObject({
      status: 'ok',
      attributed: 4,
      unattributed: 0,
    });
  });

  it('puts calls outside every step, or without a timestamp, in unattributed', () => {
    const { steps, attribution } = attributeApiCallsToSteps(
      [call(1_500), call(20_000), call(undefined)],
      [step('open TDP', 1_000, 2_000)],
    );

    expect(steps.map(({ step: name, total }) => [name, total])).toEqual([
      ['open TDP', 1],
      [UNATTRIBUTED_STEP, 2],
    ]);
    expect(attribution).toMatchObject({
      attributed: 1,
      unattributed: 2,
      missingTimestamp: 1,
    });
  });

  describe('pre-roll and after phases', () => {
    const phaseTotals = (
      calls: NetworkLogEntry[],
      steps: MetricStep[],
    ): Record<string, number> =>
      Object.fromEntries(
        attributeApiCallsToSteps(calls, steps).steps.map((summary) => [
          `${summary.step}:${summary.phase}`,
          summary.total,
        ]),
      );

    it('counts calls up to the pre-roll before a step start as during', () => {
      const steps = [step('tap Add Funds', 10_000, 11_000)];

      expect(
        phaseTotals(
          [call(10_000 - PRE_ROLL_MS), call(10_000 - PRE_ROLL_MS - 1)],
          steps,
        ),
      ).toEqual({ 'tap Add Funds:during': 1, 'unattributed:none': 1 });
    });

    it('keeps calls after a step end in a separate after bucket, capped at AFTER_MAX_MS', () => {
      const steps = [step('tap Add Funds', 10_000, 11_000)];

      expect(
        phaseTotals(
          [
            call(11_001),
            call(11_000 + AFTER_MAX_MS),
            call(11_000 + AFTER_MAX_MS + 1),
          ],
          steps,
        ),
      ).toEqual({ 'tap Add Funds:after': 2, 'unattributed:none': 1 });
    });

    it('resolves during > pre-roll > after without double counting', () => {
      const steps = [step('A', 1_000, 2_000), step('B', 3_000, 4_000)];
      const calls = [
        call(1_500), // A during
        call(2_100), // A after (B pre-roll starts at 2_250)
        call(2_300), // B pre-roll beats A after
        call(3_500), // B during
        call(4_500), // B after
      ];

      const totals = phaseTotals(calls, steps);

      expect(totals).toEqual({
        'A:during': 1,
        'B:during': 2,
        'A:after': 1,
        'B:after': 1,
      });
      expect(Object.values(totals).reduce((sum, n) => sum + n, 0)).toBe(
        calls.length,
      );
    });

    it('lets an enclosing step own its inner step after phase', () => {
      const steps = [step('outer', 0, 10_000), step('inner', 4_000, 5_000)];

      expect(phaseTotals([call(5_500)], steps)).toEqual({
        'outer:during': 1,
      });
    });

    it('gives an after call to the most recently ended step, independent of order', () => {
      const first = step('first', 1_000, 2_000);
      const second = step('second', 1_500, 2_500);

      for (const ordered of [
        [first, second],
        [second, first],
      ]) {
        expect(phaseTotals([call(3_000)], ordered)).toEqual({
          'second:after': 1,
        });
      }
    });

    it('counts after-only calls as attributed', () => {
      const { attribution } = attributeApiCallsToSteps(
        [call(11_500)],
        [step('tap', 10_000, 11_000)],
      );

      expect(attribution).toMatchObject({ status: 'ok', attributed: 1 });
    });
  });

  describe('network-only and phase windows', () => {
    const totals = (
      calls: NetworkLogEntry[],
      windows: AttributionWindow[],
    ): Record<string, number> =>
      Object.fromEntries(
        attributeApiCallsToSteps(calls, windows).steps.map((summary) => [
          `${summary.step}:${summary.source}:${summary.phase}`,
          summary.total,
        ]),
      );

    it('attributes calls inside a network-only window and reports its source', () => {
      expect(
        totals(
          [call(1_500)],
          [windowOf('Type amount → Quote shown', 1_000, 2_000, 'network_only')],
        ),
      ).toEqual({ 'Type amount → Quote shown:network_only:during': 1 });
    });

    it('lets a specific step beat the broad phase containing it', () => {
      const windows = [
        windowOf('phase:test_body', 0, 30_000, 'phase'),
        windowOf('tap Add Funds', 4_000, 5_000, 'timed'),
      ];

      expect(totals([call(4_500), call(20_000)], windows)).toEqual({
        'tap Add Funds:timed:during': 1,
        'phase:test_body:phase:during': 1,
      });
    });

    it('lets a shorter phase beat the step it sits in (shortest window wins)', () => {
      const windows = [
        windowOf('tap Add Funds', 4_000, 8_000, 'timed'),
        windowOf('phase:interrupting_screens_recovery', 5_000, 5_500, 'phase'),
      ];

      expect(totals([call(5_200), call(6_000)], windows)).toEqual({
        'phase:interrupting_screens_recovery:phase:during': 1,
        'tap Add Funds:timed:during': 1,
      });
    });

    it('lets list order decide exact ties, so timed steps win over network-only windows', () => {
      const windows = [
        windowOf('w', 1_000, 2_000, 'timed'),
        windowOf('w', 1_000, 2_000, 'network_only'),
      ];

      expect(totals([call(1_500)], windows)).toEqual({
        'w:timed:during': 1,
      });
    });

    it('keeps step pre-roll and after calls out of the enclosing phase', () => {
      const windows = [
        windowOf('phase:test_body', 0, 20_000, 'phase'),
        windowOf('tap', 10_000, 11_000, 'timed'),
      ];

      expect(
        totals(
          [
            call(10_000 - PRE_ROLL_MS / 2),
            call(11_000 + 1_000),
            call(11_000 + AFTER_MAX_MS + 1),
          ],
          windows,
        ),
      ).toEqual({
        'tap:timed:during': 1,
        'tap:timed:after': 1,
        'phase:test_body:phase:during': 1,
      });
    });

    it('gives phases no pre-roll or after', () => {
      expect(
        totals(
          [call(900), call(2_100)],
          [windowOf('phase:login', 1_000, 2_000, 'phase')],
        ),
      ).toEqual({ 'unattributed:none:none': 2 });
    });

    it('does not double count with all sources present', () => {
      const windows = [
        windowOf('phase:test_body', 0, 30_000, 'phase'),
        windowOf('tap', 4_000, 5_000, 'timed'),
        windowOf('quote window', 3_000, 6_000, 'network_only'),
      ];
      const calls = [
        call(100),
        call(3_500),
        call(4_500),
        call(5_500),
        call(20_000),
      ];

      const result = totals(calls, windows);

      expect(Object.values(result).reduce((sum, n) => sum + n, 0)).toBe(
        calls.length,
      );
      expect(result).toEqual({
        'tap:timed:during': 1,
        'quote window:network_only:during': 2,
        'phase:test_body:phase:during': 2,
      });
    });
  });

  describe('getAttributionWindows', () => {
    it('orders timed steps, network-only windows, then phase windows with sources', () => {
      expect(
        getAttributionWindows({
          steps: [step('s', 1, 2)],
          networkWindows: [{ name: 'n', startedAt: 3, endedAt: 4 }],
          phaseWindows: [{ name: 'phase:p', startedAt: 5, endedAt: 6 }],
        }).map(({ name, source }) => [name, source]),
      ).toEqual([
        ['s', 'timed'],
        ['n', 'network_only'],
        ['phase:p', 'phase'],
      ]);
    });

    it('keeps measured startedAt for attributeFromTestStart steps', () => {
      const launch = {
        ...step('App launch → Onboarding screen', 32_254, 33_596),
        attributeFromTestStart: true,
      };

      expect(getAttributionWindows({ steps: [launch] })).toEqual([
        expect.objectContaining({
          name: 'App launch → Onboarding screen',
          startedAt: 32_254,
          endedAt: 33_596,
          attributeFromTestStart: true,
          source: 'timed',
        }),
      ]);
    });
  });

  it('picks the shortest window for overlapping timers regardless of order', () => {
    const outer = step('whole flow', 0, 10_000);
    const inner = step('tap Add Funds', 4_000, 5_000);
    const calls = [call(4_500), call(8_000)];

    for (const ordered of [
      [outer, inner],
      [inner, outer],
    ]) {
      const { steps } = attributeApiCallsToSteps(calls, ordered);
      expect(
        Object.fromEntries(steps.map(({ step: name, total }) => [name, total])),
      ).toEqual({ 'tap Add Funds': 1, 'whole flow': 1 });
    }
  });

  it('breaks equal-length ties by latest start', () => {
    const { steps } = attributeApiCallsToSteps(
      [call(1_500)],
      [step('earlier', 1_000, 2_000), step('later', 1_500, 2_500)],
    );

    expect(steps).toEqual([expect.objectContaining({ step: 'later' })]);
  });

  it('caps top endpoints per step', () => {
    const calls = Array.from({ length: 15 }, (_, index) =>
      call(1_500, `https://api.example.com/e${index}`),
    );

    const { steps } = attributeApiCallsToSteps(
      calls,
      [step('open TDP', 1_000, 2_000)],
      null,
      10,
    );

    expect(steps[0].total).toBe(15);
    expect(steps[0].topEndpoints).toHaveLength(10);
  });

  it('is unavailable without step windows or request timestamps', () => {
    expect(
      attributeApiCallsToSteps([call(1_000)], [{ name: 'running' }]),
    ).toEqual({
      steps: [],
      attribution: expect.objectContaining({ status: 'unavailable' }),
    });
    expect(
      attributeApiCallsToSteps([call(undefined)], [step('s', 0, 1)]).attribution
        .status,
    ).toBe('unavailable');
  });

  describe('clock skew', () => {
    const steps = [step('s', 100_000, 110_000)];
    const testWin = { start: 40_000, end: 130_000 };
    const many = (count: number, time: number) =>
      Array.from({ length: count }, () => call(time));

    it('flags skewed when many calls fall outside the real test window', () => {
      const late = testWin.end + TEST_WINDOW_TOLERANCE_MS + 60_000;
      const calls = [...many(6, late), ...many(6, 105_000)];

      const { attribution } = attributeApiCallsToSteps(calls, steps, testWin);

      expect(attribution).toMatchObject({
        status: 'skewed',
        outsideTestWindow: 6,
      });
      expect(attribution.reason).toContain('outside the test window');
    });

    it('does not flag unattributed calls inside the test window (launch, login)', () => {
      const calls = [...many(416, 50_000), ...many(68, 105_000)];

      expect(
        attributeApiCallsToSteps(calls, steps, testWin).attribution,
      ).toMatchObject({
        status: 'ok',
        outsideTestWindow: 0,
        unattributed: 416,
      });
    });

    it('allows HAR start before and teardown after the test within the tolerance', () => {
      const calls = [
        ...many(5, testWin.start - TEST_WINDOW_TOLERANCE_MS),
        ...many(5, testWin.end + TEST_WINDOW_TOLERANCE_MS),
        ...many(5, 105_000),
      ];

      expect(
        attributeApiCallsToSteps(calls, steps, testWin).attribution.status,
      ).toBe('ok');
    });

    it('never flags outside-window skew without a real test window', () => {
      expect(
        attributeApiCallsToSteps(
          [...many(20, 50_000), call(105_000)],
          steps,
          null,
        ).attribution,
      ).toMatchObject({ status: 'ok', outsideTestWindow: 0 });
    });

    it('does not judge the outside-window share on very few calls', () => {
      expect(
        attributeApiCallsToSteps([call(1_000_000)], steps, testWin).attribution
          .status,
      ).toBe('no_overlap');
      expect(
        attributeApiCallsToSteps(
          [call(1_000_000), call(105_000)],
          steps,
          testWin,
        ).attribution.status,
      ).toBe('ok');
    });

    it('reports no_overlap when the HAR ends before the first step', () => {
      const { attribution } = attributeApiCallsToSteps(
        [call(10_000), call(20_000)],
        steps,
        testWin,
      );

      expect(attribution).toMatchObject({
        status: 'no_overlap',
        attributed: 0,
      });
    });

    it('uses the request duration when checking HAR / step overlap', () => {
      const slow = { ...call(99_000), time: 5_000 };

      expect(
        attributeApiCallsToSteps([slow], steps, testWin).attribution.status,
      ).toBe('ok');
    });

    it('stays ok when steps are quiet but the HAR spans them', () => {
      const calls = [call(50_000), call(120_000)];

      expect(
        attributeApiCallsToSteps(calls, steps, testWin).attribution,
      ).toMatchObject({ status: 'ok', attributed: 0 });
    });
  });
});

describe('networkLogOverlapsSteps', () => {
  const steps = [step('s', 100_000, 110_000)];

  it('is true when the HAR timespan intersects the steps', () => {
    expect(networkLogOverlapsSteps([call(50_000), call(105_000)], steps)).toBe(
      true,
    );
  });

  it('is false for a HAR entirely before the steps or without data', () => {
    expect(networkLogOverlapsSteps([call(10_000)], steps)).toBe(false);
    expect(networkLogOverlapsSteps([], steps)).toBe(false);
    expect(networkLogOverlapsSteps(null, steps)).toBe(false);
    expect(networkLogOverlapsSteps([call(105_000)], undefined)).toBe(false);
  });
});

describe('getTestWindow', () => {
  it('uses the recorded test start and end', () => {
    expect(getTestWindow({ testStartedAt: 1_000, testEndedAt: 5_000 })).toEqual(
      { start: 1_000, end: 5_000 },
    );
  });

  it('returns null when either bound is missing or invalid', () => {
    expect(getTestWindow({ testStartedAt: 1_000 })).toBeNull();
    expect(getTestWindow({ testEndedAt: 5_000 })).toBeNull();
    expect(
      getTestWindow({ testStartedAt: Number.NaN, testEndedAt: 5_000 }),
    ).toBeNull();
  });
});

describe('summarizeApiCallsByStep', () => {
  it('adds steps and attribution to a captured summary', () => {
    const summary = summarizeApiCallsByStep({
      apiCalls: [call(1_500)],
      steps: [step('open TDP', 1_000, 2_000)],
      testStartedAt: 0,
      testEndedAt: 3_000,
    });

    expect(summary).toMatchObject({
      status: 'captured',
      total: 1,
      steps: [{ step: 'open TDP', total: 1 }],
      stepAttribution: { status: 'ok' },
    });
  });

  it('separates pre-test, test window, and teardown and scopes target totals to the test window', () => {
    const calls = [
      call(5_000, 'https://price.api.cx.metamask.io/pre-1'),
      call(9_999, 'https://price.api.cx.metamask.io/pre-2'),
      call(12_000, 'https://price.api.cx.metamask.io/in-step'),
      call(19_000, 'https://price.api.cx.metamask.io/in-test-unattributed'),
      call(20_001, 'https://price.api.cx.metamask.io/teardown'),
    ];
    const summary = summarizeApiCallsByStep({
      apiCalls: calls,
      steps: [step('open TDP', 11_000, 13_000)],
      testStartedAt: 10_000,
      testEndedAt: 20_000,
    });

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    // Target totals reflect only the 2 test-window calls, not pre-test or teardown.
    expect(summary.total).toBe(2);
    expect(summary.lifecycle).toEqual({
      preTest: 2,
      test: 2,
      teardown: 1,
      missingTimestamp: 0,
      sessionTotal: 5,
    });
    expect(
      summary.steps?.map(({ step: name, source, total }) => [
        name,
        source,
        total,
      ]),
    ).toEqual([
      ['pre_test', 'lifecycle', 2],
      ['open TDP', 'timed', 1],
      ['unattributed', 'none', 1],
      ['teardown', 'lifecycle', 1],
    ]);
    expect(summary.stepAttribution).toMatchObject({
      attributed: 1,
      unattributed: 1,
    });
  });

  it('records every endpoint of every step without a 10-endpoint cap', () => {
    const calls = Array.from({ length: 15 }, (_, index) =>
      call(1_500, `https://price.api.cx.metamask.io/e${index}`),
    );
    const summary = summarizeApiCallsByStep({
      apiCalls: calls,
      steps: [step('open TDP', 1_000, 2_000)],
      testStartedAt: 0,
      testEndedAt: 3_000,
    });

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }
    expect(summary.topEndpoints).toHaveLength(15);
    expect(summary.steps?.[0].topEndpoints).toHaveLength(15);
    expect(
      summary.steps?.[0].topEndpoints.reduce((sum, ep) => sum + ep.count, 0),
    ).toBe(summary.steps?.[0].total);
  });

  it('passes through capture errors and missing captures', () => {
    expect(
      summarizeApiCallsByStep({ apiCalls: null, apiCallsError: 'boom' }),
    ).toEqual({ status: 'error', error: 'boom' });
    expect(summarizeApiCallsByStep({ apiCalls: null })).toBeNull();
  });

  it('attributes cold-start launch calls fired during driver setup when attributeFromTestStart is set', () => {
    // Reproduces "Measure Cold Start To Onboarding Screen": the app boots
    // during Appium session creation (t=+23s..+30s) before the test body
    // starts `App launch → Onboarding screen` (t=+32.3s..+33.6s).
    const testStartedAt = 1_797_510_561_177;
    const testEndedAt = testStartedAt + 61_837;
    const launchStep: MetricStep = {
      ...step(
        'App launch → Onboarding screen',
        testStartedAt + 32_254,
        testStartedAt + 33_596,
      ),
      duration: 534,
      attributeFromTestStart: true,
    };
    const ttcStep: MetricStep = step(
      'Onboarding landing TTC',
      testStartedAt + 34_406,
      testStartedAt + 34_544,
    );

    const calls: NetworkLogEntry[] = [
      call(testStartedAt - 1_000, 'https://price.api.cx.metamask.io/pre-test'),
      call(
        testStartedAt + 23_323,
        'https://phishing-detection.api.cx.metamask.io/v1/stalelist',
      ),
      call(
        testStartedAt + 24_965,
        'https://client-config.api.cx.metamask.io/v1/flags',
      ),
      call(
        testStartedAt + 29_807,
        'https://on-ramp-cache.api.cx.metamask.io/v2/regions/se/providers',
      ),
      call(
        testStartedAt + 34_450,
        'https://tokens.api.cx.metamask.io/v3/assets',
      ),
      call(testStartedAt + 51_619, 'https://api2.branch.io/v1/open'),
    ];

    const summary = summarizeApiCallsByStep({
      apiCalls: calls,
      steps: [launchStep, ttcStep],
      testStartedAt,
      testEndedAt,
    });

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }

    expect(
      summary.steps?.map(({ step: name, source, phase, total }) => [
        name,
        source,
        phase,
        total,
      ]),
    ).toEqual([
      ['pre_test', 'lifecycle', 'none', 1],
      ['App launch → Onboarding screen', 'timed', 'during', 3],
      ['Onboarding landing TTC', 'timed', 'during', 1],
      ['unattributed', 'none', 'none', 1],
    ]);
    expect(summary.stepAttribution).toMatchObject({
      status: 'ok',
      attributed: 4,
      unattributed: 1,
    });
    // Measured step duration is untouched by attribution window extension.
    expect(launchStep.duration).toBe(534);
  });

  it('does not extend attribution to testStartedAt when attributeFromTestStart is not set', () => {
    const testStartedAt = 10_000;
    const summary = summarizeApiCallsByStep({
      apiCalls: [call(testStartedAt + 5_000)],
      steps: [
        step('Regular step', testStartedAt + 20_000, testStartedAt + 21_000),
      ],
      testStartedAt,
      testEndedAt: testStartedAt + 30_000,
    });

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }

    expect(
      summary.steps?.map(({ step: name, source, total }) => [
        name,
        source,
        total,
      ]),
    ).toEqual([['unattributed', 'none', 1]]);
  });

  // Bugbot: extending startedAt to testStartedAt for ownership length made
  // phase:test_body (shorter than the extended timed window) steal calls from
  // the timed step. phase:test_body is shorter than [0, 33596] but longer than
  // the measured timed interval [32254, 33596].
  it.each([
    ['pre-measure setup', 'App launch → Onboarding screen', 'timed', 25_000],
    [
      'setup overlapping phase:test_body',
      'App launch → Onboarding screen',
      'timed',
      31_000,
    ],
    [
      'original measure interval',
      'App launch → Onboarding screen',
      'timed',
      32_800,
    ],
    [
      'post-measure still in phase:test_body',
      'phase:test_body',
      'phase',
      40_000,
    ],
  ] as const)(
    'attributeFromTestStart timed step vs shorter phase:test_body: %s → %s (%s)',
    (_label, expectedStep, expectedSource, callOffset) => {
      const testStartedAt = 0;
      const launchStep: MetricStep = {
        ...step(
          'App launch → Onboarding screen',
          testStartedAt + 32_254,
          testStartedAt + 33_596,
        ),
        attributeFromTestStart: true,
      };

      const summary = summarizeApiCallsByStep({
        apiCalls: [call(testStartedAt + callOffset)],
        steps: [launchStep],
        phaseWindows: [
          {
            name: 'phase:test_body',
            startedAt: testStartedAt + 30_000,
            endedAt: testStartedAt + 55_000,
          },
        ],
        testStartedAt,
        testEndedAt: testStartedAt + 60_000,
      });

      if (summary?.status !== 'captured') {
        throw new Error('Expected a captured summary');
      }

      expect(summary.steps).toEqual([
        expect.objectContaining({
          step: expectedStep,
          source: expectedSource,
          phase: 'during',
          total: 1,
        }),
      ]);
    },
  );

  it('still lets a nested interrupting phase beat an attributeFromTestStart timed step', () => {
    const testStartedAt = 0;
    const launchStep: MetricStep = {
      ...step('App launch → Onboarding screen', 32_000, 40_000),
      attributeFromTestStart: true,
    };

    const summary = summarizeApiCallsByStep({
      apiCalls: [call(25_000), call(35_200), call(36_000)],
      steps: [launchStep],
      phaseWindows: [
        {
          name: 'phase:interrupting_screens_recovery',
          startedAt: 35_000,
          endedAt: 35_500,
        },
      ],
      testStartedAt,
      testEndedAt: 60_000,
    });

    if (summary?.status !== 'captured') {
      throw new Error('Expected a captured summary');
    }

    expect(
      summary.steps?.map(({ step: name, source, total }) => [
        name,
        source,
        total,
      ]),
    ).toEqual([
      ['App launch → Onboarding screen', 'timed', 2],
      ['phase:interrupting_screens_recovery', 'phase', 1],
    ]);
  });
});
