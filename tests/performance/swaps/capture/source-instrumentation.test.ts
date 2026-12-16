/* eslint-disable import-x/no-nodejs-modules */
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  applyExactReplacements,
  cleanupInstrumentation,
  getInstrumentationStatus,
  getPrepareWriteOrder,
  prepareInstrumentation,
} from './source-instrumentation';

describe('Swaps performance source instrumentation', () => {
  it('refuses ambiguous source anchors', () => {
    const source = 'function Example() {\n}\nfunction Example() {\n}\n';
    const replacements = [
      {
        label: 'example probe',
        before: 'function Example() {\n',
        after: 'function Example() {\n  recordRender();\n',
      },
    ];

    expect(() =>
      applyExactReplacements(source, replacements, 'prepare'),
    ).toThrow('expected exactly one source anchor; found 2');
  });

  it('creates the diagnostics helper before files that import it', () => {
    const writeOrder = getPrepareWriteOrder();

    expect(writeOrder[0]).toBe(
      'app/components/UI/Bridge/utils/swapsPerformanceDiagnostics.ts',
    );
    expect(writeOrder.slice(1)).toContain(
      'app/components/UI/Bridge/Views/BridgeView/index.tsx',
    );
  });

  it('round-trips the real source anchors in an isolated copy', () => {
    const root = mkdtempSync(join(tmpdir(), 'swaps-perf-anchors-'));
    const [diagnosticsPath, ...targetPaths] = getPrepareWriteOrder();
    const repoRoot = process.cwd();
    const controllerPath =
      'app/core/Engine/controllers/bridge-controller/bridge-controller-init.ts';
    const marketPath =
      'app/components/UI/Bridge/Views/BridgeView/BridgeMarketView/index.tsx';
    const read = (path: string): string =>
      readFileSync(join(root, path), 'utf8');

    try {
      const liveStatus = getInstrumentationStatus(repoRoot);
      const paths =
        liveStatus === 'prepared'
          ? [...targetPaths, diagnosticsPath]
          : targetPaths;
      for (const path of paths) {
        const destination = join(root, path);
        mkdirSync(dirname(destination), { recursive: true });
        copyFileSync(join(repoRoot, path), destination);
      }
      if (liveStatus === 'prepared') {
        cleanupInstrumentation(root);
      }
      const originals = targetPaths.map(read);

      expect(prepareInstrumentation(root).status).toBe('prepared');
      expect(read(controllerPath)).toContain(
        'if (!traceId) {\n      return fetchSwapsPerformanceQuoteStream',
      );
      expect(read(controllerPath)).toContain(
        "swapQuoteFetchTrace.mark('stream_first_quote_chunk_ms', traceId)",
      );
      expect(read(marketPath)).toContain(
        'sourceAmountInput.balanceCheckAmount,',
      );
      expect(cleanupInstrumentation(root).status).toBe('not-installed');
      expect(targetPaths.map(read)).toEqual(originals);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
