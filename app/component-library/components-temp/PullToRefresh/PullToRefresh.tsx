import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  NavigationContext,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import PullRefreshAnimation from '../../../animations/pull_refresh.riv';
import { strings } from '../../../../locales/i18n';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../util/deviceCapability';
import { fireImpact, ImpactMoment } from '../../../util/haptics';
import Logger from '../../../util/Logger';
import { useTheme } from '../../../util/theme';
import PullToRefreshBase from './PullToRefreshBase';
import type { PullToRefreshProps } from './PullToRefresh.types';

const FallbackNavigationContext = createContext<
  NavigationProp<ParamListBase> | undefined
>(undefined);
const SafeNavigationContext = NavigationContext ?? FallbackNavigationContext;

/**
 * Thin MetaMask Mobile wrapper around the MMDS-aligned `PullToRefresh` primitive.
 * Injects device-capability gating, navigation focus, haptics, logging, theme
 * colors, localized accessibility announcements, and the Fox Rive asset.
 */
const PullToRefresh = ({
  enableAnimation = true,
  isActive = true,
  refreshingAnnouncement,
  updatedAnnouncement,
  ...props
}: PullToRefreshProps): React.JSX.Element => {
  const { colors } = useTheme();
  const hardwareTier = useMemo(() => getHardwareTier(), []);
  const networkTier = useNetworkTier();
  const navigation = useContext(SafeNavigationContext);
  const [isScreenFocused, setIsScreenFocused] = useState<boolean>(() =>
    typeof navigation?.isFocused === 'function' ? navigation.isFocused() : true,
  );

  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') {
      setIsScreenFocused(true);
      return undefined;
    }

    setIsScreenFocused(
      typeof navigation.isFocused === 'function'
        ? navigation.isFocused()
        : true,
    );

    const unsubscribeFocus = navigation.addListener('focus', () => {
      setIsScreenFocused(true);
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      setIsScreenFocused(false);
    });

    return (): void => {
      unsubscribeFocus?.();
      unsubscribeBlur?.();
    };
  }, [navigation]);

  const isDeviceRiveEligible =
    networkTier !== 'NONE' &&
    !(hardwareTier === 'LOW' && networkTier === 'SLOW_CELLULAR');

  const handleThresholdReached = useCallback(() => {
    fireImpact(ImpactMoment.PullToRefreshEngage);
  }, []);

  const handleRefreshStart = useCallback(() => {
    fireImpact(ImpactMoment.PullToRefresh);
  }, []);

  const handleError = useCallback((error: Error, context: string) => {
    Logger.error(error, context);
  }, []);

  const nativeColors = useMemo(
    () => [colors.primary.default],
    [colors.primary.default],
  );

  return (
    <PullToRefreshBase
      {...props}
      riveSource={PullRefreshAnimation}
      enableAnimation={enableAnimation && isDeviceRiveEligible}
      isActive={isActive && isScreenFocused}
      refreshingAnnouncement={
        refreshingAnnouncement ?? strings('common.refreshing')
      }
      updatedAnnouncement={updatedAnnouncement ?? strings('common.updated')}
      onThresholdReached={handleThresholdReached}
      onRefreshStart={handleRefreshStart}
      onError={handleError}
      tintColor={colors.icon.default}
      colors={nativeColors}
    />
  );
};

PullToRefresh.displayName = 'PullToRefresh';

export default PullToRefresh;
