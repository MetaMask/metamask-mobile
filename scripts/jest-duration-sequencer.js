/* eslint-disable import-x/no-commonjs */
// Provided transitively by `jest` (declared in devDependencies).
// eslint-disable-next-line import-x/no-extraneous-dependencies
const TestSequencer = require('@jest/test-sequencer').default;
const { binPackByDuration, defaultTimingsPath, loadTimings } = require('./jest-shard-plan.mjs');

/**
 * Shards component view tests by historical duration. Loaded by Jest via
 * `testSequencer` in `jest.config.view.js`.
 */
class DurationTestSequencer extends TestSequencer {
  loadCurrentTimings(tests) {
    // Destructured on purpose: babel's inline-environment-variables plugin
    // would freeze a direct `process.env.X` read at transform time.
    const { JEST_SHARD_TIMINGS_PATH: customPath } = process.env;
    const rootDir = tests[0]?.context.config.rootDir ?? process.cwd();
    return loadTimings(customPath || defaultTimingsPath(rootDir));
  }

  shard(tests, { shardIndex, shardCount }) {
    if (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > shardCount) {
      throw new Error(`shardIndex must be between 1 and ${shardCount}, got ${shardIndex}`);
    }
    const bins = binPackByDuration(tests, this.loadCurrentTimings(tests), shardCount);
    return bins[shardIndex - 1].tests;
  }

  /** Runs the slowest files first within a shard when timings exist. */
  sort(tests) {
    const timings = this.loadCurrentTimings(tests);
    if (Object.keys(timings).length === 0) return super.sort(tests);
    return binPackByDuration(tests, timings, 1)[0].tests;
  }
}

module.exports = DurationTestSequencer;
