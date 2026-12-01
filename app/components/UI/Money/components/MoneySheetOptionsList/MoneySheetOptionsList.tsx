import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  type IconProps,
  SensitiveText,
  SensitiveTextLength,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useStyles } from '../../../../../component-library/hooks';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import styleSheet from './MoneySheetOptionsList.styles';

export interface MoneySheetOptionPrivacyMask {
  maskedText: string;
  /** The suffix is visible regardless of privacy mode and rendered after the masked text. */
  suffix?: string;
}

export interface MoneySheetOption {
  /**
   * A plain string renders as-is. Passing `{ maskedText, suffix }` instead
   * renders `maskedText` followed by `suffix`; `maskedText` is hidden
   * in privacy mode while `suffix` (if any) always stays
   * visible. Omitting `suffix` masks the entire provided text.
   */
  label: string | MoneySheetOptionPrivacyMask;
  icon: IconName;
  /**
   * Extra `Icon` props for this row only (e.g. mirroring the arrow). Kept as
   * a style passthrough because the design system has no up-left arrow icon.
   */
  iconProps?: Pick<IconProps, 'style'>;
  onPress?: () => void;
  testID: string;
  disabled?: boolean;
  comingSoon?: boolean;
  /** Renders the "No fees" tag after the label. */
  newBadge?: boolean;
}

interface MoneySheetOptionsListProps {
  options: MoneySheetOption[];
}

const isPrivacyMaskLabel = (
  label: MoneySheetOption['label'],
): label is MoneySheetOptionPrivacyMask => typeof label !== 'string';

const MoneySheetOptionsList = ({ options }: MoneySheetOptionsListProps) => {
  const { styles } = useStyles(styleSheet, {});
  const privacyMode = useSelector(selectPrivacyMode);

  const orderedOptions: MoneySheetOption[] = [
    ...options.filter((option) => !option.disabled),
    ...options.filter((option) => option.disabled),
  ];

  return (
    <>
      {orderedOptions.map((item) => {
        const noFeesTag = item.newBadge ? (
          <Tag
            severity={TagSeverity.Neutral}
            // Optically center the tag against the label — mathematical
            // centering leaves it looking slightly high next to the text.
            twClassName="mt-[1.25px]"
          >
            {strings('money.add_money_sheet.no_fees')}
          </Tag>
        ) : null;

        return (
          <TouchableOpacity
            key={item.testID}
            disabled={item.disabled}
            onPress={item.disabled ? undefined : item.onPress}
            style={styles.row}
            testID={item.testID}
          >
            <Icon
              name={item.icon}
              size={IconSize.Lg}
              color={
                item.disabled ? IconColor.IconMuted : IconColor.IconDefault
              }
              style={item.iconProps?.style}
            />
            {item.comingSoon ? (
              <View style={styles.disabledRowContent}>
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                >
                  {isPrivacyMaskLabel(item.label)
                    ? [item.label.maskedText, item.label.suffix]
                        .filter(Boolean)
                        .join(' ')
                    : item.label}
                </Text>
                <Tag>{strings('money.add_money_sheet.coming_soon')}</Tag>
              </View>
            ) : (
              <View style={styles.rowLabelContainer}>
                {isPrivacyMaskLabel(item.label) ? (
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={1}
                  >
                    <SensitiveText
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      color={
                        item.disabled ? TextColor.TextAlternative : undefined
                      }
                      isHidden={privacyMode}
                      length={
                        item.label.suffix
                          ? SensitiveTextLength.Short
                          : SensitiveTextLength.Medium
                      }
                    >
                      {item.label.maskedText}
                    </SensitiveText>
                    {item.label.suffix ? (
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={
                          item.disabled ? TextColor.TextAlternative : undefined
                        }
                      >
                        {item.label.suffix}
                      </Text>
                    ) : null}
                    {noFeesTag}
                  </Box>
                ) : (
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={2}
                  >
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      color={
                        item.disabled ? TextColor.TextAlternative : undefined
                      }
                    >
                      {item.label}
                    </Text>
                    {noFeesTag}
                  </Box>
                )}
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </>
  );
};

export default MoneySheetOptionsList;
