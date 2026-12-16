import type {
  QuoteVariants,
  ScenarioInputSnapshot,
} from '../capture/hermes-collector';

export interface ScenarioMetadata {
  id: string;
  number: string;
  name: string;
  slug: string;
  description: string;
  platform: 'ios-simulator';
  preconditions: string[];
}

export interface ScenarioPhase {
  name: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
}

export type ScenarioPreconditionValue = boolean | number | string | null;

export type ScenarioPreconditionState = Record<
  string,
  ScenarioPreconditionValue
>;

export interface ScenarioContext {
  log(message: string): void;
  clickTestId(testId: string): void;
  clickTestIdAbove(testId: string, anchorTestId: string): void;
  clickButtonByLabel(label: string): Promise<void>;
  clickNetworkPillIfPresent(label: string): Promise<void>;
  typeTestId(testId: string, text: string): void;
  waitForTestId(testId: string, timeoutMs: number): void;
  findVisibleTestId(testIds: readonly string[]): string | null;
  waitForVisibleTestId(
    testIds: readonly string[],
    timeoutMs: number,
    timeoutMessage?: string,
  ): Promise<string>;
  getVisibleText(testId: string, allowFailure?: boolean): string | null;
  readScenarioInput(): ScenarioInputSnapshot;
  readQuoteVariants(): QuoteVariants;
  delay(durationMs: number): Promise<void>;
  now(): number;
  measurePhase(
    name: string,
    action: () => Promise<void> | void,
  ): Promise<ScenarioPhase>;
}

export interface ScenarioRunResult {
  phases: ScenarioPhase[];
  preconditions: ScenarioPreconditionState;
}

export interface SwapsPerformanceScenario {
  metadata: ScenarioMetadata;
  startingTestIds: readonly string[];
  run(
    context: ScenarioContext,
    startTestId: string,
  ): Promise<ScenarioRunResult>;
  restoreAppState(context: ScenarioContext): Promise<void>;
}
