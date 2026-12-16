/* eslint-disable import-x/no-commonjs */
// Provided transitively by `jest` (declared in devDependencies).
// eslint-disable-next-line import-x/no-extraneous-dependencies
const TestSequencer = require('@jest/test-sequencer').default;
const { binPackByDuration, defaultTimingsPath, loadTimings } = require('./jest-shard-plan.mjs');

/**
 * Jest TestSequencer that shards component view tests by historical duration.
 * Loaded by Jest via `testSequencer` in `jest.config.view.js`.
 */
class DurationTestSequencer extends TestSequencer {
  /**
   * @param {{ context: { config: { rootDir: string } } }[]} tests
   * @returns {Record<string, number>}
   */
  loadCurrentTimings(tests) {
    // Read through destructuring, not `process.env.X`: babel's
    // inline-environment-variables plugin would freeze a direct member read.
    const { JEST_SHARD_TIMINGS_PATH: customPath } = process.env;
    const rootDir = tests[0]?.context.config.rootDir ?? process.cwd();
    return loadTimings(customPath || defaultTimingsPath(rootDir));
  }

  /**
   * @param {any[]} tests
   * @param {{ shardIndex: number, shardCount: number }} options
   * @returns {any[]}
   */
  shard(tests, options) {
    const { shardIndex, shardCount } = options;
    if (
      !Number.isInteger(shardCount) ||
      shardCount < 1 ||
      !Number.isInteger(shardIndex) ||
      shardIndex < 1 ||
      shardIndex > shardCount
    ) {
      throw new Error(
        `Invalid shard options: shardIndex=${String(shardIndex)}, shardCount=${String(shardCount)}`,
      );
    }
    if (shardCount === 1) return [...tests];
    const bins = binPackByDuration(
      tests,
      this.loadCurrentTimings(tests),
      shardCount,
    );
    return bins[shardIndex - 1].tests;
  }

  /**
   * Runs the slowest files first within a shard when timings exist.
   *
   * @param {any[]} tests
   * @returns {any[]}
   */
  sort(tests) {
    const timings = this.loadCurrentTimings(tests);
    if (Object.keys(timings).length === 0) return super.sort(tests);
    return binPackByDuration(tests, timings, 1)[0].tests;
  }
}

module.exports = DurationTestSequencer;
