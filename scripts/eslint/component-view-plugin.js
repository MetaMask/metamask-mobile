/**
 * Checks a selector cannot express: a `{ timeout }` with no nearby comment,
 * and `jest.clearAllMocks()` when the file never resets implementations.
 *
 * Nested `findBy*` and fixed sleeps are `no-restricted-syntax` selectors in
 * eslint.config.mjs, under this plugin's re-exported rule so they can warn
 * while the error-level bans in .eslintrc.js stay errors.
 */
'use strict';

const SKILL_URL =
  'https://github.com/MetaMask/skills/blob/main/domains/testing/skills/mobile-testing/references/component-view.md';

const FIND_QUERY_NAME = /^find(?:All)?By[A-Z]/u;
const BOUNDARY_COMMENT_MIN_LENGTH = 8;

const BARE_TIMEOUT_MESSAGE = `A bare { timeout } on waitFor/findBy* is not a fix. Keep the default unless a debounce or chained query needs longer, and add a comment naming that async boundary (a comment on a shared timeout constant counts for every use). See the mobile-testing skill: ${SKILL_URL}`;

const CLEAR_ALL_MOCKS_MESSAGE = `jest.clearAllMocks() drops call history but keeps the last mockImplementation / mockResolvedValue, so a later test flakes ("Expected number of calls: N, Received: M"). Call mockReset() or jest.resetAllMocks() in beforeEach when a test changes implementations (mockRestore() / jest.restoreAllMocks() also drops that implementation). To drop call history only, mockClear() the specific mock. See the mobile-testing skill: ${SKILL_URL}`;

const EXPECT_AWAIT_FIND_MESSAGE = `Do not assert on await findBy*(...) inside expect(). The node resolves before the next render commits and can detach or go stale before the matcher runs. Await a marker that only the loaded tree renders, then re-query with getBy*; or use await waitFor(() => expect(getBy*(...)).toBeOnTheScreen()). See the mobile-testing skill: ${SKILL_URL}`;

const SYNC_READ_AFTER_AWAIT_MESSAGE = `This synchronous getBy* read asserts content that may have its own async source (a child query, a debounce, a skeleton swap) while the test only awaited a sibling element. On a loaded runner the content settles after this read and the test flakes. Await the asserted content with findBy* first, then re-query and keep the sync asserts; scope reads to the awaited element with within(). See the mobile-testing skill: ${SKILL_URL}`;

/**
 * @param {import('estree').Node | undefined | null} callee
 * @returns {string | undefined}
 */
function calleeName(callee) {
  if (!callee) {
    return undefined;
  }
  if (callee.type === 'Identifier') {
    return callee.name;
  }
  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property &&
    callee.property.type === 'Identifier'
  ) {
    return callee.property.name;
  }
  return undefined;
}

/**
 * @param {import('estree').Node} node
 * @param {(node: import('estree').Node) => void} visit
 * @returns {void}
 */
function walk(node, visit) {
  if (!node || typeof node !== 'object') {
    return;
  }
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'parent') {
      continue;
    }
    const child = node[key];
    if (Array.isArray(child)) {
      for (const entry of child) {
        if (entry && typeof entry.type === 'string') {
          walk(entry, visit);
        }
      }
    } else if (child && typeof child.type === 'string') {
      walk(child, visit);
    }
  }
}

/**
 * @param {import('eslint').SourceCode} sourceCode
 * @param {import('estree').Node} node
 * @returns {import('eslint').Scope.Scope | undefined}
 */
function scopeAt(sourceCode, node) {
  if (typeof sourceCode.getScope === 'function') {
    return sourceCode.getScope(node);
  }
  return undefined;
}

/**
 * @param {import('eslint').Scope.Scope | undefined} scope
 * @param {string} name
 * @returns {import('eslint').Scope.Variable | undefined}
 */
function findVariable(scope, name) {
  let current = scope;
  while (current) {
    const variable = current.set && current.set.get(name);
    if (variable) {
      return variable;
    }
    current = current.upper;
  }
  return undefined;
}

/**
 * @param {import('eslint').Scope.Variable | undefined} variable
 * @returns {import('estree').Node | undefined}
 */
function variableDeclarator(variable) {
  const definition = variable?.defs?.find((item) => item.type === 'Variable');
  if (definition?.node?.type === 'VariableDeclarator') {
    return definition.node;
  }
  return undefined;
}

/**
 * @param {import('eslint').Scope.Variable | undefined} variable
 * @returns {import('estree').Node | undefined}
 */
function variableDeclaration(variable) {
  const definition = variable?.defs?.find((item) => item.type === 'Variable');
  if (definition?.parent?.type === 'VariableDeclaration') {
    return definition.parent;
  }
  return variableDeclarator(variable);
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isBoundaryComment(value) {
  const text = value.replace(/\*+/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (text.length < BOUNDARY_COMMENT_MIN_LENGTH) {
    return false;
  }
  return !/^(?:eslint(?:-disable|-enable|-env)?|@ts-|istanbul|prettier-ignore)\b/u.test(
    text,
  );
}

/**
 * @param {import('estree').Comment} comment
 * @param {import('estree').Node} node
 * @param {boolean} leading
 * @returns {boolean}
 */
function commentTouchesNode(comment, node, leading) {
  if (!node.loc || !isBoundaryComment(comment.value)) {
    return false;
  }
  const line = comment.loc.end.line;
  if (line >= node.loc.start.line && line <= node.loc.end.line) {
    return true;
  }
  return leading && line === node.loc.start.line - 1;
}

/**
 * @param {import('eslint').SourceCode} sourceCode
 * @param {import('estree').Node} node
 * @param {boolean} leading
 * @returns {boolean}
 */
function nodeHasBoundaryComment(sourceCode, node, leading) {
  if (!node?.loc) {
    return false;
  }
  const comments = [
    ...sourceCode.getCommentsBefore(node),
    ...sourceCode.getCommentsAfter(node),
  ];
  if (
    node.type === 'ObjectExpression' &&
    typeof sourceCode.getCommentsInside === 'function'
  ) {
    comments.push(...sourceCode.getCommentsInside(node));
  }
  return comments.some((comment) =>
    commentTouchesNode(comment, node, leading),
  );
}

/**
 * @param {import('estree').Node} node
 * @returns {import('estree').Node}
 */
function enclosingStatement(node) {
  let current = node;
  while (current.parent) {
    const { parent } = current;
    if (
      parent.type === 'Program' ||
      parent.type === 'BlockStatement' ||
      parent.type === 'SwitchCase' ||
      parent.type === 'StaticBlock'
    ) {
      return current;
    }
    current = parent;
  }
  return current;
}

/**
 * @param {import('estree').Node} property
 * @returns {boolean}
 */
function isTimeoutProperty(property) {
  if (property.type !== 'Property' || property.computed) {
    return false;
  }
  if (property.key.type === 'Identifier') {
    return property.key.name === 'timeout';
  }
  return property.key.type === 'Literal' && property.key.value === 'timeout';
}

/**
 * @param {import('eslint').SourceCode} sourceCode
 * @param {import('estree').Node} node
 * @returns {import('estree').Node | undefined}
 */
function resolvedObjectExpression(sourceCode, node) {
  if (node.type === 'ObjectExpression') {
    return node;
  }
  if (node.type !== 'Identifier') {
    return undefined;
  }
  const declarator = variableDeclarator(
    findVariable(scopeAt(sourceCode, node), node.name),
  );
  if (declarator?.init?.type === 'ObjectExpression') {
    return declarator.init;
  }
  return undefined;
}

/**
 * @param {import('eslint').SourceCode} sourceCode
 * @param {import('estree').Property} property
 * @param {import('estree').CallExpression} call
 * @param {import('estree').Node} argument
 * @returns {boolean}
 */
function timeoutIsDocumented(sourceCode, property, call, argument) {
  const anchors = [property];
  if (property.parent?.type === 'ObjectExpression') {
    anchors.push(property.parent);
  }
  if (argument !== property.parent) {
    anchors.push(argument);
  }
  const statement = enclosingStatement(call);
  if (
    statement.loc &&
    property.loc &&
    statement.loc.start.line === property.loc.start.line
  ) {
    anchors.push(statement);
  }
  if (anchors.some((anchor) => nodeHasBoundaryComment(sourceCode, anchor, true))) {
    return true;
  }
  if (
    [call, statement].some((anchor) =>
      nodeHasBoundaryComment(sourceCode, anchor, false),
    )
  ) {
    return true;
  }
  const names = [];
  if (property.value?.type === 'Identifier') {
    names.push(property.value.name);
  }
  if (argument.type === 'Identifier') {
    names.push(argument.name);
  }
  return names.some((name) => {
    const declaration = variableDeclaration(
      findVariable(scopeAt(sourceCode, call), name),
    );
    if (!declaration?.loc) {
      return false;
    }
    return sourceCode.getCommentsBefore(declaration).some((comment) => {
      if (!isBoundaryComment(comment.value)) {
        return false;
      }
      const line = comment.loc.end.line;
      return (
        line >= declaration.loc.start.line - 2 &&
        line < declaration.loc.start.line
      );
    });
  });
}

const noBareQueryTimeout = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow a bare { timeout } on waitFor/findBy* without a comment naming the async boundary',
      url: SKILL_URL,
    },
    schema: [],
    messages: { bareTimeout: BARE_TIMEOUT_MESSAGE },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    const reported = new WeakSet();
    return {
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (name !== 'waitFor' && !FIND_QUERY_NAME.test(name ?? '')) {
          return;
        }
        for (const argument of node.arguments) {
          const objectExpression = resolvedObjectExpression(
            sourceCode,
            argument,
          );
          if (!objectExpression) {
            continue;
          }
          for (const property of objectExpression.properties) {
            if (!isTimeoutProperty(property) || reported.has(property)) {
              continue;
            }
            if (timeoutIsDocumented(sourceCode, property, node, argument)) {
              continue;
            }
            reported.add(property);
            context.report({ node: property, messageId: 'bareTimeout' });
          }
        }
      },
    };
  },
};

/**
 * @param {import('estree').Node} node
 * @returns {boolean}
 */
function isJestClearAllMocks(node) {
  return (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.object.type === 'Identifier' &&
    node.callee.object.name === 'jest' &&
    node.callee.property.type === 'Identifier' &&
    node.callee.property.name === 'clearAllMocks'
  );
}

/**
 * @param {import('estree').Node} node
 * @returns {boolean}
 */
function isImplementationReset(node) {
  if (
    node.type !== 'CallExpression' ||
    node.callee.type !== 'MemberExpression' ||
    node.callee.computed ||
    node.callee.property.type !== 'Identifier'
  ) {
    return false;
  }
  const { name } = node.callee.property;
  if (name === 'mockReset' || name === 'mockRestore') {
    return true;
  }
  return (
    (name === 'resetAllMocks' || name === 'restoreAllMocks') &&
    node.callee.object.type === 'Identifier' &&
    node.callee.object.name === 'jest'
  );
}

const noClearAllMocksWithoutReset = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow jest.clearAllMocks() unless the file also resets mock implementations',
      url: SKILL_URL,
    },
    schema: [],
    messages: { clearAllMocks: CLEAR_ALL_MOCKS_MESSAGE },
  },
  create(context) {
    return {
      'Program:exit'(program) {
        /** @type {import('estree').Node[]} */
        const clears = [];
        let hasReset = false;
        walk(program, (node) => {
          if (isJestClearAllMocks(node)) {
            clears.push(node);
          }
          if (isImplementationReset(node)) {
            hasReset = true;
          }
        });
        if (hasReset) {
          return;
        }
        for (const node of clears) {
          context.report({ node, messageId: 'clearAllMocks' });
        }
      },
    };
  },
};

/**
 * @param {import('estree').Node} node
 * @returns {boolean}
 */
function containsFindQueryCall(node) {
  let found = false;
  walk(node, (child) => {
    if (child.type === 'CallExpression' && FIND_QUERY_NAME.test(calleeName(child.callee) ?? '')) {
      found = true;
    }
  });
  return found;
}

const noExpectAwaitFind = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow expect(await findBy*(...)) — the awaited node can detach before the matcher runs',
      url: SKILL_URL,
    },
    schema: [],
    messages: {
      awaitFind: EXPECT_AWAIT_FIND_MESSAGE,
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (calleeName(node.callee) !== 'expect') {
          return;
        }
        for (const argument of node.arguments) {
          walk(argument, (child) => {
            if (
              child.type === 'AwaitExpression' &&
              containsFindQueryCall(child.argument)
            ) {
              context.report({ node: child, messageId: 'awaitFind' });
            }
          });
        }
      },
    };
  },
};

const GET_QUERY_NAME = /^(?:get|getAll)By[A-Z]/u;
const CONTENT_MATCHER_NAME = /^toHave(?:TextContent|DisplayValue|Prop|Style)$/u;
const WINDOW_CLOSER_NAMES = new Set([
  'act',
  'waitFor',
  'waitUntil',
  'render',
  'renderHook',
  'unmount',
  'fireEvent',
  'userEvent',
]);
// `fireEvent.press(...)` and `userEvent.type(...)` are member calls; their
// object names close the window too.
const WINDOW_CLOSER_OBJECTS = new Set(['fireEvent', 'userEvent']);

/**
 * @param {import('estree').Node} node
 * @returns {boolean}
 */
function isFunctionLike(node) {
  return (
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'FunctionExpression' ||
    node.type === 'FunctionDeclaration'
  );
}

/**
 * Walk with a prune hook so a subtree (a nested callback body) can be
 * excluded from the parent's scan and handled on its own terms.
 *
 * @param {import('estree').Node} node
 * @param {(node: import('estree').Node) => void} visit
 * @param {(node: import('estree').Node) => boolean} prune
 * @returns {void}
 */
function walkPruned(node, visit, prune) {
  if (!node || typeof node !== 'object') {
    return;
  }
  visit(node);
  if (prune(node)) {
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent') {
      continue;
    }
    const child = node[key];
    if (Array.isArray(child)) {
      for (const entry of child) {
        if (entry && typeof entry.type === 'string') {
          walkPruned(entry, visit, prune);
        }
      }
    } else if (child && typeof child.type === 'string') {
      walkPruned(child, visit, prune);
    }
  }
}

/**
 * Whether a subtree contains a `within(...)` call, which scopes the sync
 * reads inside it to an element the test already held.
 *
 * @param {import('estree').Node} node
 * @returns {boolean}
 */
function containsWithinCall(node) {
  let found = false;
  walk(node, (child) => {
    if (child.type === 'CallExpression' && calleeName(child.callee) === 'within') {
      found = true;
    }
  });
  return found;
}

/**
 * Whether a sync `query.getBy*(...)` reads through a variable that was
 * initialized from `within(...)`, like `const row = within(await findBy*())`
 * — those reads are already scoped to an element the test awaited.
 *
 * @param {import('eslint').SourceCode} sourceCode
 * @param {import('estree').CallExpression} call
 * @returns {boolean}
 */
function isWithinBoundQuery(sourceCode, call) {
  const { callee } = call;
  if (
    callee.type !== 'MemberExpression' ||
    callee.computed ||
    callee.object.type !== 'Identifier'
  ) {
    return false;
  }
  const declarator = variableDeclarator(
    findVariable(scopeAt(sourceCode, call), callee.object.name),
  );
  const init = declarator?.init;
  return init?.type === 'CallExpression' && calleeName(init.callee) === 'within';
}

/**
 * Whether one statement opens the await window (an awaited findBy or waitFor
 * of its own) or closes it (an interaction or explicit wait, which restarts
 * causality). Callback bodies are pruned: they run at their own time and
 * never open or close the enclosing statement's window.
 *
 * @param {import('estree').Node} statement
 * @returns {{ opensAwait: boolean, closesWindow: boolean }}
 */
function classifyStatement(statement) {
  let opensAwait = false;
  let closesWindow = false;
  walkPruned(
    statement,
    (node) => {
      if (node.type === 'CallExpression') {
        const name = calleeName(node.callee);
        const objectName =
          node.callee.type === 'MemberExpression' &&
          node.callee.object.type === 'Identifier'
            ? node.callee.object.name
            : '';
        if (WINDOW_CLOSER_NAMES.has(name ?? '') || WINDOW_CLOSER_OBJECTS.has(objectName)) {
          closesWindow = true;
        }
      }
      if (node.type === 'AwaitExpression' && containsFindQueryCall(node.argument)) {
        opensAwait = true;
      }
    },
    isFunctionLike,
  );
  return { opensAwait, closesWindow };
}

const noSyncReadAfterAwait = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow synchronous getBy* content reads after awaiting a sibling element',
      url: SKILL_URL,
    },
    schema: [],
    messages: { syncReadAfterAwait: SYNC_READ_AFTER_AWAIT_MESSAGE },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    /**
     * Flag sync getBy* content assertions in one statement while the await
     * window is open. Nested callback bodies are pruned: they run at their
     * own time and never inherit the window.
     *
     * @param {import('estree').Node} statement
     * @returns {void}
     */
    const reportStatement = (statement) => {
      walkPruned(
        statement,
        (node) => {
          if (node.type !== 'CallExpression' || calleeName(node.callee) !== 'expect') {
            return;
          }
          // expect(x).matcher(...) — the expect call is the object of the
          // member expression the matcher is called on.
          const matcherName =
            node.parent?.type === 'MemberExpression' &&
            node.parent.parent?.type === 'CallExpression' &&
            node.parent.parent.callee === node.parent
              ? calleeName(node.parent.parent.callee)
              : '';
          if (!CONTENT_MATCHER_NAME.test(matcherName ?? '')) {
            return;
          }
          for (const argument of node.arguments) {
            walk(argument, (child) => {
              if (
                child.type !== 'CallExpression' ||
                !GET_QUERY_NAME.test(calleeName(child.callee) ?? '')
              ) {
                return;
              }
              if (
                containsWithinCall(argument) ||
                isWithinBoundQuery(sourceCode, child)
              ) {
                return;
              }
              context.report({ node: child, messageId: 'syncReadAfterAwait' });
            });
          }
        },
        isFunctionLike,
      );
    };

    /**
     * Scan one function-like node's body with a fresh window: a callback runs
     * at its own time and never inherits the enclosing window.
     *
     * @param {import('estree').Node} node
     * @returns {void}
     */
    const scanFunctionBody = (node) => {
      if (node.body?.type === 'BlockStatement') {
        scanSequence(node.body.body, { open: false });
      }
    };

    /**
     * Recurse into one statement's nested blocks and callback bodies. Blocks
     * share the window; callbacks start fresh.
     *
     * @param {import('estree').Node} statement
     * @param {{ open: boolean }} state
     * @returns {void}
     */
    const scanStatement = (statement, state) => {
      if (isFunctionLike(statement)) {
        scanFunctionBody(statement);
        return;
      }
      switch (statement.type) {
        case 'BlockStatement':
          scanSequence(statement.body, state);
          return;
        case 'IfStatement':
          scanStatement(statement.consequent, state);
          if (statement.alternate) scanStatement(statement.alternate, state);
          return;
        case 'ForStatement':
        case 'ForInStatement':
        case 'ForOfStatement':
        case 'WhileStatement':
        case 'DoWhileStatement':
          scanStatement(statement.body, state);
          return;
        case 'TryStatement':
          scanStatement(statement.block, state);
          if (statement.handler) scanStatement(statement.handler.body, state);
          if (statement.finalizer) scanStatement(statement.finalizer, state);
          return;
        case 'SwitchStatement':
          for (const switchCase of statement.cases) {
            scanSequence(switchCase.consequent, state);
          }
          return;
        case 'LabeledStatement':
          scanStatement(statement.body, state);
          return;
        default:
          // Function bodies nested in the statement's expressions (a
          // `beforeEach(() => {...})`, a callback argument) run on their own.
          walkPruned(
            statement,
            (child) => {
              if (isFunctionLike(child)) {
                scanFunctionBody(child);
              }
            },
            isFunctionLike,
          );
      }
    };

    /**
     * Scan one statement list as a sequence: the await window opens on an
     * awaited findBy or waitFor and closes on an interaction or explicit
     * wait.
     *
     * @param {import('estree').Node[]} statements
     * @param {{ open: boolean }} state
     * @returns {void}
     */
    const scanSequence = (statements, state) => {
      for (const statement of statements) {
        const { opensAwait, closesWindow } = classifyStatement(statement);
        if (state.open && !closesWindow) {
          reportStatement(statement);
        }
        if (closesWindow) {
          state.open = false;
        } else if (opensAwait) {
          state.open = true;
        }
        scanStatement(statement, state);
      }
    };

    return {
      'Program:exit'(program) {
        scanSequence(program.body, { open: false });
      },
    };
  },
};

module.exports = {
  meta: {
    name: 'component-view',
    version: '1.0.0',
  },
  rules: {
    'no-restricted-syntax': require('eslint/use-at-your-own-risk').builtinRules.get(
      'no-restricted-syntax',
    ),
    'no-bare-query-timeout': noBareQueryTimeout,
    'no-clear-all-mocks-without-reset': noClearAllMocksWithoutReset,
    'no-expect-await-find': noExpectAwaitFind,
    'no-sync-read-after-await': noSyncReadAfterAwait,
  },
};
