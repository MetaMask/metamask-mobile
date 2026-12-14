import { ScenarioContext, ScenarioPhase } from '../types';
import { SCENARIO_001_LOCATORS } from './locators';
import { hasPositiveNumericValue, scenario001 } from './scenario';

const [walletSwap, gridSwap] = SCENARIO_001_LOCATORS.openSwaps;

function createContext(): {
  context: ScenarioContext;
  clicks: string[];
  waits: { testIds: readonly string[]; timeoutMs: number }[];
  typeTestId: jest.Mock;
} {
  const clicks: string[] = [];
  const waits: { testIds: readonly string[]; timeoutMs: number }[] = [];
  const typeTestId = jest.fn();
  let timestamp = 100;

  const context: ScenarioContext = {
    log: jest.fn(),
    clickTestId: (testId) => clicks.push(testId),
    clickNetworkPillIfPresent: async (testId) => {
      clicks.push(testId);
    },
    typeTestId,
    waitForTestId: (testId, timeoutMs) =>
      waits.push({ testIds: [testId], timeoutMs }),
    waitForVisibleTestId: async (testIds, timeoutMs) => {
      waits.push({ testIds, timeoutMs });
      return context.findVisibleTestId(testIds) ?? testIds[0];
    },
    getVisibleText: (testId) =>
      testId === SCENARIO_001_LOCATORS.sourceAmountInput
        ? '0 ETH'
        : '1.25 USDC',
    getExactScreenText: () => 'ETH',
    findVisibleTestId: () => null,
    delay: async () => undefined,
    now: () => timestamp,
    measurePhase: async (name, action): Promise<ScenarioPhase> => {
      const startedAt = timestamp;
      await action();
      timestamp += 10;
      return { name, startedAt, endedAt: timestamp, durationMs: 10 };
    },
  };

  return { context, clicks, waits, typeTestId };
}

describe('Scenario 001', () => {
  it.each([
    ['1.25 USDC', true],
    ['0 USDC', false],
    ['Select amount', false],
    [null, false],
  ])('detects a positive quote in %s', (text, expected) => {
    const result = hasPositiveNumericValue(text);

    expect(result).toBe(expected);
  });

  it('executes the deterministic quote flow', async () => {
    const { context, clicks, waits, typeTestId } = createContext();

    const result = await scenario001.run(context);

    expect(scenario001.startingTestIds).toEqual([walletSwap, gridSwap]);
    expect(result.phases.map(({ name }) => name)).toEqual([
      'open-swaps',
      'select-destination',
      'fetch-first-quote',
    ]);
    expect(clicks).toEqual([
      walletSwap,
      SCENARIO_001_LOCATORS.destinationTokenSelector,
      SCENARIO_001_LOCATORS.allNetworks,
      SCENARIO_001_LOCATORS.ethereumUsdc,
      SCENARIO_001_LOCATORS.sourceAmountInput,
      SCENARIO_001_LOCATORS.keypadDigitOne,
    ]);
    expect(typeTestId).toHaveBeenCalledWith(
      SCENARIO_001_LOCATORS.tokenSearch,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    );
    expect(waits).toContainEqual({
      testIds: [SCENARIO_001_LOCATORS.ethereumUsdc],
      timeoutMs: 15_000,
    });
    expect(result.preconditions).toEqual({
      walletUnlocked: true,
      sourceAmountInitiallyEmpty: true,
      sourceTokenText: 'ETH',
      destinationToken: 'USDC',
      destinationSelection: 'contract-address-search',
      sourceAmount: '1',
    });
  });

  it('uses the action-grid Wallet layout when it is visible', async () => {
    const { context, clicks } = createContext();
    context.findVisibleTestId = (testIds): string | null =>
      testIds.includes(gridSwap) ? gridSwap : null;

    await scenario001.run(context);

    expect(clicks[0]).toBe(gridSwap);
  });

  it('does not select a token or enter an amount when the Ethereum result is missing', async () => {
    const { context, clicks } = createContext();
    const waitForVisibleTestId = context.waitForVisibleTestId;
    context.waitForVisibleTestId = async (
      testIds,
      timeoutMs,
    ): Promise<string> => {
      if (testIds.includes(SCENARIO_001_LOCATORS.ethereumUsdc)) {
        throw new Error('Ethereum USDC is not visible');
      }
      return waitForVisibleTestId(testIds, timeoutMs);
    };

    await expect(scenario001.run(context)).rejects.toThrow(
      'Ethereum USDC is not visible',
    );
    expect(clicks).toEqual([
      walletSwap,
      SCENARIO_001_LOCATORS.destinationTokenSelector,
      SCENARIO_001_LOCATORS.allNetworks,
    ]);
  });

  it('rejects a prepopulated source amount before selecting a destination', async () => {
    const { context, clicks } = createContext();
    context.getVisibleText = () => '1 ETH';

    await expect(scenario001.run(context)).rejects.toThrow(
      'Expected an empty source amount before measurement',
    );
    expect(clicks).toEqual([walletSwap]);
  });

  it('rejects a non-ETH source token', async () => {
    const { context } = createContext();
    context.getExactScreenText = () => 'POL';

    await expect(scenario001.run(context)).rejects.toThrow(
      'Expected ETH as the source token',
    );
  });

  it('fails when a positive quote does not appear before the deadline', async () => {
    const { context } = createContext();
    let nowCalls = 0;
    context.getVisibleText = () => null;
    context.now = () => {
      nowCalls += 1;
      return nowCalls === 1 ? 0 : 30_001;
    };

    await expect(scenario001.run(context)).rejects.toThrow(
      'First quote did not become visible within 30000ms',
    );
  });

  it('returns from Swaps to Wallet after measurement', async () => {
    const { context, clicks, waits } = createContext();
    const visibleTestIds = new Set<string>([SCENARIO_001_LOCATORS.swapsBack]);
    context.findVisibleTestId = (testIds): string | null =>
      testIds.find((testId) => visibleTestIds.has(testId)) ?? null;
    context.clickTestId = (testId): void => {
      clicks.push(testId);
      if (testId === SCENARIO_001_LOCATORS.swapsBack) {
        visibleTestIds.delete(SCENARIO_001_LOCATORS.swapsBack);
        visibleTestIds.add(walletSwap);
      }
    };

    await scenario001.restoreAppState(context);

    expect(clicks).toEqual([SCENARIO_001_LOCATORS.swapsBack]);
    expect(waits).toContainEqual({
      testIds: SCENARIO_001_LOCATORS.openSwaps,
      timeoutMs: 15_000,
    });
  });

  it('closes the token selector before returning to Wallet', async () => {
    const { context, clicks, waits } = createContext();
    const visibleTestIds = new Set<string>([
      SCENARIO_001_LOCATORS.tokenSelectorBack,
    ]);
    context.findVisibleTestId = (testIds): string | null =>
      testIds.find((testId) => visibleTestIds.has(testId)) ?? null;
    context.clickTestId = (testId): void => {
      clicks.push(testId);
      if (testId === SCENARIO_001_LOCATORS.tokenSelectorBack) {
        visibleTestIds.delete(SCENARIO_001_LOCATORS.tokenSelectorBack);
        visibleTestIds.add(SCENARIO_001_LOCATORS.swapsBack);
      } else if (testId === SCENARIO_001_LOCATORS.swapsBack) {
        visibleTestIds.delete(SCENARIO_001_LOCATORS.swapsBack);
        visibleTestIds.add(gridSwap);
      }
    };

    await scenario001.restoreAppState(context);

    expect(clicks).toEqual([
      SCENARIO_001_LOCATORS.tokenSelectorBack,
      SCENARIO_001_LOCATORS.swapsBack,
    ]);
    expect(waits).toEqual([
      { testIds: [SCENARIO_001_LOCATORS.swapsBack], timeoutMs: 10_000 },
      { testIds: SCENARIO_001_LOCATORS.openSwaps, timeoutMs: 15_000 },
    ]);
  });

  it.each([walletSwap, gridSwap])(
    'does not navigate when Wallet shows %s',
    async (testId) => {
      const { context, clicks, waits } = createContext();
      context.findVisibleTestId = (testIds): string | null =>
        testIds.includes(testId) ? testId : null;

      await scenario001.restoreAppState(context);

      expect(clicks).toEqual([]);
      expect(waits).toEqual([]);
    },
  );

  it('fails restoration when neither Wallet nor a known Swaps screen is visible', async () => {
    const { context } = createContext();

    await expect(scenario001.restoreAppState(context)).rejects.toThrow(
      'Could not identify the Swaps or Wallet screen',
    );
  });
});
