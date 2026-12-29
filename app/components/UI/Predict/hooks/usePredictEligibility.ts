import { useCallback, useEffect } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { createSelector } from 'reselect';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import { RootState } from '../../../../reducers';
import { PredictEligibility } from '../types';
import {
  isPolymarketEdgeBlocked,
  isPredictWalletLocked,
  isPolymarketUnavailable,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';

const selectPredictEligibility = createSelector(
  (state: RootState) => state.engine.backgroundState.PredictController,
  (predictState) => predictState.eligibility,
);

export type PredictEligibilityState = ReturnType<
  typeof selectPredictEligibility
>;

const FALLBACK_ELIGIBILITY: PredictEligibility = { status: 'checking' };

// Minimum time between automatic eligibility refreshes (1 minute)
const DEBOUNCE_INTERVAL_MS = 60_000;

const currentEligibility = (): PredictEligibility =>
  Engine.context.PredictController.state?.eligibility ?? FALLBACK_ELIGIBILITY;

/**
 * Singleton manager to coordinate eligibility refreshes across multiple hook instances.
 * This ensures that only one AppState listener is active, only one refresh happens
 * at a time. The controller owns recovery after a failed check.
 */
class EligibilityRefreshManager {
  private static instance: EligibilityRefreshManager | null = null;
  private activeListeners = 0;
  private appStateSubscription: { remove: () => void } | null = null;
  private edgeBlockUnsubscribe: (() => void) | null = null;
  private lastRefreshTime = 0;
  private refreshPromise: Promise<PredictEligibility> | null = null;
  private constructor() {
    // Private constructor for singleton
  }

  static getInstance(): EligibilityRefreshManager {
    if (!EligibilityRefreshManager.instance) {
      EligibilityRefreshManager.instance = new EligibilityRefreshManager();
    }
    return EligibilityRefreshManager.instance;
  }

  /**
   * Register a hook instance
   */
  register(): void {
    this.activeListeners++;

    if (this.activeListeners === 1) {
      DevLogger.log('PredictController: Starting eligibility refresh manager', {
        activeListeners: this.activeListeners,
      });
      this.setupAppStateListener();
      this.setupEdgeBlockListener();
      this.startRecoveryIfNeeded();
    } else {
      DevLogger.log('PredictController: Additional listener registered', {
        activeListeners: this.activeListeners,
      });
    }
  }

  /**
   * Unregister a hook instance
   */
  unregister(): void {
    this.activeListeners--;

    if (this.activeListeners === 0) {
      DevLogger.log('PredictController: Stopping eligibility refresh manager');
      this.cleanupAppStateListener();
      this.cleanupEdgeBlockListener();
    } else {
      DevLogger.log('PredictController: Listener unregistered', {
        activeListeners: this.activeListeners,
      });
    }
  }

  /**
   * Refresh eligibility with debouncing and race condition prevention
   * @param force - If true, bypasses debouncing
   */
  async refresh(force = false): Promise<PredictEligibility> {
    // If a refresh is already in progress, reuse that promise
    if (this.refreshPromise) {
      DevLogger.log(
        'PredictController: Refresh already in progress, reusing promise',
      );
      return this.refreshPromise;
    }

    // The controller handles outage recovery even without a mounted guard.
    if (isPredictWalletLocked() || (!force && isPolymarketUnavailable())) {
      return currentEligibility();
    }

    // Once an edge block has settled eligibility as `ineligible`, foreground
    // and automatic refreshes would only hit it again. The flag alone is not
    // enough: a 451 on another Polymarket host can latch it while the
    // geoblock check still says `eligible`, and that result must be refreshed
    // so the action guard can catch the block. A user retry (force) always
    // re-checks.
    if (
      !force &&
      isPolymarketEdgeBlocked() &&
      currentEligibility().status === 'ineligible'
    ) {
      return currentEligibility();
    }

    const now = Date.now();
    const timeSinceLastRefresh = now - this.lastRefreshTime;

    // Check if we're within the debounce interval (unless forced)
    if (!force && timeSinceLastRefresh < DEBOUNCE_INTERVAL_MS) {
      DevLogger.log('PredictController: Skipping refresh due to debounce', {
        timeSinceLastRefresh,
        minimumInterval: DEBOUNCE_INTERVAL_MS,
      });
      return currentEligibility();
    }

    this.lastRefreshTime = now;
    const controller = Engine.context.PredictController;

    this.refreshPromise = controller.refreshEligibility().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  /**
   * Set up AppState listener
   */
  private setupAppStateListener(): void {
    let previousAppState = AppState.currentState;

    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      // Only refresh when transitioning from background/inactive to active
      if (
        previousAppState.match(/inactive|background/) &&
        nextAppState === 'active'
      ) {
        DevLogger.log(
          'PredictController: App became active, refreshing eligibility',
          {
            previousState: previousAppState,
          },
        );
        this.refresh().catch((error) => {
          DevLogger.log('PredictController: Auto-refresh failed', {
            error: error instanceof Error ? error.message : 'Unknown',
          });
        });
      }
      previousAppState = nextAppState;
    };

    this.appStateSubscription = AppState.addEventListener(
      'change',
      handleAppStateChange,
    );
  }

  /**
   * Clean up AppState listener
   */
  private cleanupAppStateListener(): void {
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
  }

  /**
   * Re-check eligibility when an edge block lapses while eligibility is still
   * the synthetic `ineligible` (`country: 'UNKNOWN'`) recorded from that block.
   */
  private setupEdgeBlockListener(): void {
    let wasEdgeBlocked = isPolymarketEdgeBlocked();

    this.edgeBlockUnsubscribe = subscribePolymarketEdgeBlocked(() => {
      const isBlocked = isPolymarketEdgeBlocked();
      const didLapse = wasEdgeBlocked && !isBlocked;
      wasEdgeBlocked = isBlocked;

      if (!didLapse || this.refreshPromise) {
        return;
      }

      const eligibility = currentEligibility();
      if (
        eligibility.status === 'ineligible' &&
        eligibility.country === 'UNKNOWN'
      ) {
        this.refresh(true).catch((error) => {
          DevLogger.log(
            'PredictController: Edge-block recovery refresh failed',
            {
              error: error instanceof Error ? error.message : 'Unknown',
            },
          );
        });
      }
    });
  }

  private cleanupEdgeBlockListener(): void {
    if (this.edgeBlockUnsubscribe) {
      this.edgeBlockUnsubscribe();
      this.edgeBlockUnsubscribe = null;
    }
  }

  private startRecoveryIfNeeded(): void {
    const eligibility = currentEligibility();
    if (
      eligibility.status === 'ineligible' &&
      eligibility.country === 'UNKNOWN' &&
      !isPolymarketEdgeBlocked()
    ) {
      this.refresh(true).catch((error) => {
        DevLogger.log('PredictController: Edge-block recovery refresh failed', {
          error: error instanceof Error ? error.message : 'Unknown',
        });
      });
      return;
    }

    if (eligibility.status === 'checking' && !isPolymarketUnavailable()) {
      this.refresh().catch((error) => {
        DevLogger.log('PredictController: Initial eligibility refresh failed', {
          error: error instanceof Error ? error.message : 'Unknown',
        });
      });
    }
  }

  /**
   * Reset the manager (for testing purposes)
   */
  reset(): void {
    this.cleanupAppStateListener();
    this.cleanupEdgeBlockListener();
    this.activeListeners = 0;
    this.lastRefreshTime = 0;
    this.refreshPromise = null;
  }

  /**
   * Get instance for testing
   */
  static getInstanceForTesting(): EligibilityRefreshManager | null {
    return EligibilityRefreshManager.instance;
  }
}

// Singleton instance shared across all hook usages
const refreshManager = EligibilityRefreshManager.getInstance();

// Export for testing purposes
export const getRefreshManagerForTesting = (): EligibilityRefreshManager =>
  refreshManager;

interface UsePredictEligibilityReturn {
  status: PredictEligibility['status'];
  isEligible: boolean;
  isIneligible: boolean;
  isChecking: boolean;
  isUnavailable: boolean;
  country: string | undefined;
  refreshEligibility: () => Promise<PredictEligibility>;
}

/**
 * Hook to access Predict eligibility state and trigger refreshes via the controller.
 * Automatically refreshes eligibility when the app comes to foreground.
 * Multiple components can safely use this hook without causing duplicate refreshes.
 *
 * An explicit user retry bypasses the automatic foreground cooldown.
 */
export const usePredictEligibility = (): UsePredictEligibilityReturn => {
  const eligibility =
    useSelector(selectPredictEligibility) ?? FALLBACK_ELIGIBILITY;
  const status = eligibility.status ?? 'checking';

  const refreshEligibility = useCallback(
    async () => refreshManager.refresh(true),
    [],
  );

  useEffect(() => {
    DevLogger.log('PredictController: Mounting eligibility hook');

    refreshManager.register();

    return () => {
      DevLogger.log('PredictController: Unmounting eligibility hook');
      refreshManager.unregister();
    };
  }, []);

  return {
    status,
    isEligible: status === 'eligible',
    isIneligible: status === 'ineligible',
    isChecking: status === 'checking',
    isUnavailable: status === 'unavailable',
    country:
      eligibility.status === 'eligible' || eligibility.status === 'ineligible'
        ? eligibility.country
        : undefined,
    refreshEligibility,
  };
};
