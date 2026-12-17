export type AppLifecycleState = 'active' | 'background' | 'inactive';

export interface AppLifecycleChange {
  readonly previous: AppLifecycleState;
  readonly current: AppLifecycleState;
}

export type AppLifecycleListener = (change: AppLifecycleChange) => void;
