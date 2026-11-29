/**
 * Spacing grid checks for app code, shared by Oxlint (the runner that enforces
 * them, through `jsPlugins` in .oxlintrc.json) and by ESLint in
 * scripts/eslint-restricted-syntax-fences.test.ts. The rules use only the
 * standard `create(context)` plugin API, so the same file runs under both.
 *
 * `spacing-grid` registers one listener per esquery selector, the way core
 * `no-restricted-syntax` does, but owns its selectors so no runner has to
 * pass them in as rule options.
 */
'use strict';

// Spacing sits on the 4px grid (Design Brain SP-S5). Selectors match on the
// literal's source text: a number is a multiple of 4 when its last two digits
// are, so OFF_GRID needs no arithmetic. Arbitrary values only count when they
// start with a number, so calc() and var() layouts are not flagged. The
// ConditionalExpression selectors cover the two result branches of a spacing
// ternary, e.g. paddingTop: expanded ? 22 : 0.
const SPACING_KEY =
  '/^(margin|padding)(Top|Right|Bottom|Left|Horizontal|Vertical|Start|End|(Inline|Block)(Start|End)?)?$|^(row|column)?[Gg]ap$/';
const OFF_GRID_NUMBER =
  '/^(?!(\\d*[02468][048]|\\d*[13579][26]|[048])$)\\d+(\\.\\d+)?$/';
const ARBITRARY_SPACING_CLASS =
  '/(^|[\\s:!])-?((m|p)[trblxyse]?|gap(-[xy])?)-\\[-?\\d/';
const CLASS_ATTRIBUTE = '/^(className|twClassName)$/';
const OFF_GRID_MESSAGE =
  'Spacing is off the 4px grid. Use a multiple of 4, or a Tailwind class or Box spacing prop (1 = 4px). A 2px half-step or optical offset needs an eslint-disable comment that says why.';
const ARBITRARY_SPACING_MESSAGE =
  'Arbitrary spacing values like p-[15px] skip the 4px grid. Use a spacing step (p-4 = 16px, p-0.5 = 2px). An optical offset needs an eslint-disable comment that says why.';
const SPACING_GRID_SELECTORS = [
  {
    selector: `Property[key.name=${SPACING_KEY}] > Literal[raw=${OFF_GRID_NUMBER}]`,
    messageId: 'offGrid',
  },
  {
    selector: `Property[key.name=${SPACING_KEY}] > UnaryExpression > Literal[raw=${OFF_GRID_NUMBER}]`,
    messageId: 'offGrid',
  },
  {
    selector: `Property[key.name=${SPACING_KEY}] > ConditionalExpression > Literal[raw=${OFF_GRID_NUMBER}]`,
    messageId: 'offGrid',
  },
  {
    selector: `Property[key.name=${SPACING_KEY}] > ConditionalExpression > UnaryExpression > Literal[raw=${OFF_GRID_NUMBER}]`,
    messageId: 'offGrid',
  },
  {
    selector: `JSXAttribute[name.name=${CLASS_ATTRIBUTE}] Literal[value=${ARBITRARY_SPACING_CLASS}]`,
    messageId: 'arbitrarySpacing',
  },
  {
    selector: `JSXAttribute[name.name=${CLASS_ATTRIBUTE}] TemplateElement[value.raw=${ARBITRARY_SPACING_CLASS}]`,
    messageId: 'arbitrarySpacing',
  },
  {
    selector: `CallExpression[callee.object.name='tw'] Literal[value=${ARBITRARY_SPACING_CLASS}]`,
    messageId: 'arbitrarySpacing',
  },
  {
    selector: `CallExpression[callee.object.name='tw'] TemplateElement[value.raw=${ARBITRARY_SPACING_CLASS}]`,
    messageId: 'arbitrarySpacing',
  },
  {
    selector: `TaggedTemplateExpression[tag.name='tw'] TemplateElement[value.raw=${ARBITRARY_SPACING_CLASS}]`,
    messageId: 'arbitrarySpacing',
  },
];

const SPACING_RULE_ID = 'design-system/spacing-grid';

const MISSING_REASON_MESSAGE = `An eslint-disable for ${SPACING_RULE_ID} needs a reason: add "-- <why>" after the rule name.`;

const spacingGridDisableReason = {
  meta: {
    type: 'problem',
    docs: {
      description: `Require a description on eslint-disable comments for ${SPACING_RULE_ID}`,
    },
    schema: [],
    messages: { missingReason: MISSING_REASON_MESSAGE },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    return {
      Program() {
        // getDisableDirectives() parses comments the same way ESLint does
        // when it applies them, so the rule list and description match.
        const { directives } = sourceCode.getDisableDirectives();
        for (const directive of directives) {
          if (directive.type === 'enable') {
            continue;
          }
          const namesSpacingGrid = directive.value
            .split(',')
            .some((entry) => entry.trim() === SPACING_RULE_ID);
          if (namesSpacingGrid && directive.justification.trim() === '') {
            context.report({ node: directive.node, messageId: 'missingReason' });
          }
        }
      },
    };
  },
};


const spacingGrid = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Keep margin, padding and gap on the 4px grid in style objects and Tailwind classes',
    },
    schema: [],
    messages: {
      offGrid: OFF_GRID_MESSAGE,
      arbitrarySpacing: ARBITRARY_SPACING_MESSAGE,
    },
  },
  create(context) {
    const listeners = {};
    for (const { selector, messageId } of SPACING_GRID_SELECTORS) {
      listeners[selector] = (node) => context.report({ node, messageId });
    }
    return listeners;
  },
};

module.exports = {
  meta: {
    name: 'design-system',
    version: '1.0.0',
  },
  rules: {
    'spacing-grid': spacingGrid,
    'spacing-grid-disable-reason': spacingGridDisableReason,
  },
};
