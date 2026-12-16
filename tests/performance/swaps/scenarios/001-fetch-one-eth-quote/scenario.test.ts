import { ScenarioContext, ScenarioPhase } from '../types';
import { SCENARIO_001_LOCATORS } from './locators';
import { hasPositiveNumericValue, scenario001 } from './scenario';

const [walletSwap, gridSwap] = SCENARIO_001_LOCATORS.openSwaps;

function createContext(): {
  context: ScenarioContext;
  clicks: string[];
} {
  const clicks: string[] = [];
  let timestamp = 100;

  const context: ScenarioContext = {
    log: jest.fn(),
    clickTestId: (testId) => clicks.push(testId),
    clickTestIdAbove: jest.fn(),
    clickButtonByLabel: jest.fn(async () => undefined),
    clickNetworkPillIfPresent: async () => undefined,
    typeTestId: jest.fn(),
    waitForTestId: jest.fn(),
    waitForVisibleTestId: async (testIds) => testIds[0],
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

  return { context, clicks };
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

  it('records the benchmark phases and preconditions', async () => {
    const { context } = createContext();

    const result = await scenario001.run(context, walletSwap);

    expect(result.phases.map(({ name }) => name)).toEqual([
      'open-swaps',
      'select-destination',
      'fetch-first-quote',
    ]);
    expect(result.preconditions).toEqual({
      walletUnlocked: true,
      sourceAmountInitiallyEmpty: true,
      sourceTokenText: 'ETH',
      destinationToken: 'USDC',
      destinationSelection: 'contract-address-search',
      sourceAmount: '1',
    });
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

    await expect(scenario001.run(context, walletSwap)).rejects.toThrow(
      'Ethereum USDC is not visible',
    );
    expect(clicks).not.toContain(SCENARIO_001_LOCATORS.ethereumUsdc);
    expect(context.clickButtonByLabel).not.toHaveBeenCalled();
  });

  it('rejects a prepopulated source amount before selecting a destination', async () => {
    const { context, clicks } = createContext();
    context.getVisibleText = () => '1 ETH';

    await expect(scenario001.run(context, walletSwap)).rejects.toThrow(
      'Expected an empty source amount before measurement',
    );
    expect(clicks).not.toContain(
      SCENARIO_001_LOCATORS.destinationTokenSelector,
    );
  });

  it('rejects a non-ETH source token', async () => {
    const { context } = createContext();
    context.getExactScreenText = () => 'POL';

    await expect(scenario001.run(context, walletSwap)).rejects.toThrow(
      'Expected ETH as the source token',
    );
  });

  it('fails when a positive quote does not appear before the deadline', async () => {
    const { context } = createContext();
    let now = 0;
    context.getVisibleText = () => '0';
    context.now = () => {
      now += 10_000;
      return now;
    };

    await expect(scenario001.run(context, walletSwap)).rejects.toThrow(
      'First quote did not become visible',
    );
  });

  it('closes the token selector before returning to Wallet', async () => {
    const { context } = createContext();
    let visibleTestId: string = SCENARIO_001_LOCATORS.tokenSearch;
    context.findVisibleTestId = (testIds) =>
      testIds.includes(visibleTestId) ? visibleTestId : null;
    context.waitForVisibleTestId = async (testIds) => {
      const found = context.findVisibleTestId(testIds);
      if (found === null) {
        throw new Error('Expected screen is not visible');
      }
      return found;
    };
    context.clickTestId = (testId) => {
      if (
        testId === SCENARIO_001_LOCATORS.swapsBack &&
        testId === visibleTestId
      ) {
        visibleTestId = gridSwap;
      }
    };
    context.clickTestIdAbove = (testId, anchorTestId) => {
      if (
        testId === SCENARIO_001_LOCATORS.tokenSelectorHeaderIcon &&
        anchorTestId === visibleTestId
      ) {
        visibleTestId = SCENARIO_001_LOCATORS.swapsBack;
      }
    };

    await scenario001.restoreAppState(context);

    expect(visibleTestId).toBe(gridSwap);
  });

  it('fails restoration when neither Wallet nor a known Swaps screen is visible', async () => {
    const { context } = createContext();

    await expect(scenario001.restoreAppState(context)).rejects.toThrow(
      'Could not identify the Swaps or Wallet screen',
    );
  });
});
