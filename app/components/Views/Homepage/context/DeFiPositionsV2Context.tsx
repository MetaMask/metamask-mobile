import React, {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import {
  useDeFiPositionsV2,
  type UseDeFiPositionsV2Result,
} from '../../../UI/Assets/DeFiPositions/hooks/useDeFiPositionsV2';

export interface HomepageDeFiPositionsV2Lifecycle
  extends UseDeFiPositionsV2Result {
  /** True when the device has no usable connection. */
  isOffline: boolean;
}

/**
 * One DeFi V2 request lifecycle for the homepage balance aggregate and the
 * DeFi section. The aggregate needs positions before (and independent of) the
 * section scrolling into view, so the provider starts the idle-scheduled fetch
 * as soon as the homepage mounts while unlocked and online. The controller
 * joins concurrent callers onto the same in-flight request.
 */
const DeFiPositionsV2Context =
  createContext<HomepageDeFiPositionsV2Lifecycle | null>(null);

/** Shares one request between the Home section and balance breakdown. */
export const DeFiPositionsV2Provider = ({
  enabled,
  isOffline,
  children,
}: {
  enabled: boolean;
  isOffline: boolean;
  children: ReactNode;
}) => {
  const lifecycle = useDeFiPositionsV2({
    enabled: enabled && !isOffline,
    isVisible: true,
  });

  const value = useMemo(
    () => (enabled ? { ...lifecycle, isOffline } : null),
    [enabled, isOffline, lifecycle],
  );

  return (
    <DeFiPositionsV2Context.Provider value={value}>
      {children}
    </DeFiPositionsV2Context.Provider>
  );
};

/**
 * Shared Home request, or null outside Home or while the flag is off.
 */
export const useDeFiPositionsV2Lifecycle = () =>
  useContext(DeFiPositionsV2Context);
