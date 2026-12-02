// TEMPORARY benchmark for TMCU-1960. Never merge.
// Compares three ways to format numbers on Hermes:
//   main:     @metamask/client-utils 3.4.0 on native Hermes Intl (what ships today)
//   pr11854:  client-utils with the PR 11854 fallbacks, on native Hermes Intl
//   polyfill: client-utils 3.4.0 with Intl.NumberFormat swapped for @formatjs (PR 40945)
import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { createFormatters as createMainFormatters } from '@metamask/client-utils';
import { NumberFormat as PolyfillNumberFormat } from '@formatjs/intl-numberformat';
import { createFormatters as createPolyfillFormatters } from './vendor/main/createFormatters';
import { createFormatters as createPr11854Formatters } from './vendor/pr11854/createFormatters';

export type ModeId = 'main' | 'pr11854' | 'polyfill';

export const MODES: { id: ModeId; label: string }[] = [
  { id: 'main', label: 'Main' },
  { id: 'pr11854', label: 'PR 11854' },
  { id: 'polyfill', label: 'Polyfill' },
];

type Formatters = ReturnType<typeof createMainFormatters>;

const CONFIG = { locale: 'en', currencyDisplay: 'narrowSymbol' } as const;
const NativeNumberFormat = Intl.NumberFormat;

let polyfillDataLoaded = false;

// The polyfill and its locale data register on the global, so swap it in only
// while polyfill mode runs. Lockdown leaves Intl writable.
function withPolyfill<TResult>(fn: () => TResult): TResult {
  Object.defineProperty(Intl, 'NumberFormat', {
    value: PolyfillNumberFormat,
    configurable: true,
    writable: true,
    enumerable: false,
  });
  try {
    if (!polyfillDataLoaded) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports, import-x/no-commonjs
      require('@formatjs/intl-numberformat/locale-data/en.js');
      polyfillDataLoaded = true;
    }
    return fn();
  } finally {
    Object.defineProperty(Intl, 'NumberFormat', {
      value: NativeNumberFormat,
      configurable: true,
      writable: true,
      enumerable: false,
    });
  }
}

const formatters: Record<ModeId, Formatters> = {
  main: createMainFormatters(CONFIG),
  pr11854: createPr11854Formatters(CONFIG),
  polyfill: createPolyfillFormatters(CONFIG),
};

function runInMode<TResult>(
  mode: ModeId,
  fn: (f: Formatters) => TResult,
): TResult {
  const f = formatters[mode];
  return mode === 'polyfill' ? withPolyfill(() => fn(f)) : fn(f);
}

// Expected values come from V8 (Node 24), the engine extension runs on.
export const OUTPUT_CASES: {
  label: string;
  expected: string;
  run: (f: Formatters) => string;
}[] = [
  {
    label: 'CAD symbol',
    expected: '$1,234.50',
    run: (f) => f.formatCurrency(1234.5, 'CAD'),
  },
  {
    label: 'Compact currency',
    expected: '$1.50M',
    run: (f) => f.formatCurrencyCompact(1_500_000, 'USD'),
  },
  {
    label: 'Compact number',
    expected: '1.5M',
    run: (f) => f.formatNumber(1_500_000, { notation: 'compact' }),
  },
  {
    label: 'Plus sign',
    expected: '+$5.00',
    run: (f) => f.formatCurrency(5, 'USD', { signDisplay: 'always' }),
  },
  {
    label: 'JPY tie',
    expected: '¥1,235',
    run: (f) => f.formatCurrency(1234.5, 'JPY'),
  },
  {
    label: 'Cent tie',
    expected: '$0.13',
    run: (f) => f.formatCurrency(0.125, 'USD'),
  },
  {
    label: 'Tiny value',
    expected: '<$0.01',
    run: (f) => f.formatCurrencyWithMinThreshold(0.004, 'USD'),
  },
  {
    label: 'Negative EUR',
    expected: '-€1,234.56',
    run: (f) => f.formatCurrency(-1234.56, 'EUR'),
  },
  {
    label: 'Token',
    expected: '1.235 ETH',
    run: (f) => f.formatToken(1.23456, 'ETH'),
  },
];

export interface OutputRow {
  label: string;
  expected: string;
  values: Record<ModeId, string>;
}

const safely = (fn: () => string): string => {
  try {
    return fn();
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
};

export function getOutputRows(): OutputRow[] {
  return OUTPUT_CASES.map(({ label, expected, run }) => ({
    label,
    expected,
    values: {
      main: safely(() => runInMode('main', run)),
      pr11854: safely(() => runInMode('pr11854', run)),
      polyfill: safely(() => runInMode('polyfill', run)),
    },
  }));
}

// Same calls as the Node benchmark, so the numbers line up.
const SPEED_CASES: {
  label: string;
  call: (f: Formatters, i: number) => string;
}[] = [
  {
    label: 'formatCurrency USD',
    call: (f, i) => f.formatCurrency(i * 3.14159, 'USD'),
  },
  {
    label: 'formatCurrency CAD',
    call: (f, i) => f.formatCurrency(i * 1.2345678 + 0.01, 'CAD'),
  },
  {
    label: 'formatCurrencyCompact',
    call: (f, i) => f.formatCurrencyCompact(i * 1000 + 0.5, 'USD'),
  },
  {
    label: 'formatNumber',
    call: (f, i) => f.formatNumber(i + 0.125, { maximumFractionDigits: 2 }),
  },
  {
    label: 'formatToken',
    call: (f, i) => f.formatToken(i * 0.0123457, 'ETH'),
  },
];

// A token list: 50 rows, each with a fiat balance, a token amount and a price.
const LIST_ROWS = 50;
const runTokenList = (f: Formatters, seed: number): void => {
  for (let row = 0; row < LIST_ROWS; row++) {
    const value = seed + row * 7.31;
    f.formatCurrency(value * 12.5, 'USD');
    f.formatToken(value * 0.0123457, 'ETH');
    f.formatCurrencyTokenPrice(value * 0.987, 'USD');
  }
};

const WARMUP_CALLS = 200;
const TIMED_CALLS = 1000;
const ROUNDS = 5;
const LIST_RENDERS = 20;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const yieldToUi = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

export interface SpeedRow {
  label: string;
  unit: string;
  values: Record<ModeId, number>;
}

export interface BenchmarkResult {
  speed: SpeedRow[];
  rounds: number;
  timedCalls: number;
  durationMs: number;
}

function timeCalls(
  mode: ModeId,
  call: (f: Formatters, i: number) => string,
): number {
  return runInMode(mode, (f) => {
    for (let i = 0; i < WARMUP_CALLS; i++) call(f, i);
    const roundTimes: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      const start = performance.now();
      for (let i = 0; i < TIMED_CALLS; i++) call(f, i + round * TIMED_CALLS);
      roundTimes.push(((performance.now() - start) / TIMED_CALLS) * 1000);
    }
    return median(roundTimes);
  });
}

function timeTokenList(mode: ModeId): number {
  return runInMode(mode, (f) => {
    runTokenList(f, 0);
    const renderTimes: number[] = [];
    for (let render = 1; render <= LIST_RENDERS; render++) {
      const start = performance.now();
      runTokenList(f, render);
      renderTimes.push(performance.now() - start);
    }
    return median(renderTimes);
  });
}

export async function runSpeedBenchmark(
  onProgress: (done: number, total: number) => void,
): Promise<BenchmarkResult> {
  const startedAt = performance.now();
  const total = (SPEED_CASES.length + 1) * MODES.length;
  let done = 0;
  const step = async () => {
    done += 1;
    onProgress(done, total);
    await yieldToUi();
  };

  const speed: SpeedRow[] = [];
  for (const { label, call } of SPEED_CASES) {
    const values: Record<ModeId, number> = { main: 0, pr11854: 0, polyfill: 0 };
    for (const { id } of MODES) {
      values[id] = timeCalls(id, call);
      await step();
    }
    speed.push({ label, unit: 'µs/call', values });
  }

  const listValues: Record<ModeId, number> = {
    main: 0,
    pr11854: 0,
    polyfill: 0,
  };
  for (const { id } of MODES) {
    listValues[id] = timeTokenList(id);
    await step();
  }
  speed.push({
    label: `Token list (${LIST_ROWS} rows × 3)`,
    unit: 'ms/render',
    values: listValues,
  });

  return {
    speed,
    rounds: ROUNDS,
    timedCalls: TIMED_CALLS,
    durationMs: performance.now() - startedAt,
  };
}

function getHermesVersion(): string {
  const hermes: unknown =
    typeof HermesInternal === 'undefined' ? null : HermesInternal;
  if (
    hermes &&
    typeof hermes === 'object' &&
    'getRuntimeProperties' in hermes &&
    typeof hermes.getRuntimeProperties === 'function'
  ) {
    const props: unknown = hermes.getRuntimeProperties();
    if (props && typeof props === 'object' && 'OSS Release Version' in props) {
      return String(props['OSS Release Version']);
    }
    return 'yes';
  }
  return 'not Hermes';
}

export function getDeviceSummary(): string {
  return [
    `${Platform.OS} ${Platform.Version}`,
    DeviceInfo.getModel(),
    DeviceInfo.isEmulatorSync() ? 'simulator' : 'device',
    __DEV__ ? 'dev build' : 'release build',
    `Hermes ${getHermesVersion()}`,
    `app ${DeviceInfo.getVersion()} (${DeviceInfo.getBuildNumber()})`,
  ].join(' · ');
}

export function toMarkdown(
  deviceSummary: string,
  outputs: OutputRow[],
  result?: BenchmarkResult,
): string {
  const lines = [
    `**Device:** ${deviceSummary}`,
    '',
    '| Case | Expected (V8) | Main | PR 11854 | Polyfill |',
    '| --- | --- | --- | --- | --- |',
  ];
  const cell = (value: string, expected: string) =>
    `${value === expected ? '✅' : '❌'} \`${value}\``;
  for (const row of outputs) {
    lines.push(
      `| ${row.label} | \`${row.expected}\` | ${cell(row.values.main, row.expected)} | ${cell(row.values.pr11854, row.expected)} | ${cell(row.values.polyfill, row.expected)} |`,
    );
  }
  if (result) {
    lines.push(
      '',
      `Speed: median of ${result.rounds} rounds × ${result.timedCalls} calls.`,
      '',
      '| Call | Main | PR 11854 | Polyfill | Polyfill vs PR 11854 |',
      '| --- | --- | --- | --- | --- |',
    );
    for (const row of result.speed) {
      const { main, pr11854, polyfill } = row.values;
      lines.push(
        `| ${row.label} (${row.unit}) | ${main.toFixed(2)} | ${pr11854.toFixed(2)} | ${polyfill.toFixed(2)} | ${(polyfill / pr11854).toFixed(1)}× |`,
      );
    }
  }
  return lines.join('\n');
}
