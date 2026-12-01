/**
 * Changed `it` / `test` block extraction for the component view flakiness
 * detection job.
 *
 * The job repeats changed `*.view.test.tsx` files. For a MODIFIED file it can
 * repeat only the `it` blocks the PR touched — the Jest `-t` /
 * `--testNamePattern` regex is built from the block names the TypeScript AST
 * reports, matched against the added line numbers of the PR's unified diff.
 * Repeating a handful of tests is what makes 15-20 repetitions affordable;
 * whole-file repetitions stay the fallback whenever the blocks cannot be
 * determined (added file, missing patch, unparseable source, no `it` block
 * among the added lines, more changed blocks than the cap).
 */

import fs from 'node:fs';
import ts from 'typescript';

/** `it` / `test` modifiers that never run, so their names cannot be repeated. */
const NON_RUNNING_MODIFIERS = new Set(['skip', 'todo', 'xit']);

/** Jest `it.each` title placeholders, mapped to regex fragments. */
const EACH_PLACEHOLDER_PATTERNS = [
  [/%%/gu, '%'],
  [/%#/gu, '\\d*'],
  [/%[$dif]/gu, '\\d*'],
  [/%[spjo]/gu, '.*'],
];

/**
 * Added new-file line numbers from one unified diff patch.
 *
 * @param {string} patch Unified diff of one file.
 * @returns {number[]} Sorted 1-based line numbers of the patch's added lines.
 */
export function parsePatchAddedLines(patch) {
  const addedLines = [];
  let newLine = 0;
  for (const line of String(patch || '').split('\n')) {
    const hunkHeader = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(line);
    if (hunkHeader) {
      newLine = Number(hunkHeader[1]);
      continue;
    }
    // Everything before the first hunk header (diff --git, index, --- +++) is
    // not part of any hunk.
    if (!newLine || line.startsWith('\\')) {
      continue;
    }
    if (line.startsWith('+')) {
      addedLines.push(newLine);
      newLine += 1;
    } else if (line.startsWith('-')) {
      // Removed lines do not advance the new-file line counter.
    } else {
      // A context line (leading space, or empty).
      newLine += 1;
    }
  }
  return addedLines.sort((a, b) => a - b);
}

/**
 * The name argument of an `it` / `test` call, or null when it is not a
 * static string (a computed title cannot become a stable name pattern).
 *
 * @param {import('typescript').CallExpression} call
 * @returns {string | null}
 */
function staticName(call) {
  const argument = call.arguments[0];
  if (!argument) {
    return null;
  }
  if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) {
    return argument.text;
  }
  return null;
}

/**
 * The `it` / `test` modifier of one call's callee expression, covering the
 * single-call modifier form (`it.skip(...)`, `test.failing(...)`), the
 * double-call `it.each(...)(...)` form, and the tagged-template
 * `it.each\`table\`(...)` form.
 *
 * @param {import('typescript').CallExpression['expression']} calleeExpression
 * @returns {string | null}
 */
function itModifierOf(calleeExpression) {
  if (ts.isPropertyAccessExpression(calleeExpression)) {
    return itModifierName(calleeExpression);
  }
  if (ts.isCallExpression(calleeExpression)) {
    return itModifierName(calleeExpression.expression);
  }
  if (ts.isTaggedTemplateExpression(calleeExpression)) {
    return itModifierName(calleeExpression.tag);
  }
  return null;
}

/**
 * The modifier of an `it` / `test` property access, or null.
 *
 * @param {import('typescript').Node} member
 * @returns {string | null}
 */
function itModifierName(member) {
  if (
    ts.isPropertyAccessExpression(member) &&
    !member.questionDotToken &&
    ts.isIdentifier(member.expression) &&
    (member.expression.text === 'it' || member.expression.text === 'test') &&
    ts.isIdentifier(member.name)
  ) {
    return member.name.text;
  }
  return null;
}

/**
 * One `it` / `test` block: the name and the source range whose modification
 * marks the block changed (the whole call, callback included).
 *
 * @typedef {{ startLine: number, endLine: number, name: string | null }} TestBlock
 */

/**
 * Every runnable `it` / `test` block of one source file, including `it.each`
 * tables (name read from the outer call) and modifier forms. `it.skip` /
 * `it.todo` never run and are left out.
 *
 * @param {string} sourceText Full test file source.
 * @returns {{ blocks: TestBlock[], parseFailed: boolean }}
 */
export function extractTestBlocks(sourceText) {
  let sourceFile;
  try {
    sourceFile = ts.createSourceFile(
      'view.test.tsx',
      sourceText,
      ts.ScriptTarget.Latest,
      /* setParentNodes */ true,
      ts.ScriptKind.TSX,
    );
  } catch {
    return { blocks: [], parseFailed: true };
  }
  if (!sourceFile) {
    return { blocks: [], parseFailed: true };
  }
  /** @type {TestBlock[]} */
  const blocks = [];
  const lineOf = (position) =>
    sourceFile.getLineAndCharacterOfPosition(position).line + 1;
  // forEachChild hands node arrays and, in some positions, undefined to the
  // visitor; both are stepped over instead of visited as nodes.
  const visit = (node) => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!node || typeof node.kind !== 'number') {
      return;
    }
    if (ts.isCallExpression(node)) {
      const calleeExpression = node.expression;
      if (
        ts.isIdentifier(calleeExpression) &&
        (calleeExpression.text === 'it' || calleeExpression.text === 'test')
      ) {
        blocks.push({
          startLine: lineOf(node.getStart(sourceFile)),
          endLine: lineOf(node.getEnd()),
          name: staticName(node),
        });
      } else {
        const modifier = itModifierOf(calleeExpression);
        // The `it.each(table)` inner call of a double call is not itself a
        // test; the outer call that invokes it carries the title.
        const isInnerEachCall =
          ts.isPropertyAccessExpression(calleeExpression) && modifier === 'each';
        if (modifier && !isInnerEachCall && !NON_RUNNING_MODIFIERS.has(modifier)) {
          blocks.push({
            startLine: lineOf(node.getStart(sourceFile)),
            endLine: lineOf(node.getEnd()),
            name: staticName(node),
          });
        }
      }
    }
    node.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  // ts.createSourceFile never throws; a file that does not parse yields
  // parse diagnostics and a best-effort tree whose blocks cannot be trusted
  // for targeting.
  const parseFailed = Boolean(
    /** @type {{ parseDiagnostics?: unknown[] }} */ (sourceFile).parseDiagnostics?.length,
  );
  return { blocks: parseFailed ? [] : blocks, parseFailed };
}

/**
 * Names of the `it` / `test` blocks a PR's added lines touch.
 *
 * @param {string} sourceText Full test file source.
 * @param {number[]} addedLines Added new-file line numbers (see parsePatchAddedLines).
 * @returns {{ names: string[], hasUndeterminable: boolean, parseFailed: boolean }}
 *   `names` holds the static titles of the changed runnable blocks;
 *   `hasUndeterminable` marks changed blocks whose title is not a static
 *   string, which cannot join the pattern.
 */
export function changedTestBlockNames(sourceText, addedLines) {
  const { blocks, parseFailed } = extractTestBlocks(sourceText);
  if (parseFailed) {
    return { names: [], hasUndeterminable: false, parseFailed };
  }
  const added = new Set(addedLines);
  const names = [];
  let hasUndeterminable = false;
  for (const block of blocks) {
    const touched = [...added].some((line) => line >= block.startLine && line <= block.endLine);
    if (!touched) {
      continue;
    }
    if (block.name === null) {
      hasUndeterminable = true;
    } else {
      names.push(block.name);
    }
  }
  return { names: [...new Set(names)], hasUndeterminable, parseFailed };
}

/**
 * One Jest `--testNamePattern` regex source matching every name. `it.each`
 * placeholders become wildcards; everything else is escaped. Returns null
 * when no name keeps enough static text to target (a bare `%s` would match
 * every test in the file, which is not a targeted repetition).
 *
 * @param {string[]} names Test titles, `it.each` templates included.
 * @returns {string | null}
 */
export function buildTestNamePattern(names) {
  const parts = [];
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    let pattern = escaped;
    for (const [placeholder, replacement] of EACH_PLACEHOLDER_PATTERNS) {
      pattern = pattern.replaceAll(placeholder, replacement);
    }
    const staticText = pattern
      .replaceAll('.*', '')
      .replace(/\\d\*/gu, '')
      .replace(/[%|\\]/gu, '')
      .trim();
    if (staticText.length < 3) {
      return null;
    }
    parts.push(pattern);
  }
  return parts.length > 0 ? parts.join('|') : null;
}

/**
 * Decide, for one changed component view test file, whether its repetitions
 * can target the PR's changed `it` blocks.
 *
 * @param {{ status?: string, patch?: string } | null} prFile The PR files
 *   API entry for the file, or null when the PR files are unavailable.
 * @param {string} absolutePath Path of the file on the checkout (PR head).
 * @param {{ maxChangedBlocksPerFile: number }} options
 * @returns {{ pattern: string | null, names: string[], reason: string }}
 *   `pattern` is null when the file must be repeated whole instead; `reason`
 *   names why (empty when the file is simply new, which is the expected
 *   whole-file case).
 */
export function planChangedBlocks(prFile, absolutePath, { maxChangedBlocksPerFile }) {
  if (!prFile) {
    return { pattern: null, names: [], reason: 'not in the PR files list' };
  }
  if (prFile.status === 'added' || prFile.status === 'removed') {
    return { pattern: null, names: [], reason: '' };
  }
  const { patch } = prFile;
  if (!patch) {
    return { pattern: null, names: [], reason: 'the PR diff is too large to read' };
  }
  let sourceText;
  try {
    sourceText = fs.readFileSync(absolutePath, 'utf8');
  } catch {
    return { pattern: null, names: [], reason: 'not readable on the checkout' };
  }
  const { names, hasUndeterminable, parseFailed } = changedTestBlockNames(
    sourceText,
    parsePatchAddedLines(patch),
  );
  if (parseFailed) {
    return { pattern: null, names: [], reason: 'the source does not parse' };
  }
  if (names.length === 0) {
    return {
      pattern: null,
      names: [],
      reason: hasUndeterminable
        ? 'a changed it block has no static title'
        : 'no it block among the added lines',
    };
  }
  if (names.length > maxChangedBlocksPerFile) {
    return { pattern: null, names: [], reason: `more than ${maxChangedBlocksPerFile} changed it blocks` };
  }
  if (hasUndeterminable) {
    // Some changed blocks cannot be targeted; repeating only the others would
    // under-cover the file, so repeat it whole.
    return { pattern: null, names: [], reason: 'a changed it block has no static title' };
  }
  const pattern = buildTestNamePattern(names);
  if (!pattern) {
    return { pattern: null, names: [], reason: 'the changed titles are too generic to target' };
  }
  return { pattern, names, reason: '' };
}
