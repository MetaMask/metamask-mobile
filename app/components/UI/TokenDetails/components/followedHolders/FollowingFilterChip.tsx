import React from 'react';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { TokenDetailsIds } from '../../testIds';

export interface FollowingFilterChipProps {
  /** Whether the following filter is on. */
  selected: boolean;
  onPress: () => void;
}

/**
 * "People you follow" toggle for the Feed and Holders tabs. Off by default;
 * when on, both tabs list only the traders the viewer follows.
 */
const FollowingFilterChip: React.FC<FollowingFilterChipProps> = ({
  selected,
  onPress,
}) => (
  <Button
    variant={selected ? ButtonVariant.Primary : ButtonVariant.Secondary}
    size={ButtonSize.Sm}
    onPress={onPress}
    accessibilityState={{ selected }}
    testID={TokenDetailsIds.followingFilterChip}
  >
    {strings('token_details_v1.following.chip')}
  </Button>
);

export default FollowingFilterChip;
