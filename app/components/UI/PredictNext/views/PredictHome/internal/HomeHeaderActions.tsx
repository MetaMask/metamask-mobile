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
 * share one capsule, which keeps a capsule's padding even around a single
 * icon. Each keeps its own tap target.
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

  if (!isVenueSelectorShown && !onSearch) {
    return null;
  }

  // TMCU-1969 prototype: the venue is a named pill beside the search
  // capsule, like the Perps Lite/Pro switcher.
  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={2}
      testID={PredictHomeTestIds.HEADER_ACTIONS}
    >
      <PredictVenueSelectorButton variant="pill" />
      {onSearch ? (
        <CapsuleGlass className="px-2">
          <ButtonIcon
            {...searchButtonProps(onSearch)}
            hitSlop={CAPSULE_ITEM_HIT_SLOP}
          />
        </CapsuleGlass>
      ) : null}
    </Box>
  );
};
