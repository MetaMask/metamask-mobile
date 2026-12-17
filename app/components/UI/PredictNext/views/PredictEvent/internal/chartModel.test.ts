import {
  applyChartScrub,
  createChartModel,
  getScrubTimeLabelPosition,
  getScaledChartLayout,
  normalizeChartSeries,
  sampleAtTime,
  thinChartPoints,
} from './chartModel';

describe('normalizeChartSeries', () => {
  it('sorts points and keeps the last observation for duplicate timestamps', () => {
    const data = [
      { time: 300, value: 0.3 },
      { time: 100, value: 0.1 },
      { time: 200, value: 0.2 },
      { time: 200, value: 0.25 },
    ];

    const result = normalizeChartSeries([
      {
        id: 'yes',
        label: 'Yes',
        color: 'blue',
        data,
      },
    ]);

    expect(result[0].data).toEqual([
      { time: 100, value: 0.1 },
      { time: 200, value: 0.25 },
      { time: 300, value: 0.3 },
    ]);
    expect(data[0].time).toBe(300);
  });
});

describe('sampleAtTime', () => {
  const data = [
    { time: 100, value: 0.1 },
    { time: 200, value: 0.2 },
    { time: 300, value: 0.3 },
  ];

  it('carries the latest observation forward between timestamps', () => {
    const result = sampleAtTime(data, 250);

    expect(result).toBe(0.2);
  });

  it('returns no value before a series starts', () => {
    const result = sampleAtTime(data, 99);

    expect(result).toBeUndefined();
  });
});

describe('createChartModel', () => {
  it('preserves series presentation and smooths every observed movement', () => {
    const series = [
      {
        id: 'yes',
        label: 'Vikings',
        color: 'blue',
        data: [
          { time: 100, value: 0.6 },
          { time: 200, value: 0.5 },
        ],
      },
    ];

    const result = createChartModel({
      series,
      width: 300,
      height: 150,
      labelGutter: 100,
      continuationWidth: 0,
      lineWidth: 2,
      fontScale: 1,
    });

    expect(result?.series[0]).toMatchObject({
      id: 'yes',
      label: 'Vikings',
      color: 'blue',
      data: series[0].data,
    });
    expect(result?.series[0].linePath.match(/C/g)).toHaveLength(1);
    expect(result?.series[0].linePath).not.toContain('L');
  });

  it('extends a late-starting series left while omitting its pre-start scrub', () => {
    const result = createChartModel({
      series: [
        {
          id: 'home',
          label: 'Vikings',
          color: 'blue',
          data: [
            { time: 100, value: 0.6 },
            { time: 300, value: 0.5 },
          ],
        },
        {
          id: 'away',
          label: 'Ravens',
          color: 'red',
          data: [
            { time: 200, value: 0.4 },
            { time: 300, value: 0.5 },
          ],
        },
      ],
      width: 300,
      height: 150,
      labelGutter: 100,
      continuationWidth: 0,
      lineWidth: 2,
      fontScale: 1,
      scrub: { time: 150, x: 50 },
    });

    expect(result?.displayedSeries.map((entry) => entry.id)).toEqual(['home']);
    expect(result?.displayedSeries[0].endpoint.value).toBe(0.6);
    expect(result?.series[1].linePath.startsWith('M0,')).toBe(true);
  });

  it('normalizes unordered points before generating paths and endpoints', () => {
    const result = createChartModel({
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [
            { time: 300, value: 0.3 },
            { time: 100, value: 0.1 },
            { time: 200, value: 0.2 },
          ],
        },
      ],
      width: 300,
      height: 150,
      labelGutter: 100,
      continuationWidth: 0,
      lineWidth: 2,
      fontScale: 1,
    });

    expect(result?.series[0].data.map((point) => point.time)).toEqual([
      100, 200, 300,
    ]);
    expect(result?.series[0].endpoint.value).toBe(0.3);
  });

  const chartOptions = {
    width: 300,
    height: 150,
    labelGutter: 100,
    continuationWidth: 0,
    lineWidth: 2,
    fontScale: 1,
  };

  it('draws a single point as a flat line from its time to now', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [{ time: 100, value: 0.6 }],
        },
      ],
      now: 500,
    });

    expect(result?.timeDomain).toEqual([100, 500]);
    expect(result?.series[0].data).toEqual([
      { time: 100, value: 0.6 },
      { time: 500, value: 0.6 },
    ]);
    expect(result?.series[0].endpoint.value).toBe(0.6);
    expect(result?.series[0].linePath).toMatch(/^M/);
    expect(result?.series[0].areaPath).toMatch(/^M/);
  });

  it('keeps a single point drawable when the clock is behind it', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [{ time: 500, value: 0.6 }],
        },
      ],
      now: 100,
    });

    expect(result?.timeDomain).toEqual([500, 501]);
    expect(result?.series[0].endpoint.value).toBe(0.6);
  });

  it('holds each single point at its own value when they share a timestamp', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [{ time: 100, value: 0.6 }],
        },
        {
          id: 'no',
          label: 'No',
          color: 'red',
          data: [{ time: 100, value: 0.4 }],
        },
      ],
      now: 500,
    });

    expect(result?.timeDomain).toEqual([100, 500]);
    expect(result?.series.map((entry) => entry.endpoint.value)).toEqual([
      0.6, 0.4,
    ]);
  });

  it('holds a series flat when its repeated timestamp collapses to one point', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [
            { time: 100, value: 0.5 },
            { time: 100, value: 0.6 },
          ],
        },
      ],
      now: 500,
    });

    expect(result?.timeDomain).toEqual([100, 500]);
    expect(result?.series[0].data).toEqual([
      { time: 100, value: 0.6 },
      { time: 500, value: 0.6 },
    ]);
  });

  it('spans single points at different timestamps without holding them to now', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [{ time: 100, value: 0.6 }],
        },
        {
          id: 'no',
          label: 'No',
          color: 'red',
          data: [{ time: 200, value: 0.4 }],
        },
      ],
      now: 900,
    });

    expect(result?.timeDomain).toEqual([100, 200]);
    expect(result?.series[0].data).toEqual([{ time: 100, value: 0.6 }]);
  });

  it('leaves the time domain alone when a single point sits inside a longer series', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        {
          id: 'home',
          label: 'Vikings',
          color: 'blue',
          data: [
            { time: 100, value: 0.6 },
            { time: 300, value: 0.5 },
          ],
        },
        {
          id: 'away',
          label: 'Ravens',
          color: 'red',
          data: [{ time: 200, value: 0.4 }],
        },
      ],
      now: 900,
    });

    expect(result?.timeDomain).toEqual([100, 300]);
    expect(result?.series[1].data).toEqual([{ time: 200, value: 0.4 }]);
    expect(result?.series[1].linePath).toMatch(/^M/);
    expect(result?.series[1].endpoint.value).toBe(0.4);
  });

  it.each([2, 3])(
    'leaves a series of %i points unchanged, whatever the current time',
    (pointCount) => {
      const data = Array.from({ length: pointCount }, (_, index) => ({
        time: 100 + index * 100,
        value: 0.5 - index * 0.1,
      }));

      const result = createChartModel({
        ...chartOptions,
        series: [{ id: 'yes', label: 'Yes', color: 'blue', data }],
        now: 10_000,
      });

      expect(result?.timeDomain).toEqual([100, 100 + (pointCount - 1) * 100]);
      expect(result?.series[0].data).toEqual(data);
    },
  );

  it('drops an empty series and keeps a single-point series beside it', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [
        { id: 'empty', label: 'Empty', color: 'blue', data: [] },
        {
          id: 'single',
          label: 'Single',
          color: 'red',
          data: [{ time: 100, value: 0.6 }],
        },
      ],
      now: 500,
    });

    expect(result?.series.map((entry) => entry.id)).toEqual(['single']);
  });

  it('builds no model when every series is empty', () => {
    const result = createChartModel({
      ...chartOptions,
      series: [{ id: 'empty', label: 'Empty', color: 'blue', data: [] }],
      now: 500,
    });

    expect(result).toBeUndefined();
  });
});

describe('applyChartScrub', () => {
  const createBaseModel = () =>
    createChartModel({
      series: [
        {
          id: 'home',
          label: 'Vikings',
          color: 'blue',
          data: [
            { time: 100, value: 0.6 },
            { time: 300, value: 0.5 },
          ],
        },
        {
          id: 'away',
          label: 'Ravens',
          color: 'red',
          data: [
            { time: 200, value: 0.4 },
            { time: 300, value: 0.5 },
          ],
        },
      ],
      width: 300,
      height: 150,
      labelGutter: 100,
      continuationWidth: 0,
      lineWidth: 2,
      fontScale: 1,
    });

  it('reuses prepared series and paths when overlaying a scrub', () => {
    const base = createBaseModel();
    if (!base) {
      throw new Error('expected a chart model');
    }

    const result = applyChartScrub(base, { time: 150, x: 50 });

    expect(result.series).toBe(base.series);
    expect(result.series[0].linePath).toBe(base.series[0].linePath);
    expect(result.series[1].areaPath).toBe(base.series[1].areaPath);
    expect(result.displayedSeries.map((entry) => entry.id)).toEqual(['home']);
    expect(result.displayedSeries[0].endpoint.value).toBe(0.6);
  });

  it('returns the same model when no scrub is applied', () => {
    const base = createBaseModel();
    if (!base) {
      throw new Error('expected a chart model');
    }

    const result = applyChartScrub(base);

    expect(result).toBe(base);
  });

  it('scrubs a held single point to its value anywhere across the held span', () => {
    const base = createChartModel({
      series: [
        {
          id: 'yes',
          label: 'Yes',
          color: 'blue',
          data: [{ time: 100, value: 0.6 }],
        },
      ],
      width: 300,
      height: 150,
      labelGutter: 100,
      continuationWidth: 0,
      lineWidth: 2,
      fontScale: 1,
      now: 500,
    });
    if (!base) {
      throw new Error('expected a chart model');
    }

    const result = applyChartScrub(base, { time: 300, x: 50 });

    expect(result.displayedSeries.map((entry) => entry.id)).toEqual(['yes']);
    expect(result.displayedSeries[0].endpoint.value).toBe(0.6);
  });
});

describe('getScaledChartLayout', () => {
  it('reserves width and height for scaled team and value labels', () => {
    const result = getScaledChartLayout({
      height: 150,
      labelGutter: 116,
      fontScale: 2,
      labels: ['Minnesota Vikings'],
      values: ['100%'],
    });

    expect(result.height).toBeGreaterThanOrEqual(211);
    expect(result.labelGutter).toBeGreaterThanOrEqual(312);
  });

  it('never shrinks a caller-provided gutter', () => {
    const result = getScaledChartLayout({
      height: 150,
      labelGutter: 360,
      fontScale: 1,
      labels: ['Yes'],
      values: ['50%'],
    });

    expect(result.labelGutter).toBe(360);
  });

  it('sizes the gutter to compact team labels instead of a wide default', () => {
    const result = getScaledChartLayout({
      height: 150,
      labelGutter: 0,
      fontScale: 1,
      labels: ['Bills', 'Steelers'],
      values: ['54%', '46%'],
    });

    expect(result.labelGutter).toBeGreaterThan(80);
    expect(result.labelGutter).toBeLessThan(116);
  });
});

describe('getScrubTimeLabelPosition', () => {
  it.each([
    { x: 0, expectedAnchor: 'start', expectedX: 0 },
    { x: 100, expectedAnchor: 'middle', expectedX: 100 },
    { x: 200, expectedAnchor: 'end', expectedX: 200 },
  ] as const)(
    'uses $expectedAnchor anchoring at x=$x',
    ({ x, expectedAnchor, expectedX }) => {
      const result = getScrubTimeLabelPosition({
        x,
        plotRight: 200,
        text: 'Aug 24, 12:00 PM',
        fontSize: 13,
      });

      expect(result).toEqual({ x: expectedX, textAnchor: expectedAnchor });
    },
  );
});

describe('thinChartPoints', () => {
  it('returns a short series unchanged', () => {
    const data = [
      { time: 0, value: 0.5 },
      { time: 1, value: 0.6 },
    ];

    expect(thinChartPoints(data, 300)).toBe(data);
  });

  it('keeps the first and last point and each bucket low and high in time order', () => {
    // 10 buckets of 20 points; a spike up early and down late in each.
    const data = Array.from({ length: 200 }, (_, index) => ({
      time: index,
      value: index % 20 === 7 ? 0.9 : index % 20 === 13 ? 0.1 : 0.5,
    }));

    const result = thinChartPoints(data, 20);

    expect(result[0]).toBe(data[0]);
    expect(result.at(-1)).toBe(data.at(-1));
    expect(result.slice(1, 3)).toEqual([
      { time: 7, value: 0.9 },
      { time: 13, value: 0.1 },
    ]);
    expect(result.length).toBeLessThanOrEqual(22);
    expect(result.map((point) => point.time)).toEqual(
      [...result.map((point) => point.time)].sort((a, b) => a - b),
    );
  });

  it('caps a 2,000-point chart model at about 180 points per path', () => {
    const data = Array.from({ length: 2000 }, (_, index) => ({
      time: index,
      value: index % 2 === 0 ? 0.49 : 0.51,
    }));

    const result = createChartModel({
      series: [{ id: 'yes', label: 'Yes', color: 'blue', data }],
      width: 400,
      height: 150,
      labelGutter: 100,
      continuationWidth: 0,
      lineWidth: 2,
      fontScale: 1,
    });

    const segments = (result?.series[0].linePath.match(/C/gu) ?? []).length;
    expect(segments).toBeGreaterThan(0);
    expect(segments).toBeLessThanOrEqual(182);
    // Scrubbing still reads the full series.
    expect(result?.series[0].data).toHaveLength(2000);
  });
});
