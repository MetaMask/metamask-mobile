import { useCallback, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import {
  withPendingTransactionActiveAbTests,
  type TransactionActiveAbTestEntry,
} from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import {
  selectPerpsDefaultProvider,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import {
  discardPrewarmedDepositOrder,
  prewarmDepositOrder,
  releasePrewarmedDepositOrderClaim,
  resolveDepositOrderProvider,
} from '../utils/prewarmedDepositOrder';
import { isVenueBalanceFunded } from '../utils/venueFunding';
import { usePerpsLighterAvailable } from './usePerpsLighterAvailable';
import { usePerpsConnection } from './usePerpsConnection';
import { usePerpsTrading } from './usePerpsTrading';

const PREWARM_IDLE_TIMEOUT_MS = 1000;

interface IdleCallbackGlobals {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

const scheduleIdleTask = (task: () => void): (() => void) => {
  const idleGlobals = globalThis as typeof globalThis & IdleCallbackGlobals;
  if (idleGlobals.requestIdleCallback) {
    const handle = idleGlobals.requestIdleCallback(task, {
      timeout: PREWARM_IDLE_TIMEOUT_MS,
    });
    return () => idleGlobals.cancelIdleCallback?.(handle);
  }

  const timeout = setTimeout(task, 0);
  return () => clearTimeout(timeout);
};

export interface UsePerpsPrewarmDepositOrderParams {
  /**
   * Whether prewarming is allowed — callers should require the trade buttons to
   * actually be usable (eligible user, trade entry point present).
   */
  enabled: boolean;
  /** Provider of the market being viewed, when it pins one. */
  marketProviderId?: string;
  /** AB test attribution to bind to the prepared transaction. */
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
}

/**
 * Prepares the deposit-with-order transaction while the user is still looking at
 * a market, so tapping Long/Short opens the trade confirmation without waiting
 * on transaction creation and approval queueing.
 *
 * The prepared transaction is rejected when the screen loses focus unless
 * `navigateToOrder` claimed it, so an untouched market never leaves an
 * unapproved transaction behind.
 */
export function usePerpsPrewarmDepositOrder({
  enabled,
  marketProviderId,
  transactionActiveAbTests,
}: UsePerpsPrewarmDepositOrderParams): void {
  const { depositWithOrder } = usePerpsTrading();
  const { isInitialized } = usePerpsConnection();
  const activeProvider = useSelector(selectPerpsProvider);
  const defaultProvider = useSelector(selectPerpsDefaultProvider);
  const accountAddress = useSelector(selectPerpsSelectedAccountAddress);

  const isLighterAvailable = usePerpsLighterAvailable();

  const depositProvider = resolveDepositOrderProvider(
    activeProvider,
    defaultProvider,
    isLighterAvailable,
  );
  // A market pinned to another provider needs a provider switch first, which
  // this prewarm deliberately does not perform.
  const requiresProviderSwitch =
    marketProviderId !== undefined && marketProviderId !== depositProvider;
  // Lighter trades from its own balance, so it has no deposit-with-order route.
  const canPrewarm =
    enabled &&
    isInitialized &&
    !requiresProviderSwitch &&
    !isVenueBalanceFunded(depositProvider);

  // Kept out of the focus effect's dependencies so an unstable AB test array or
  // controller callback cannot discard and re-create the transaction on render.
  const latestRef = useRef({ depositWithOrder, transactionActiveAbTests });
  useEffect(() => {
    latestRef.current = { depositWithOrder, transactionActiveAbTests };
  }, [depositWithOrder, transactionActiveAbTests]);

  useFocusEffect(
    useCallback(() => {
      if (!canPrewarm || !accountAddress) {
        return undefined;
      }

      // A Long/Short tap, here or on another screen, leaves a claim marker so a
      // late prewarm cannot add a second transaction. This screen owns
      // prewarming again once it is focused.
      releasePrewarmedDepositOrderClaim();

      let aborted = false;
      const cancelIdleTask = scheduleIdleTask(() => {
        if (aborted) {
          return;
        }

        const {
          depositWithOrder: createDeposit,
          transactionActiveAbTests: abTests,
        } = latestRef.current;

        prewarmDepositOrder(
          { accountAddress, providerId: depositProvider },
          () => withPendingTransactionActiveAbTests(abTests, createDeposit),
        )?.catch((error: unknown) => {
          // Prewarming is an optimization: a failure just means the tap falls
          // back to creating the transaction itself.
          DevLogger.log(
            '[usePerpsPrewarmDepositOrder] Failed to prewarm deposit order',
            error,
          );
        });
      });

      return () => {
        aborted = true;
        cancelIdleTask();
        discardPrewarmedDepositOrder();
      };
    }, [canPrewarm, accountAddress, depositProvider]),
  );
}
