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
): Promise<ScenarioRunResult> {
  const phases: ScenarioPhase[] = [];
  const walletSwapButton = await context.waitForVisibleTestId(
    SCENARIO_001_LOCATORS.openSwaps,
    10_000,
  );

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

  context.log('selecting Ethereum USDC as the destination');
  phases.push(
    await context.measurePhase('select-destination', async () => {
      context.clickTestId(SCENARIO_001_LOCATORS.destinationTokenSelector);
      await context.waitForVisibleTestId(
        [SCENARIO_001_LOCATORS.tokenSelectorBack],
        15_000,
      );
      if (context.findVisibleTestId([SCENARIO_001_LOCATORS.ethereumPill])) {
        context.clickTestId(SCENARIO_001_LOCATORS.ethereumPill);
      } else {
        context.scrollToTestId(
          SCENARIO_001_LOCATORS.moreNetworks,
          'horizontal',
        );
        context.clickTestId(SCENARIO_001_LOCATORS.moreNetworks);
        context.scrollToTestId(SCENARIO_001_LOCATORS.ethereumNetworkOption);
        context.clickTestId(SCENARIO_001_LOCATORS.ethereumNetworkOption);
        await context.waitForVisibleTestId(
          [SCENARIO_001_LOCATORS.ethereumPill],
          10_000,
        );
      }
      await context.clickListItem(
        SCENARIO_001_LOCATORS.ethereumUsdc,
        SCENARIO_001_LOCATORS.ethereumPill,
      );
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
      context.clickTestId(SCENARIO_001_LOCATORS.keypadDigitOne);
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
      sourceAmount: '1',
    },
  };
}

async function restoreScenario001AppState(
  context: ScenarioContext,
): Promise<void> {
  if (context.findVisibleTestId([SCENARIO_001_LOCATORS.closeNetworks])) {
    context.clickTestId(SCENARIO_001_LOCATORS.closeNetworks);
    await context.waitForVisibleTestId(
      [SCENARIO_001_LOCATORS.tokenSelectorBack],
      10_000,
    );
  }

  const swapsControl = context.findVisibleTestId([
    SCENARIO_001_LOCATORS.tokenSelectorBack,
    SCENARIO_001_LOCATORS.swapsBack,
  ]);
  if (swapsControl === SCENARIO_001_LOCATORS.tokenSelectorBack) {
    context.log('leaving the destination token selector after measurement');
    context.clickTestId(swapsControl);
    await context.waitForVisibleTestId(
      [SCENARIO_001_LOCATORS.swapsBack],
      10_000,
    );
  } else if (swapsControl === null) {
    if (context.findVisibleTestId(SCENARIO_001_LOCATORS.openSwaps)) return;
    throw new Error(
      'Could not identify the Swaps or Wallet screen while restoring app state.',
    );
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
