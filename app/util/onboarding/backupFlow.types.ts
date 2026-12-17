import type Routes from '../../constants/navigation/Routes';

export interface BackupFlowAnalyticsContext {
  referrer?: string;
  hdEntropyIndex?: number;
}

export interface BackupFlowCompletionRoute {
  name: typeof Routes.HOME_TABS;
  params?: Readonly<Record<string, unknown>>;
}

export interface BackupFlowContext {
  analytics?: BackupFlowAnalyticsContext;
  completionRoute?: BackupFlowCompletionRoute;
}
