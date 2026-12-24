import type { RuntimeCapture } from '../capture/hermes-collector';
import { SCENARIO_001_METADATA } from '../scenarios/001-fetch-one-eth-quote/metadata';
import type { SwapsPerformanceArtifact } from './artifact';
import { summarizeCapture } from './summarize';

interface FixtureOptions {
  run?: Partial<SwapsPerformanceArtifact['run']>;
  preconditions?: SwapsPerformanceArtifact['preconditions'];
  phases?: SwapsPerformanceArtifact['phases'];
  capture?: Partial<RuntimeCapture> | null;
  failure?: string;
}

export function createArtifact({
  run,
  preconditions = { connectionWarmup: 'control', walletUnlocked: true },
  phases = [
    {
      name: 'fetch-first-quote',
      startedAt: 100,
      endedAt: 200,
      durationMs: 100,
    },
  ],
  capture: captureOverrides = {},
  failure,
}: FixtureOptions = {}): SwapsPerformanceArtifact {
  const { id, name, slug, description, platform } = SCENARIO_001_METADATA;
  const capture =
    captureOverrides === null
      ? null
      : {
          enabled: false,
          startedAt: 100,
          renders: { BridgeView: { count: 1, timestamps: [110] } },
          network: [],
          console: [],
          ...captureOverrides,
        };
  return {
    schemaVersion: 1,
    run: {
      id: 'swaps-perf-001-run',
      scenario: slug,
      scenarioId: id,
      scenarioName: name,
      scenarioDescription: description,
      platform,
      createdAt: '2026-08-11T00:00:00.000Z',
      commit: 'abc1234',
      metroPort: 8081,
      status: failure ? 'failed' : 'passed',
      ...run,
    },
    preconditions,
    phases,
    capture,
    summary: capture ? summarizeCapture(capture, phases) : null,
    failure: failure ?? null,
  };
}
