#!/usr/bin/env node
/**
 * Deterministic cross-layer redundancy analysis from coverage-insights output.
 *
 * Inputs are two `test-line-map.json` files (one per test layer) produced by
 * `coverage-insights` (per-test line coverage). Nothing here uses an LLM: the
 * result is pure set arithmetic over the lines each test executes in the
 * target source files.
 *
 *   node tests/mutation/cross-layer-overlap.mjs \
 *     --unit reports/mutation/coverage-insights/perps-home-unit/test-line-map.json \
 *     --cv   reports/mutation/coverage-insights/perps-home-cv/test-line-map.json \
 *     --target app/components/UI/Perps/Views/PerpsHomeView/PerpsHomeView.tsx \
 *     --out reports/mutation/coverage-insights/perps-home-cross-layer.json
 *
 * `--target` is a path prefix (repeatable): only lines in matching source
 * files count, so the shared app-wide harness coverage does not drown the
 * signal.
 *
 * Findings:
 * - within-layer: pairs of tests of the same layer with identical or
 *   near-identical (Jaccard >= threshold) line sets.
 * - cross-layer: a test of layer A whose lines are fully contained in ONE test
 *   of layer B (subsumed) or in the union of all tests of layer B.
 *
 * Line coverage is a proxy: a subsumed test can still assert something the
 * other does not. Results are removal CANDIDATES, never an automatic verdict.
 */

import { readFileSync, writeFileSync } from 'node:fs';

function parseArgs(argv) {
  const args = { target: [], threshold: 0.9 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[(i += 1)];
    if (arg === '--unit') args.unit = next();
    else if (arg === '--cv') args.cv = next();
    else if (arg === '--target') args.target.push(next());
    else if (arg === '--out') args.out = next();
    else if (arg === '--threshold') args.threshold = Number(next());
    else if (arg === '--baseline') args.baseline = Number(next());
  }
  // Share of ALL tests (both layers) that must execute a line for it to count
  // as "baseline" (the render path every test goes through). 0 disables it.
  args.baseline ??= 0.9;
  if (!args.unit || !args.cv || args.target.length === 0) {
    console.error(
      'Usage: cross-layer-overlap.mjs --unit <map> --cv <map> --target <path-prefix> [--target ...] [--threshold 0.9] [--out file]',
    );
    process.exit(1);
  }
  return args;
}

/** Loads a test-line-map and reduces each test to its target line set. */
function loadLayer(file, targets, layer) {
  const map = JSON.parse(readFileSync(file, 'utf8'));
  return Object.values(map).map((test) => {
    const lines = new Set();
    for (const [src, srcLines] of Object.entries(test.sourceLines)) {
      if (targets.some((prefix) => src.startsWith(prefix))) {
        for (const line of srcLines) lines.add(`${src}:${line}`);
      }
    }
    return {
      layer,
      file: test.file,
      name: `${test.describePath} > ${test.title}`,
      lines,
    };
  });
}

/**
 * Removes baseline lines (executed by at least `pct` of all tests) from every
 * test, in place. Without this, any test that merely renders the screen looks
 * like a subset of every other test, which says nothing about redundancy.
 * Returns the removed lines.
 */
function stripBaseline(allTests, pct) {
  const baseline = new Set();
  if (pct <= 0) return baseline;
  const counts = new Map();
  for (const test of allTests) {
    for (const line of test.lines)
      counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  for (const [line, count] of counts) {
    if (count / allTests.length >= pct) baseline.add(line);
  }
  for (const test of allTests) {
    for (const line of baseline) test.lines.delete(line);
  }
  return baseline;
}

const intersectionSize = (a, b) => {
  let n = 0;
  for (const x of a) if (b.has(x)) n += 1;
  return n;
};
const jaccard = (a, b) => {
  const inter = intersectionSize(a, b);
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
};
const round = (n) => Number(n.toFixed(3));

function withinLayer(tests, threshold) {
  const pairs = [];
  for (let i = 0; i < tests.length; i += 1) {
    for (let j = i + 1; j < tests.length; j += 1) {
      const a = tests[i];
      const b = tests[j];
      if (a.lines.size === 0 || b.lines.size === 0) continue;
      const score = jaccard(a.lines, b.lines);
      if (score >= threshold) {
        pairs.push({ a: a.name, b: b.name, jaccard: round(score) });
      }
    }
  }
  return pairs.sort((x, y) => y.jaccard - x.jaccard);
}

/** For each test of `from`, find the layer-`to` tests that fully contain it. */
function subsumption(from, to) {
  const toUnion = new Set();
  for (const t of to) for (const l of t.lines) toUnion.add(l);
  return from.map((test) => {
    if (test.lines.size === 0) {
      return { test, status: 'no-target-lines', containers: [] };
    }
    const containers = to
      .filter((c) => intersectionSize(test.lines, c.lines) === test.lines.size)
      .map((c) => ({
        name: c.name,
        jaccard: round(jaccard(test.lines, c.lines)),
        extraLines: c.lines.size - test.lines.size,
      }))
      .sort((x, y) => y.jaccard - x.jaccard);
    const coveredByUnion = intersectionSize(test.lines, toUnion);
    return {
      test,
      status:
        containers.length > 0
          ? 'subsumed-by-single-test'
          : coveredByUnion === test.lines.size
            ? 'subsumed-by-union-only'
            : 'has-unique-lines',
      containers,
      uniqueLines: test.lines.size - coveredByUnion,
    };
  });
}

function summarize(results) {
  const counts = {};
  for (const r of results) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return counts;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const unit = loadLayer(args.unit, args.target, 'unit');
  const cv = loadLayer(args.cv, args.target, 'component-view');
  const totalLines = new Set([...unit, ...cv].flatMap((t) => [...t.lines]))
    .size;
  const baseline = stripBaseline([...unit, ...cv], args.baseline);

  const unitInCv = subsumption(unit, cv);
  const cvInUnit = subsumption(cv, unit);

  const report = {
    targets: args.target,
    threshold: args.threshold,
    baseline: {
      pct: args.baseline,
      linesRemoved: baseline.size,
      distinctTargetLines: totalLines,
    },
    counts: {
      unitTests: unit.length,
      componentViewTests: cv.length,
      unitTestsWithTargetLines: unit.filter((t) => t.lines.size > 0).length,
      cvTestsWithTargetLines: cv.filter((t) => t.lines.size > 0).length,
    },
    withinLayer: {
      unit: withinLayer(unit, args.threshold),
      componentView: withinLayer(cv, args.threshold),
    },
    crossLayer: {
      unitInComponentView: summarize(unitInCv),
      componentViewInUnit: summarize(cvInUnit),
      removalCandidatesUnit: unitInCv
        .filter((r) => r.status === 'subsumed-by-single-test')
        .map((r) => ({
          file: r.test.file,
          test: r.test.name,
          lines: r.test.lines.size,
          bestContainer: r.containers[0],
          containers: r.containers.length,
        }))
        .sort((x, y) => y.bestContainer.jaccard - x.bestContainer.jaccard),
      unionOnlyUnit: unitInCv
        .filter((r) => r.status === 'subsumed-by-union-only')
        .map((r) => ({ file: r.test.file, test: r.test.name })),
      uniqueUnit: unitInCv
        .filter((r) => r.status === 'has-unique-lines')
        .map((r) => ({
          file: r.test.file,
          test: r.test.name,
          uniqueLines: r.uniqueLines,
        })),
      noTargetLinesUnit: unitInCv
        .filter((r) => r.status === 'no-target-lines')
        .map((r) => ({ file: r.test.file, test: r.test.name })),
      cvSubsumedByUnit: cvInUnit
        .filter((r) => r.status === 'subsumed-by-single-test')
        .map((r) => ({
          file: r.test.file,
          test: r.test.name,
          bestContainer: r.containers[0],
        })),
    },
  };

  if (args.out) {
    writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`Report written to ${args.out}`);
  }
  console.log(JSON.stringify(report.counts));
  console.log(
    'within-layer pairs >= threshold:',
    report.withinLayer.unit.length,
    'unit /',
    report.withinLayer.componentView.length,
    'component-view',
  );
  console.log(
    'unit in CV:',
    JSON.stringify(report.crossLayer.unitInComponentView),
  );
  console.log(
    'CV in unit:',
    JSON.stringify(report.crossLayer.componentViewInUnit),
  );
}

main();
