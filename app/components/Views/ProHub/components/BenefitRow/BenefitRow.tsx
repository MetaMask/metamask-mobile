import React, { type ReactNode } from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

export type BenefitRowTone = 'default' | 'alternative' | 'success';

export interface BenefitRowProps {
  title: string;
  /** Label at the right of the title, such as `7% APY`. It is green. */
  headerLabel?: string;
  /** Share of the bar that is filled, from 0 to 100. */
  progressPercent: number;
  /** Used amount under the bar, left side. White text. */
  used?: string;
  /** Total after the used amount. It reads as `/ total` in grey text. */
  total?: string;
  /** Text under the bar, right side. */
  trailing?: string;
  /** Color of the trailing text. Green by default. */
  trailingTone?: BenefitRowTone;
  /** Range for the progress bar accessibility value. */
  accessibilityRange?: { max: number; now: number };
  /** Opens the detail screen. The title and arrow become a button. */
  onPress?: () => void;
  /** Test ID of the title and arrow button. */
  linkTestID?: string;
  /** Content under the values, such as a message that links to a flow. */
  footnote?: ReactNode;
  testID: string;
  progressTestID?: string;
  progressFillTestID?: string;
  /** Test ID of the used and total text. */
  usedTestID?: string;
  /** Test ID of the trailing text. */
  trailingTestID?: string;
}

const TONE_TO_TEXT_COLOR: Record<BenefitRowTone, TextColor> = {
  default: TextColor.TextDefault,
  alternative: TextColor.TextAlternative,
  success: TextColor.SuccessDefault,
};

const clampPercent = (value: number): number =>
  Math.min(100, Math.max(0, value));

/**
 * One row of "Your benefits". It has a title, a 16 px bar and a line of
 * values under the bar. A 4 px gap separates the filled and empty parts.
 */
const BenefitRow = ({
  title,
  headerLabel,
  progressPercent,
  used,
  total,
  trailing,
  trailingTone = 'success',
  accessibilityRange,
  footnote,
  onPress,
  testID,
  linkTestID = `${testID}-link`,
  progressTestID = `${testID}-progress`,
  progressFillTestID = `${testID}-progress-fill`,
  usedTestID = `${testID}-used`,
  trailingTestID = `${testID}-trailing`,
}: BenefitRowProps) => {
  const percent = clampPercent(progressPercent);
  const hasFooter = used !== undefined || trailing !== undefined;

  return (
    <Box className="gap-y-3" testID={testID}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        testID={linkTestID}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Between}
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-x-1"
          >
            <Text
              variant={TextVariant.HeadingMd}
              color={TextColor.TextDefault}
              testID={`${testID}-title`}
            >
              {title}
            </Text>
            <Icon
              name={IconName.ArrowRight}
              size={IconSize.Lg}
              color={IconColor.IconDefault}
            />
          </Box>
          {headerLabel ? (
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.SuccessDefault}
              testID={`${testID}-header-label`}
            >
              {headerLabel}
            </Text>
          ) : null}
        </Box>
      </Pressable>

      <Box
        flexDirection={BoxFlexDirection.Row}
        className="h-4 w-full"
        testID={progressTestID}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={title}
        accessibilityValue={
          accessibilityRange
            ? {
                min: 0,
                max: accessibilityRange.max,
                now: accessibilityRange.now,
              }
            : { min: 0, max: 100, now: percent }
        }
      >
        <Box
          className="h-full bg-icon-default"
          style={{ width: `${percent}%` }}
          testID={progressFillTestID}
        />
        {percent < 100 ? (
          <Box
            className={
              percent > 0
                ? 'ml-1 h-full flex-1 bg-muted'
                : 'h-full flex-1 bg-muted'
            }
          />
        ) : null}
      </Box>

      {hasFooter ? (
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Between}
        >
          {used !== undefined ? (
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextDefault}
              testID={usedTestID}
            >
              {used}
              {total !== undefined ? (
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                >
                  {` / ${total}`}
                </Text>
              ) : null}
            </Text>
          ) : (
            <Box />
          )}
          {trailing !== undefined ? (
            <Text
              variant={TextVariant.BodyMd}
              color={TONE_TO_TEXT_COLOR[trailingTone]}
              testID={trailingTestID}
            >
              {trailing}
            </Text>
          ) : null}
        </Box>
      ) : null}
      {footnote ? <Box className="pt-1">{footnote}</Box> : null}
    </Box>
  );
};

export default BenefitRow;
