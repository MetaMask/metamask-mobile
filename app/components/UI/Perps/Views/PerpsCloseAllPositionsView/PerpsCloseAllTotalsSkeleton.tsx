import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  SectionDivider,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { PerpsCloseAllPositionsViewSelectorsIDs } from '../../Perps.testIds';

/** Placeholder rows shown while the close-all fee quote is loading. */
const PerpsCloseAllTotalsSkeleton: React.FC = () => (
  <Box
    paddingHorizontal={4}
    className="mt-4 gap-2"
    testID={PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON}
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
    >
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('perps.close_all_modal.margin')}
      </Text>
      <Skeleton height={16} width={72} />
    </Box>
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.End}
    >
      <Skeleton height={14} width={132} />
    </Box>
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
    >
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('perps.close_all_modal.fees')}
      </Text>
      <Skeleton height={16} width={56} />
    </Box>
    <SectionDivider />
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
    >
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {strings('perps.close_all_modal.you_will_receive')}
      </Text>
      <Skeleton height={16} width={88} />
    </Box>
  </Box>
);

export default PerpsCloseAllTotalsSkeleton;
