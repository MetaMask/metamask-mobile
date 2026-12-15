import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  IconName,
  type ButtonIconProps,
} from '@metamask/design-system-react-native';
import ButtonIconGlass from '../../../../../../component-library/components-temp/ButtonIconGlass';
import CapsuleGlass, {
  CAPSULE_ITEM_HIT_SLOP,
} from '../../../../../../component-library/components-temp/CapsuleGlass';
import {
  PredictVenueSelectorButton,
  useIsVenueSelectorShown,
} from '../../../venueSelection';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { strings } from '../../../../../../../locales/i18n';

interface HomeHeaderActionsProps {
  /** `glass` groups the icons in one capsule; `standard` is plain icons. */
  variant: 'standard' | 'glass';
  /** Opens Search; omitted when the Venue does not support search. */
  onSearch?: () => void;
}

const searchButtonProps = (onSearch: () => void): ButtonIconProps => ({
  size: ButtonIconSize.Md,
  iconName: IconName.Search,
  onPress: onSearch,
  testID: PredictHomeTestIds.SEARCH,
  accessibilityLabel: strings('predict_next.search.placeholder'),
  accessibilityRole: 'button',
});

/**
 * Home's end header icons: the venue selector and Search. With glass they
 * share a capsule when both are present. A single icon gets a circle.
 */
export const HomeHeaderActions = ({
  variant,
  onSearch,
}: HomeHeaderActionsProps): React.JSX.Element | null => {
  const isVenueSelectorShown = useIsVenueSelectorShown();

  if (variant === 'standard') {
    return (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
      >
        <PredictVenueSelectorButton variant="standard" />
        {onSearch ? <ButtonIcon {...searchButtonProps(onSearch)} /> : null}
      </Box>
    );
  }

  if (!onSearch) {
    return isVenueSelectorShown ? (
      <PredictVenueSelectorButton
        variant="glass"
        capsuleTestID={PredictHomeTestIds.HEADER_ACTIONS}
      />
    ) : null;
  }

  if (!isVenueSelectorShown) {
    return (
      <ButtonIconGlass
        isCapsule
        capsuleTestID={PredictHomeTestIds.HEADER_ACTIONS}
        {...searchButtonProps(onSearch)}
      />
    );
  }

  return (
    <CapsuleGlass
      className="gap-1 px-2"
      testID={PredictHomeTestIds.HEADER_ACTIONS}
    >
      <PredictVenueSelectorButton variant="glass-group" />
      <ButtonIcon
        {...searchButtonProps(onSearch)}
        hitSlop={CAPSULE_ITEM_HIT_SLOP}
      />
    </CapsuleGlass>
  );
};
