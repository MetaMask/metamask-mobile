import React from 'react';
import { useSelector } from 'react-redux';
import {
  FontWeight,
  ListItem,
  ListItemVariant,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { useTheme } from '../../../../../util/theme';
import DottedUnderline from '../../../../UI/DottedUnderline';
import {
  formatMusdBaseUnits,
  isPositiveBaseUnits,
} from '../../../../UI/Rewards/utils/formatUtils';
import { HomepageBalanceBreakdownTestIds } from './HomepageBalanceBreakdown.testIds';

export interface HomepageBalanceBreakdownRewardsRowProps {
  /** Unclaimed Rewards earnings, in mUSD base units. */
  balanceBaseUnits: string;
  onPress: () => void;
}

/**
 * Unclaimed Rewards earnings under the balance slices, formatted the way the
 * Rewards earnings card formats its amounts.
 */
const HomepageBalanceBreakdownRewardsRow = ({
  balanceBaseUnits,
  onPress,
}: HomepageBalanceBreakdownRewardsRowProps) => {
  const privacyMode = useSelector(selectPrivacyMode);
  const { colors } = useTheme();
  const label = strings('homepage.sections.rewards');
  const displayValue =
    formatMusdBaseUnits(balanceBaseUnits, { maximumFractionDigits: 2 }) ?? '—';

  return (
    <ListItem
      accessibilityLabel={
        privacyMode ? label : [label, displayValue].join(', ')
      }
      isInteractive
      onPress={onPress}
      testID={HomepageBalanceBreakdownTestIds.REWARDS_ROW}
      title={
        <Text
          color={TextColor.TextDefault}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
          variant={TextVariant.BodyMd}
        >
          {label}
        </Text>
      }
      className="min-h-10 py-0"
      value={
        <DottedUnderline color={colors.text.alternative}>
          <SensitiveText
            color={
              isPositiveBaseUnits(balanceBaseUnits)
                ? TextColor.TextDefault
                : TextColor.TextAlternative
            }
            isHidden={privacyMode}
            length={SensitiveTextLength.Medium}
            testID={HomepageBalanceBreakdownTestIds.REWARDS_VALUE}
            variant={TextVariant.BodyMd}
          >
            {displayValue}
          </SensitiveText>
        </DottedUnderline>
      }
      variant={ListItemVariant.OneLine}
    />
  );
};

export default HomepageBalanceBreakdownRewardsRow;
