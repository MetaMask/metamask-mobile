import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIcon,
  ButtonIconSize,
  IconColor,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import React from 'react';
import { strings } from '../../../../../../locales/i18n';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';

export interface SocialTabFilterBarProps {
  children: React.ReactNode;
  onOpenFilters?: () => void;
  isFilterActive?: boolean;
  filterTestID: string;
  /** Test ID for the bar itself, separate from the filter button. */
  testID?: string;
  /** Overrides the default `px-4 pt-1 pb-4` padding. */
  className?: string;
  /**
   * Overrides the default `px-4 pt-1 pb-4` padding.
   *
   * @deprecated Use `className` instead. Both are merged and `className` wins
   * on conflicts.
   */
  twClassName?: string;
}

/**
 * Shared V1 tab chrome: one left-hand control and the Custom filters icon.
 */
const SocialTabFilterBar: React.FC<SocialTabFilterBarProps> = ({
  children,
  onOpenFilters,
  isFilterActive = false,
  filterTestID,
  testID,
  twClassName = 'px-4 pt-1 pb-4',
  className,
}) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    justifyContent={BoxJustifyContent.Between}
    testID={testID}
    className={[twClassName, className].filter(Boolean).join(' ')}
  >
    <Box className="min-w-0 flex-1">{children}</Box>
    <ButtonIcon
      iconName={IconName.Filter}
      size={ButtonIconSize.Lg}
      // Large buttons map to a 32px glyph. This control stays at 24px.
      iconProps={{
        size: IconSize.Lg,
        color: isFilterActive ? IconColor.IconInverse : IconColor.IconDefault,
      }}
      onPress={
        onOpenFilters
          ? () => {
              fireImpact(ImpactMoment.SecondaryCTA);
              onOpenFilters();
            }
          : undefined
      }
      testID={filterTestID}
      accessibilityLabel={strings('social_leaderboard.shell.filters.title')}
      accessibilityState={{ selected: isFilterActive }}
      className={
        isFilterActive
          ? 'rounded-full bg-icon-default'
          : 'rounded-full bg-muted'
      }
    />
  </Box>
);

export default SocialTabFilterBar;
