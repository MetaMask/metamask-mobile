export type RunStatus = "passed" | "failed" | "blocked";
export type DisplayStatus = RunStatus | "not_run";
export type StepStatus = "passed" | "failed" | "blocked" | "skipped";
export type LogLevel = "error" | "warn" | "info" | "debug";

export interface StepCheckpoint {
  index: number;
  name: string;
  status: StepStatus;
  note?: string;
  durationMs?: number;
  screenshotUrl?: string;
}

export interface NetworkEntry {
  method: string;
  url: string;
  status: number;
  durationMs?: number;
  requestBody?: string;
  responseBody?: string;
  timestamp?: string;
}

export interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp?: string;
  source?: string;
  stack?: string;
}

export interface TestRunBrief {
  id: string;
  journeyId: string;
  skill: string | null;
  skillRunId: string | null;
  status: RunStatus;
  summary: string;
  platform: string;
  theme: string;
  environment: string;
  buildRef: string | null;
  durationMs: number | null;
  ranAt: string;
  agentSessionUrl: string | null;
  reportedBy: string | null;
}

export interface TestRunDetail extends TestRunBrief {
  steps: StepCheckpoint[];
  network: NetworkEntry[];
  logs: LogEntry[];
}

export interface JourneyItem {
  id: string;
  title: string;
  feature: string;
  category: string;
  groupName: string;
  skill: string | null;
  scenario: string;
  expected: string;
  promptTemplate: string;
  createdAt: string;
  latestStatus: DisplayStatus;
  latestRun: TestRunBrief | null;
  recentRuns: TestRunBrief[];
  runCount: number;
}

export interface DashboardSummary {
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  notRun: number;
  lastTestedAt: string | null;
}

export interface JourneysResponse {
  journeys: JourneyItem[];
  summary: DashboardSummary;
  viewer: {
    name: string;
    kind: "person" | "key";
    simulated: boolean;
  };
}
