/* eslint-disable import-x/no-nodejs-modules */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { getRenderProbeSource } from './render-probe-template';

const INSTRUMENTATION_MARKER = 'SWAPS_PERF_ANALYSIS';
const DIAGNOSTICS_RELATIVE_PATH =
  'app/components/UI/Bridge/utils/swapsPerformanceDiagnostics.ts';

interface SourceReplacement {
  label: string;
  before: string;
  after: string;
}

interface InstrumentationTarget {
  relativePath: string;
  replacements: SourceReplacement[];
}

export type InstrumentationStatus = 'not-installed' | 'prepared' | 'partial';

export interface InstrumentationResult {
  status: InstrumentationStatus;
  changedFiles: string[];
}

const DIAGNOSTICS_SOURCE = getRenderProbeSource();

function renderTarget(
  component: string,
  file: string,
  importAnchor: string,
  renderStart: string,
  {
    nextLine = '',
    extraImport = '',
    extraReplacements = [],
  }: {
    nextLine?: string;
    extraImport?: string;
    extraReplacements?: SourceReplacement[];
  } = {},
): InstrumentationTarget {
  const relativePath = `app/components/UI/Bridge/${file}`;
  const modulePath = posix.relative(
    posix.dirname(relativePath),
    DIAGNOSTICS_RELATIVE_PATH.replace(/\.ts$/u, ''),
  );
  const indent = nextLine.match(/^ +/u)?.[0] ?? '  ';
  return {
    relativePath,
    replacements: [
      {
        label: `${component} diagnostics import`,
        before: importAnchor,
        after: `${importAnchor}import { recordSwapsPerformanceRender${extraImport} } from '${modulePath}'; // ${INSTRUMENTATION_MARKER}\n`,
      },
      {
        label: `${component} render probe`,
        before: renderStart + nextLine,
        after: `${renderStart}${indent}// ${INSTRUMENTATION_MARKER}:start ${component}\n${indent}recordSwapsPerformanceRender('${component}');\n${indent}// ${INSTRUMENTATION_MARKER}:end ${component}\n${nextLine}`,
      },
      ...extraReplacements,
    ],
  };
}

const TARGETS: InstrumentationTarget[] = [
  renderTarget(
    'BridgeView',
    'Views/BridgeView/index.tsx',
    `import Engine from '../../../../../core/Engine';\n`,
    'const BridgeView = () => {\n',
  ),
  renderTarget(
    'BridgeMarketViewContent',
    'Views/BridgeView/BridgeMarketView/index.tsx',
    `import { BridgeTabKey } from '../BridgeView.constants';\n`,
    '}) => {\n',
    {
      nextLine: '  const [isNearBottom, setIsNearBottom] = useState(false);\n',
      extraImport: ', recordSwapsPerformanceScenarioInput',
      extraReplacements: [
        {
          label: 'BridgeMarketViewContent source input probe',
          before: `    onSourceAmountChange: handleSourceAmountChange,\n  });\n  const { resetToTokenMode, syncFiatAmountToTokenAmount } = sourceAmountInput;\n`,
          after: `    onSourceAmountChange: handleSourceAmountChange,\n  });\n  // ${INSTRUMENTATION_MARKER}:start scenario input\n  recordSwapsPerformanceScenarioInput(\n    sourceToken,\n    sourceAmountInput.isFiatMode,\n    sourceAmountInput.balanceCheckAmount,\n  );\n  // ${INSTRUMENTATION_MARKER}:end scenario input\n  const { resetToTokenMode, syncFiatAmountToTokenAmount } = sourceAmountInput;\n`,
        },
      ],
    },
  ),
  {
    relativePath:
      'app/core/Engine/controllers/bridge-controller/bridge-controller-init.ts',
    replacements: [
      {
        label: 'Bridge controller diagnostics imports',
        before: `import packageJSON from '../../../../../package.json';\n`,
        after: `import packageJSON from '../../../../../package.json';\n// ${INSTRUMENTATION_MARKER}:start quote diagnostics imports\nimport { fetchSwapsPerformanceQuoteStream, registerSwapsPerformanceQuoteVariants } from '../../../../components/UI/Bridge/utils/swapsPerformanceDiagnostics';\nimport { CONNECTION_WARMUP_AB_KEY, SELECT_ASSET_INPUT_CACHE_AB_KEY } from '../../../../components/UI/Bridge/utils/firstQuoteFlushAbTestConfig';\n// ${INSTRUMENTATION_MARKER}:end quote diagnostics imports\n`,
      },
      {
        label: 'Bridge controller quote variants accessor',
        before: `const { version: clientVersion } = packageJSON;\n`,
        after: `const { version: clientVersion } = packageJSON;\n\n// ${INSTRUMENTATION_MARKER}:start quote variants\nregisterSwapsPerformanceQuoteVariants(() => {\n  const state = ReduxService.store.getState();\n  return {\n    connectionWarmup: selectFirstQuoteAbTestVariant(state, CONNECTION_WARMUP_AB_KEY),\n    immediateFirstQuoteFetch: selectFirstQuoteAbTestVariant(state, IMMEDIATE_FIRST_QUOTE_FETCH_AB_KEY),\n    yieldAfterFirstQuote: selectFirstQuoteAbTestVariant(state, YIELD_AFTER_FIRST_QUOTE_AB_KEY),\n    selectAssetInputCache: selectFirstQuoteAbTestVariant(state, SELECT_ASSET_INPUT_CACHE_AB_KEY),\n  };\n});\n// ${INSTRUMENTATION_MARKER}:end quote variants\n`,
      },
      {
        label: 'Bridge controller expo quote stream probe',
        before: `    if (!traceId) {\n      return expoFetch(urlString, options);\n    }\n    const response = await expoFetch(urlString, options);\n`,
        after: `    // ${INSTRUMENTATION_MARKER}:start expo quote stream\n    if (!traceId) {\n      return fetchSwapsPerformanceQuoteStream(urlString, options, expoFetch);\n    }\n    const response = await fetchSwapsPerformanceQuoteStream(urlString, options, expoFetch);\n    // ${INSTRUMENTATION_MARKER}:end expo quote stream\n`,
      },
    ],
  },
  renderTarget(
    'QuoteDetailsCard',
    'components/QuoteDetailsCard/QuoteDetailsCard.tsx',
    `import { BridgeViewSelectorsIDs } from '../../Views/BridgeView/BridgeView.testIds';\n`,
    '}) => {\n',
    { nextLine: '  const tw = useTailwind();\n' },
  ),
  renderTarget(
    'SwapsMarketOrderConfirmButton',
    'components/SwapsMarketOrderConfirmButton/index.tsx',
    `import { useBridgeSession } from '../../hooks/useBridgeSession';\n`,
    '}: Props) => {\n',
    { nextLine: '  const navigation = useNavigation<AppNavigationProp>();\n' },
  ),
  renderTarget(
    'TokenInputArea',
    'components/TokenInputArea/index.tsx',
    `import Engine from '../../../../../core/Engine';\n`,
    '  ) => {\n',
    { nextLine: '    const featureId = useSwapsFeatureId();\n' },
  ),
];

/**
 * Returns the write order used while preparing instrumentation.
 *
 * The generated helper must exist before Metro observes any source file that
 * imports it. Otherwise Metro can attempt a bundle during the brief interval
 * between those writes and cache a missing-module error.
 */
export function getPrepareWriteOrder(): string[] {
  return [
    DIAGNOSTICS_RELATIVE_PATH,
    ...TARGETS.map((target) => target.relativePath),
  ];
}

function countOccurrences(source: string, search: string): number {
  let count = 0;
  let offset = 0;

  while (offset < source.length) {
    const index = source.indexOf(search, offset);
    if (index === -1) {
      break;
    }
    count += 1;
    offset = index + search.length;
  }

  return count;
}

/**
 * Applies exact, single-occurrence source replacements.
 *
 * @param source - Original source text.
 * @param replacements - Ordered source replacements.
 * @param direction - Whether to add or remove instrumentation.
 * @returns Updated source text.
 */
export function applyExactReplacements(
  source: string,
  replacements: SourceReplacement[],
  direction: 'prepare' | 'cleanup',
): string {
  return replacements.reduce((currentSource, replacement) => {
    const search =
      direction === 'prepare' ? replacement.before : replacement.after;
    const replacementText =
      direction === 'prepare' ? replacement.after : replacement.before;
    const occurrences = countOccurrences(currentSource, search);

    if (occurrences !== 1) {
      throw new Error(
        `${replacement.label} expected exactly one source anchor; found ${occurrences}`,
      );
    }

    return currentSource.replace(search, replacementText);
  }, source);
}

function readTargetSources(
  repoRoot: string,
): Map<InstrumentationTarget, string> {
  return new Map(
    TARGETS.map((target) => [
      target,
      readFileSync(resolve(repoRoot, target.relativePath), 'utf8'),
    ]),
  );
}

function readStatus(
  sources: Map<InstrumentationTarget, string>,
  diagnosticsPath: string,
): InstrumentationStatus {
  const diagnosticsExists = existsSync(diagnosticsPath);
  if (
    !diagnosticsExists &&
    ![...sources.values()].some((source) =>
      source.includes(INSTRUMENTATION_MARKER),
    )
  ) {
    return 'not-installed';
  }

  const targetsPrepared = [...sources.entries()].every(([target, source]) =>
    target.replacements.every(
      (replacement) => countOccurrences(source, replacement.after) === 1,
    ),
  );
  const diagnosticsPrepared =
    diagnosticsExists &&
    readFileSync(diagnosticsPath, 'utf8') === DIAGNOSTICS_SOURCE;

  return targetsPrepared && diagnosticsPrepared ? 'prepared' : 'partial';
}

export function getInstrumentationStatus(
  repoRoot: string,
): InstrumentationStatus {
  return readStatus(
    readTargetSources(repoRoot),
    resolve(repoRoot, DIAGNOSTICS_RELATIVE_PATH),
  );
}

function updateInstrumentation(
  repoRoot: string,
  direction: 'prepare' | 'cleanup',
): InstrumentationResult {
  const preparing = direction === 'prepare';
  const desiredStatus = preparing ? 'prepared' : 'not-installed';
  const sources = readTargetSources(repoRoot);
  const diagnosticsPath = resolve(repoRoot, DIAGNOSTICS_RELATIVE_PATH);
  const status = readStatus(sources, diagnosticsPath);
  if (status === desiredStatus) {
    return { status, changedFiles: [] };
  }
  if (status === 'partial') {
    const detail = preparing
      ? 'remove it manually before preparing'
      : 'refusing to overwrite source edits';
    throw new Error(
      `Found partial ${INSTRUMENTATION_MARKER} instrumentation; ${detail}`,
    );
  }

  // Validate every exact anchor before changing any files.
  const updates = [...sources].map(([target, source]) => ({
    path: resolve(repoRoot, target.relativePath),
    before: source,
    after: applyExactReplacements(source, target.replacements, direction),
  }));
  const attempted: typeof updates = [];
  try {
    // Install the helper before its imports and remove it after them.
    if (preparing) {
      mkdirSync(dirname(diagnosticsPath), { recursive: true });
      writeFileSync(diagnosticsPath, DIAGNOSTICS_SOURCE);
    }
    for (const update of updates) {
      attempted.push(update);
      writeFileSync(update.path, update.after);
    }
    if (!preparing) rmSync(diagnosticsPath);
  } catch (error) {
    if (!preparing && !existsSync(diagnosticsPath)) {
      writeFileSync(diagnosticsPath, DIAGNOSTICS_SOURCE);
    }
    for (const { path, before } of attempted) {
      writeFileSync(path, before);
    }
    if (
      preparing &&
      existsSync(diagnosticsPath) &&
      readFileSync(diagnosticsPath, 'utf8') === DIAGNOSTICS_SOURCE
    ) {
      rmSync(diagnosticsPath);
    }
    throw error;
  }

  return {
    status: desiredStatus,
    changedFiles: [
      ...TARGETS.map((target) => target.relativePath),
      DIAGNOSTICS_RELATIVE_PATH,
    ],
  };
}

export function prepareInstrumentation(
  repoRoot: string,
): InstrumentationResult {
  return updateInstrumentation(repoRoot, 'prepare');
}

export function cleanupInstrumentation(
  repoRoot: string,
): InstrumentationResult {
  return updateInstrumentation(repoRoot, 'cleanup');
}
