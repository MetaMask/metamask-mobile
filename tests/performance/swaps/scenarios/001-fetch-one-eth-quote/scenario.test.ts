import type { ScenarioInputSnapshot } from '../../capture/hermes-collector';
import { ScenarioContext, ScenarioPhase } from '../types';
import { SCENARIO_001_LOCATORS } from './locators';
import { hasPositiveNumericValue, scenario001 } from './scenario';

const [walletSwap, gridSwap] = SCENARIO_001_LOCATORS.openSwaps;
const mainnetEthInput = {
  chainId: 'eip155:1',
  isNative: true,
  denomination: 'token_amount',
  amount: null,
} as const;
const quoteVariants = {
  connectionWarmup: 'control',
  immediateFirstQuoteFetch: 'control',
  yieldAfterFirstQuote: 'treatment',
  selectAssetInputCache: 'control',
};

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
    getVisibleText: () => '1.25 USDC',
    readScenarioInput: () => mainnetEthInput,
    readQuoteVariants: () => quoteVariants,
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
      sourceChainId: 'eip155:1',
      sourceAsset: 'native',
      sourceDenomination: 'token_amount',
      destinationToken: 'USDC',
      destinationSelection: 'contract-address-search',
      sourceAmount: '1',
      ...quoteVariants,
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
    context.readScenarioInput = (): ScenarioInputSnapshot => ({
      ...mainnetEthInput,
      amount: '1',
    });

    await expect(scenario001.run(context, walletSwap)).rejects.toThrow(
      'Expected an empty source amount before measurement',
    );
    expect(clicks).not.toContain(
      SCENARIO_001_LOCATORS.destinationTokenSelector,
    );
  });

  it.each([
    ['Base ETH', { chainId: 'eip155:8453' }, 'native Ethereum Mainnet ETH'],
    ['Mainnet ERC-20', { isNative: false }, 'native Ethereum Mainnet ETH'],
    [
      'fiat mode',
      { denomination: 'fiat_value' as const },
      'denominated in ETH',
    ],
  ])('does not enter an amount for %s', async (_label, input, message) => {
    const { context } = createContext();
    context.readScenarioInput = (): ScenarioInputSnapshot => ({
      ...mainnetEthInput,
      ...input,
    });

    await expect(scenario001.run(context, walletSwap)).rejects.toThrow(message);
    expect(context.clickButtonByLabel).not.toHaveBeenCalled();
  });

  it('fails when a positive quote does not appear before the deadline', async () => {
    const { context } = createContext();
    let now = 0;
    context.getVisibleText = (): string => '0';
    context.now = (): number => {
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
    context.findVisibleTestId = (testIds): string | null =>
      testIds.includes(visibleTestId) ? visibleTestId : null;
    context.waitForVisibleTestId = async (testIds): Promise<string> => {
      const found = context.findVisibleTestId(testIds);
      if (found === null) {
        throw new Error('Expected screen is not visible');
      }
      return found;
    };
    context.clickTestId = (testId): void => {
      if (
        testId === SCENARIO_001_LOCATORS.swapsBack &&
        testId === visibleTestId
      ) {
        visibleTestId = gridSwap;
      }
    };
    context.clickTestIdAbove = (testId, anchorTestId): void => {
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
