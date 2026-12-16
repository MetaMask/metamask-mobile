import {
  ScenarioContext,
  ScenarioPhase,
  ScenarioRunResult,
  SwapsPerformanceScenario,
} from '../types';
import { SCENARIO_001_LOCATORS } from './locators';
import { SCENARIO_001_METADATA } from './metadata';

const QUOTE_TIMEOUT_MS = 30_000;
const QUOTE_POLL_INTERVAL_MS = 350;
const ETHEREUM_USDC_CONTRACT = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const SOURCE_AMOUNT = '1';

export function hasPositiveNumericValue(text: string | null): boolean {
  if (!text) {
    return false;
  }

  const matches = text.match(/[0-9][0-9,.]*/gu) ?? [];
  return matches.some((match) => Number(match.replaceAll(',', '')) > 0);
}

async function waitForPositiveQuote(context: ScenarioContext): Promise<void> {
  const deadline = context.now() + QUOTE_TIMEOUT_MS;
  let lastText: string | null = null;

  while (context.now() < deadline) {
    lastText = context.getVisibleText(
      SCENARIO_001_LOCATORS.destinationAmountInput,
      true,
    );
    if (hasPositiveNumericValue(lastText)) {
      return;
    }
    await context.delay(QUOTE_POLL_INTERVAL_MS);
  }

  throw new Error(
    `First quote did not become visible within ${QUOTE_TIMEOUT_MS}ms; last destination text was ${JSON.stringify(
      lastText,
    )}`,
  );
}

async function runScenario001(
  context: ScenarioContext,
  walletSwapButton: string,
): Promise<ScenarioRunResult> {
  const phases: ScenarioPhase[] = [];

  context.log('opening Swaps');
  phases.push(
    await context.measurePhase('open-swaps', () => {
      context.clickTestId(walletSwapButton);
      context.waitForTestId(SCENARIO_001_LOCATORS.sourceAmountInput, 15_000);
    }),
  );

  const initialSourceAmountText = context.getVisibleText(
    SCENARIO_001_LOCATORS.sourceAmountInput,
  );
  if (hasPositiveNumericValue(initialSourceAmountText)) {
    throw new Error(
      `Expected an empty source amount before measurement, but found ${JSON.stringify(
        initialSourceAmountText,
      )}. Leave Swaps through its back button before retrying.`,
    );
  }

  const sourceTokenText = context.getExactScreenText(
    SCENARIO_001_LOCATORS.sourceTokenSelector,
  );
  if (!sourceTokenText?.toUpperCase().includes('ETH')) {
    throw new Error(
      'Expected ETH as the source token. Switch the Wallet to Ethereum and retry.',
    );
  }

  context.log('searching for Ethereum USDC by contract address');
  phases.push(
    await context.measurePhase('select-destination', async () => {
      context.clickTestId(SCENARIO_001_LOCATORS.destinationTokenSelector);
      await context.waitForVisibleTestId(
        [SCENARIO_001_LOCATORS.tokenSearch],
        15_000,
      );
      await context.clickNetworkPillIfPresent(
        SCENARIO_001_LOCATORS.allNetworksLabel,
      );
      context.typeTestId(
        SCENARIO_001_LOCATORS.tokenSearch,
        ETHEREUM_USDC_CONTRACT,
      );
      await context.waitForVisibleTestId(
        [SCENARIO_001_LOCATORS.ethereumUsdc],
        15_000,
      );
      context.clickTestId(SCENARIO_001_LOCATORS.ethereumUsdc);
      await context.waitForVisibleTestId(
        [SCENARIO_001_LOCATORS.destinationAmountInput],
        10_000,
      );
    }),
  );

  context.log('entering 1 ETH and waiting for the first quote');
  phases.push(
    await context.measurePhase('fetch-first-quote', async () => {
      context.clickTestId(SCENARIO_001_LOCATORS.sourceAmountInput);
      await context.clickButtonByLabel(SOURCE_AMOUNT);
      await waitForPositiveQuote(context);
    }),
  );

  return {
    phases,
    preconditions: {
      walletUnlocked: true,
      sourceAmountInitiallyEmpty: true,
      sourceTokenText,
      destinationToken: 'USDC',
      destinationSelection: 'contract-address-search',
      sourceAmount: SOURCE_AMOUNT,
    },
  };
}

async function restoreScenario001AppState(
  context: ScenarioContext,
): Promise<void> {
  const screen = context.findVisibleTestId([
    SCENARIO_001_LOCATORS.tokenSearch,
    SCENARIO_001_LOCATORS.swapsBack,
    ...SCENARIO_001_LOCATORS.openSwaps,
  ]);
  if (screen === SCENARIO_001_LOCATORS.tokenSearch) {
    context.log('leaving the destination token selector after measurement');
    // The stock header icon shares its ID with controls in the token list.
    context.clickTestIdAbove(
      SCENARIO_001_LOCATORS.tokenSelectorHeaderIcon,
      SCENARIO_001_LOCATORS.tokenSearch,
    );
    await context.waitForVisibleTestId(
      [SCENARIO_001_LOCATORS.swapsBack],
      10_000,
    );
  } else if (screen !== SCENARIO_001_LOCATORS.swapsBack) {
    if (screen === null) {
      throw new Error(
        'Could not identify the Swaps or Wallet screen while restoring app state.',
      );
    }
    return;
  }

  context.log('returning to Wallet after performance measurement');
  context.clickTestId(SCENARIO_001_LOCATORS.swapsBack);
  await context.waitForVisibleTestId(SCENARIO_001_LOCATORS.openSwaps, 15_000);
}

export const scenario001: SwapsPerformanceScenario = {
  metadata: SCENARIO_001_METADATA,
  startingTestIds: SCENARIO_001_LOCATORS.openSwaps,
  run: runScenario001,
  restoreAppState: restoreScenario001AppState,
};
