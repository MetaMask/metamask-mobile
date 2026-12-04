/**
 * Changed `it` / `test` block extraction for the component view flakiness
 * detection job: the TypeScript AST supplies the block names and ranges of a
 * modified `*.view.test.tsx` file, the PR's unified diff supplies the added
 * line numbers, and the two meet in a Jest `--testNamePattern`. Repeating a
 * handful of tests is what makes 15-20 repetitions affordable; whole-file
 * repetitions stay the fallback whenever the blocks cannot be determined.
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

/** Added new-file line numbers (sorted, 1-based) from one unified diff patch. */
export function parsePatchAddedLines(patch) {
  const addedLines = [];
  let newLine = 0;
  for (const line of String(patch || '').split('\n')) {
    const hunkHeader = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(line);
    if (hunkHeader) {
      newLine = Number(hunkHeader[1]);
      continue;
    }
    // Everything before the first hunk header is not part of any hunk.
    if (!newLine || line.startsWith('\\')) {
      continue;
    }
    if (line.startsWith('+')) {
      addedLines.push(newLine);
      newLine += 1;
    } else if (!line.startsWith('-')) {
      // A context line (leading space, or empty) advances the new file.
      newLine += 1;
    }
  }
  return addedLines.sort((a, b) => a - b);
}

/** The static title of an `it` / `test` call, or null when it is computed. */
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

/** The `it` / `test` modifier of a call's callee expression, or null. */
function itModifierOf(calleeExpression) {
  const member =
    (ts.isCallExpression(calleeExpression) && calleeExpression.expression) ||
    (ts.isPropertyAccessExpression(calleeExpression) && calleeExpression) ||
    null;
  if (
    member &&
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
 * Every runnable `it` / `test` block of one source file: `it.each` tables
 * (name read from the outer call) and modifier forms included, `it.skip` /
 * `it.todo` left out. A block's range covers its whole call, callback
 * included, so a body edit marks the block changed.
 *
 * @param {string} sourceText Full test file source.
 * @returns {{ blocks: { startLine: number, endLine: number, name: string | null }[], parseFailed: boolean }}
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
      const isDirect =
        ts.isIdentifier(calleeExpression) &&
        (calleeExpression.text === 'it' || calleeExpression.text === 'test');
      const modifier = isDirect ? null : itModifierOf(calleeExpression);
      // The `it.each(table)` inner call of a double call is not itself a
      // test; the outer call that invokes it carries the title.
      const isInnerEachCall =
        ts.isPropertyAccessExpression(calleeExpression) && modifier === 'each';
      if (
        (isDirect || (modifier && !isInnerEachCall)) &&
        !NON_RUNNING_MODIFIERS.has(modifier ?? '')
      ) {
        blocks.push({
          startLine: lineOf(node.getStart(sourceFile)),
          endLine: lineOf(node.getEnd()),
          name: staticName(node),
        });
      }
    }
    node.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  // ts.createSourceFile never throws; a file that does not parse yields
  // parse diagnostics and a best-effort tree whose blocks cannot be trusted.
  const parseFailed = Boolean(
    /** @type {{ parseDiagnostics?: unknown[] }} */ (sourceFile).parseDiagnostics?.length,
  );
  return { blocks: parseFailed ? [] : blocks, parseFailed };
}

/**
 * One Jest `--testNamePattern` regex source matching every name: `it.each`
 * placeholders become wildcards, everything else is escaped. Returns null
 * when no name keeps enough static text to target (a bare `%s` would match
 * every test in the file, which is not a targeted repetition).
 *
 * @param {string[]} names Test titles, `it.each` templates included.
 * @returns {string | null}
 */
export function buildTestNamePattern(names) {
  const parts = [];
  for (const name of names) {
    let pattern = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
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
 * Decide whether one changed file's repetitions can target the PR's changed
 * `it` blocks. `pattern` is null when the file must be repeated whole
 * instead; `reason` names why (empty when the file is simply new, the
 * expected whole-file case).
 *
 * @param {{ status?: string, patch?: string } | null} prFile The PR files
 *   API entry, or null when the PR files are unavailable.
 * @param {string} absolutePath Path of the file on the checkout (PR head).
 * @param {{ maxChangedBlocksPerFile: number }} options
 * @returns {{ pattern: string | null, names: string[], reason: string }}
 */
export function planChangedBlocks(prFile, absolutePath, { maxChangedBlocksPerFile }) {
  if (!prFile) {
    return { pattern: null, names: [], reason: 'not in the PR files list' };
  }
  if (prFile.status === 'added' || prFile.status === 'removed') {
    return { pattern: null, names: [], reason: '' };
  }
  if (!prFile.patch) {
    return { pattern: null, names: [], reason: 'the PR diff is too large to read' };
  }
  let sourceText;
  try {
    sourceText = fs.readFileSync(absolutePath, 'utf8');
  } catch {
    return { pattern: null, names: [], reason: 'not readable on the checkout' };
  }
  const { blocks, parseFailed } = extractTestBlocks(sourceText);
  const addedLines = parsePatchAddedLines(prFile.patch);
  const names = [];
  let hasUndeterminable = false;
  if (!parseFailed) {
    for (const block of blocks) {
      if (!addedLines.some((line) => line >= block.startLine && line <= block.endLine)) {
        continue;
      }
      if (block.name === null) {
        hasUndeterminable = true;
      } else {
        names.push(block.name);
      }
    }
  }
  if (parseFailed || hasUndeterminable || names.length === 0) {
    // Some changed blocks cannot be targeted; repeating only the others would
    // under-cover the file, so repeat it whole.
    return {
      pattern: null,
      names: [],
      reason: parseFailed
        ? 'the source does not parse'
        : hasUndeterminable
          ? 'a changed it block has no static title'
          : 'no it block among the added lines',
    };
  }
  const unique = [...new Set(names)];
  if (unique.length > maxChangedBlocksPerFile) {
    return {
      pattern: null,
      names: [],
      reason: `more than ${maxChangedBlocksPerFile} changed it blocks`,
    };
  }
  const pattern = buildTestNamePattern(unique);
  if (!pattern) {
    return { pattern: null, names: [], reason: 'the changed titles are too generic to target' };
  }
  return { pattern, names: unique, reason: '' };
}
