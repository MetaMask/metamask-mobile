/* eslint-disable import-x/no-commonjs */
const baseConfig = require('./jest.config.js');

/**
 * Jest config for property tests (`*.property.test.ts?(x)`), which check a
 * rule against many generated inputs with fast-check. They run on release
 * branches only, through `yarn test:property`, and never in the unit suite.
 */
module.exports = {
  ...baseConfig,
  collectCoverageFrom: undefined,
  testPathIgnorePatterns: (baseConfig.testPathIgnorePatterns || []).filter(
    (pattern) => !pattern.includes('property'),
  ),
  testMatch: ['**/*.property.test.ts?(x)'],
  testTimeout: 120000,
  forceExit: true,
  maxWorkers: 1,
};
