import {
  computeMedian,
  computeShardingSplit,
  planShards,
  binPackShards,
  timingLookupKey,
  baseSpecPath,
} from './e2e-timing-shards.mjs';

describe('e2e-timing-shards', () => {
  describe('computeShardingSplit (equal-count fallback)', () => {
    const files = ['a.spec.ts', 'b.spec.ts', 'c.spec.ts', 'd.spec.ts'];

    it('slices alphabetically by count', () => {
      expect(computeShardingSplit(files, 1, 2)).toEqual([
        'a.spec.ts',
        'b.spec.ts',
      ]);
      expect(computeShardingSplit(files, 2, 2)).toEqual([
        'c.spec.ts',
        'd.spec.ts',
      ]);
    });

    it('can put both long files on one shard when sorted together', () => {
      // Equal-count ignores duration — both "long-*" land on shard 1.
      const longFirst = [
        'long-a.spec.ts',
        'long-b.spec.ts',
        'short-c.spec.ts',
        'short-d.spec.ts',
      ];
      expect(computeShardingSplit(longFirst, 1, 2)).toEqual([
        'long-a.spec.ts',
        'long-b.spec.ts',
      ]);
    });
  });

  describe('planShards / binPackShards (LPT)', () => {
    const files = [
      'tests/smoke-appium/long-a.spec.ts',
      'tests/smoke-appium/long-b.spec.ts',
      'tests/smoke-appium/short-c.spec.ts',
      'tests/smoke-appium/short-d.spec.ts',
    ];

    const timings = {
      'tests/smoke-appium/long-a.spec.ts': { android: 300, ios: 400 },
      'tests/smoke-appium/long-b.spec.ts': { android: 300, ios: 400 },
      'tests/smoke-appium/short-c.spec.ts': { android: 10, ios: 20 },
      'tests/smoke-appium/short-d.spec.ts': { android: 10, ios: 20 },
    };

    it('does not put both long-running files on the same shard', () => {
      const shards = planShards(files, timings, 'android', 2);

      const longFiles = new Set([
        'tests/smoke-appium/long-a.spec.ts',
        'tests/smoke-appium/long-b.spec.ts',
      ]);

      for (const shard of shards) {
        const longsHere = shard.files.filter((f) => longFiles.has(f));
        expect(longsHere.length).toBe(1);
      }

      expect(shards[0].totalDuration).toBe(310);
      expect(shards[1].totalDuration).toBe(310);
    });

    it('returns the same assignment via binPackShards per split', () => {
      const shards = planShards(files, timings, 'android', 2);
      expect(binPackShards(files, timings, 'android', 1, 2)).toEqual(
        shards[0].files,
      );
      expect(binPackShards(files, timings, 'android', 2, 2)).toEqual(
        shards[1].files,
      );
    });

    it('uses platform-specific durations', () => {
      const android = planShards(files, timings, 'android', 2);
      const ios = planShards(files, timings, 'ios', 2);

      expect(android[0].totalDuration).toBe(310);
      expect(ios[0].totalDuration).toBe(420);
    });

    const perpsFiles = [
      'tests/smoke-appium/perps/perps-add-funds.spec.ts',
      'tests/smoke-appium/perps/perps-edit-tpsl-trigger.spec.ts',
      'tests/smoke-appium/perps/perps-limit-long-fill.spec.ts',
      'tests/smoke-appium/perps/perps-limit-order-cancel.spec.ts',
      'tests/smoke-appium/perps/perps-limit-order-no-fill.spec.ts',
      'tests/smoke-appium/perps/perps-limit-short-fill.spec.ts',
      'tests/smoke-appium/perps/perps-position-liquidation.spec.ts',
      'tests/smoke-appium/perps/perps-position-stop-loss.spec.ts',
      'tests/smoke-appium/perps/perps-short-liquidation.spec.ts',
      'tests/smoke-appium/perps/perps-short-stop-loss.spec.ts',
      'tests/smoke-appium/perps/perps-take-profit-trigger.spec.ts',
      'tests/smoke-appium/perps/perps-withdraw.spec.ts',
    ];

    const shardOf = (
      shards: { index: number; files: string[] }[],
      specName: string,
    ) =>
      shards.find((shard) => shard.files.some((file) => file.endsWith(specName)))
        ?.index;

    it('moves tied iOS take-profit onto shard 3 and position-stop-loss onto shard 1', () => {
      const shards = planShards(perpsFiles, {}, 'ios', 3);

      expect(shardOf(shards, 'perps-take-profit-trigger.spec.ts')).toBe(3);
      expect(shardOf(shards, 'perps-withdraw.spec.ts')).toBe(2);
      expect(shardOf(shards, 'perps-position-stop-loss.spec.ts')).toBe(1);
      expect(shardOf(shards, 'perps-limit-order-cancel.spec.ts')).toBe(2);
      expect(shards.every((shard) => shard.files.length === 4)).toBe(true);
      expect(shards.map((shard) => shard.totalDuration)).toEqual([240, 240, 240]);
    });

    it('moves tied iOS contact-syncing onto shard 2', () => {
      const accountsFiles = [
        'tests/smoke-appium/accounts/account-syncing-settings-toggle.spec.ts',
        'tests/smoke-appium/accounts/add-and-rename-accounts.spec.ts',
        'tests/smoke-appium/accounts/contact-syncing.spec.ts',
        'tests/smoke-appium/accounts/create-wallet-account.spec.ts',
      ];
      const shards = planShards(accountsFiles, {}, 'ios', 2);

      expect(shardOf(shards, 'contact-syncing.spec.ts')).toBe(2);
      expect(shardOf(shards, 'create-wallet-account.spec.ts')).toBe(1);
    });

    it('moves tied Android perps keypad-done onto shard 3', () => {
      const androidPerpsFiles = [
        ...perpsFiles,
        'tests/smoke-appium/perps/perps-order-amount-keypad-done.spec.ts',
      ].sort();
      const shards = planShards(androidPerpsFiles, {}, 'android', 3);

      expect(shardOf(shards, 'perps-order-amount-keypad-done.spec.ts')).toBe(3);
    });

    it('leaves measured iOS perps timings on the LPT shard', () => {
      const shards = planShards(
        perpsFiles,
        {
          'tests/smoke-appium/perps/perps-take-profit-trigger.spec.ts': {
            ios: 189,
          },
          'tests/smoke-appium/perps/perps-withdraw.spec.ts': { ios: 56 },
        },
        'ios',
        3,
      );

      expect(shardOf(shards, 'perps-take-profit-trigger.spec.ts')).toBe(1);
    });

    it('does not apply the iOS perps tie swap on Android', () => {
      const shards = planShards(perpsFiles, {}, 'android', 3);

      expect(shardOf(shards, 'perps-take-profit-trigger.spec.ts')).toBe(2);
      expect(shardOf(shards, 'perps-withdraw.spec.ts')).toBe(3);
    });

    it('uses median fallback for files without timings', () => {
      const withUnknown = [...files, 'tests/smoke-appium/unknown.spec.ts'];
      const shards = planShards(withUnknown, timings, 'android', 2);
      const all = shards.flatMap((s) => s.files);
      expect(all).toContain('tests/smoke-appium/unknown.spec.ts');
      expect(all).toHaveLength(5);
    });
  });

  describe('helpers', () => {
    it('normalize path separators for timing keys', () => {
      expect(timingLookupKey('tests\\smoke-appium\\a.spec.ts')).toBe(
        'tests/smoke-appium/a.spec.ts',
      );
    });

    it('maps flakiness retry copies back to the original spec', () => {
      expect(baseSpecPath('tests/smoke-appium/foo-retry-1.spec.ts')).toBe(
        'tests/smoke-appium/foo.spec.ts',
      );
      expect(baseSpecPath('tests/smoke-appium/foo.spec.ts')).toBe(
        'tests/smoke-appium/foo.spec.ts',
      );
    });

    it('treats a failed retry as a failed base for re-run filtering', () => {
      const splitFiles = [
        'tests/smoke-appium/foo.spec.ts',
        'tests/smoke-appium/bar.spec.ts',
      ];
      const passed = ['tests/smoke-appium/foo.spec.ts', 'tests/smoke-appium/bar.spec.ts'];
      const failed = ['tests/smoke-appium/foo-retry-1.spec.ts'];

      const failedBases = new Set(failed.map(baseSpecPath));
      const passedBases = new Set(
        passed.map(baseSpecPath).filter((base) => !failedBases.has(base)),
      );
      const testsToRerun = splitFiles.filter(
        (testPath) => !passedBases.has(baseSpecPath(testPath)),
      );

      expect(testsToRerun).toEqual(['tests/smoke-appium/foo.spec.ts']);
    });

    it('computeMedian', () => {
      expect(computeMedian([])).toBe(60);
      expect(computeMedian([10])).toBe(10);
      expect(computeMedian([10, 30])).toBe(20);
      expect(computeMedian([10, 20, 30])).toBe(20);
    });
  });
});
