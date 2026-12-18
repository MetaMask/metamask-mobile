import {
  codegenNativeComponent,
  type CodegenTypes,
  type ViewProps,
} from 'react-native';

export interface PullProgressEvent {
  progress: CodegenTypes.Double;
  distance: CodegenTypes.Double;
  isPulling: boolean;
}

export interface PullStateChangeEvent {
  state: string;
}

export interface NativeProps extends ViewProps {
  /**
   * Whether the native container should hold the indicator open.
   * Kept true during active refresh and the Fox outro lead-in, then set to
   * false so native retracts in a single spring.
   */
  refreshing?: CodegenTypes.WithDefault<boolean, false>;
  /** Whether pull-to-refresh gestures are enabled. */
  enabled?: CodegenTypes.WithDefault<boolean, true>;
  /** Distance (pt / dp) required to reach 100% progress and commit a refresh. */
  pullThreshold?: CodegenTypes.WithDefault<CodegenTypes.Float, 80>;
  /** Height (pt / dp) held open while `refreshing` is true. */
  holdHeight?: CodegenTypes.WithDefault<CodegenTypes.Float, 80>;
  /**
   * Top inset (pt / dp) below which the Fox indicator is positioned
   * (e.g. floating header height when padding is applied via contentContainerStyle).
   */
  indicatorTopInset?: CodegenTypes.WithDefault<CodegenTypes.Float, 0>;
  /** Emitted when pull progress changes (throttled natively to 1% integer steps). */
  onPullProgress?: CodegenTypes.DirectEventHandler<PullProgressEvent>;
  /** Emitted when the user commits a pull-to-refresh past `pullThreshold`. */
  onRefresh?: CodegenTypes.DirectEventHandler<null>;
  /** Emitted on pull lifecycle transitions: 'pulling' | 'threshold' | 'cancelled' | 'idle'. */
  onPullStateChange?: CodegenTypes.DirectEventHandler<PullStateChangeEvent>;
}

export default codegenNativeComponent<NativeProps>('FoxRefreshControl');
