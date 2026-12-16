export type AppLifecycleState = 'active' | 'background' | 'inactive';

export type AppForegroundReason = 'cold-start' | 'resume';

export interface AppLifecycleChange {
  previous: AppLifecycleState;
  current: AppLifecycleState;
  reason?: AppForegroundReason;
}

export type AppLifecycleListener = (change: AppLifecycleChange) => void;

export interface UseOnAppForegroundOptions {
  /**
   * When true, a subscriber created during the initial active phase receives
   * a `cold-start` foreground event. Defaults to false.
   */
  includeColdStart?: boolean;
}
