import React from 'react';
import {
  Box,
  FontFamily,
  FontWeight,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useProHubTotalEarnings } from '../../hooks/useProHubTotalEarnings';
import { useMembershipBannerModel } from '../../hooks/useMembershipBannerModel';
import {
  formatMemberSince,
  formatSignedEarnings,
  hasPositiveEarnings,
} from '../../ProHub.utils';
import ProHubDetailLayout from './ProHubDetailLayout';
import ProHubDetailPlaceholder from './ProHubDetailPlaceholder';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

const TEST_ID = ProHubDetailTestIds.MEMBERSHIP_VALUE;

/**
 * Lifetime value of the membership: total earned, the join month, and the
 * place for the earnings visual.
 */
const MembershipValue = () => {
  const totalEarned = useProHubTotalEarnings();
  const { subscription } = useMembershipBannerModel();
  const memberSince = formatMemberSince(subscription);

  return (
    <ProHubDetailLayout
      title={strings('pro_hub.membership_value')}
      testID={TEST_ID}
    >
      <Box className="gap-y-1">
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={ProHubDetailTestIds.TOTAL_LABEL}
        >
          {strings('pro_hub.details.total_earned')}
        </Text>
        <Text
          variant={TextVariant.AmountDisplayLg}
          fontFamily={FontFamily.Hero}
          color={
            hasPositiveEarnings(totalEarned)
              ? TextColor.SuccessDefault
              : TextColor.TextDefault
          }
          testID={ProHubDetailTestIds.TOTAL_VALUE}
        >
          {formatSignedEarnings(totalEarned)}
        </Text>
        {memberSince ? (
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextAlternative}
            testID={ProHubDetailTestIds.MEMBER_SINCE}
          >
            {strings('pro_hub.details.member_since', { date: memberSince })}
          </Text>
        ) : null}
      </Box>

      <Box className="mb-6 mt-8">
        <SectionDivider marginVertical={0} />
      </Box>

      <Text
        variant={TextVariant.HeadingLg}
        color={TextColor.TextDefault}
        accessibilityRole="header"
        testID={ProHubDetailTestIds.MAXIMIZE_TITLE}
      >
        {strings('pro_hub.details.maximize_title')}
      </Text>

      <ProHubDetailPlaceholder screenTestId={TEST_ID} className="mt-6" />

      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="mt-6"
        testID={ProHubDetailTestIds.VALUES_NOTE}
      >
        {strings('pro_hub.details.values_note')}
      </Text>
    </ProHubDetailLayout>
  );
};

export default MembershipValue;
