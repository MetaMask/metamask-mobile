import React, { createContext, useContext, type ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { selectDeFiPositionsV2SectionEnabled } from '../../../../selectors/deFiPositionsV2SectionEnabled';
import { useNetworkTierState } from '../../../../hooks/useNetworkTier';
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

const EnabledDeFiPositionsV2Provider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const isEnabled = useSelector(selectDeFiPositionsV2SectionEnabled);
  const { tier } = useNetworkTierState();
  const isOffline = tier === 'NONE';

  const lifecycle = useDeFiPositionsV2({
    enabled: isEnabled && !isOffline,
    isVisible: true,
  });

  const value: HomepageDeFiPositionsV2Lifecycle = {
    ...lifecycle,
    isOffline,
  };

  return (
    <DeFiPositionsV2Context.Provider value={value}>
      {children}
    </DeFiPositionsV2Context.Provider>
  );
};

/**
 * @param props.enabled - Whether the V2 DeFi surface is on for this visit.
 * @param props.children - Homepage content that consumes the lifecycle.
 */
export const DeFiPositionsV2Provider = ({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) =>
  enabled ? (
    <EnabledDeFiPositionsV2Provider>{children}</EnabledDeFiPositionsV2Provider>
  ) : (
    <>{children}</>
  );

/**
 * Shared homepage DeFi V2 lifecycle, or null when rendered outside the
 * provider (where consumers fall back to cached state).
 */
export const useDeFiPositionsV2Lifecycle = () =>
  useContext(DeFiPositionsV2Context);
