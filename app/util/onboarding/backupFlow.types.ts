export interface BackupFlowAnalyticsContext {
  referrer?: string;
  hdEntropyIndex?: number;
}

export interface BackupFlowCompletionRoute {
  name: string;
  params?: Readonly<Record<string, unknown>>;
}

export interface BackupFlowContext {
  analytics?: BackupFlowAnalyticsContext;
  completionRoute?: BackupFlowCompletionRoute;
}
