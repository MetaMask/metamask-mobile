export type AppLifecycleState = 'active' | 'background' | 'inactive';

export interface AppLifecycleChange {
  previous: AppLifecycleState;
  current: AppLifecycleState;
}

export type AppLifecycleListener = (change: AppLifecycleChange) => void;
