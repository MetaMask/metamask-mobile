import React from 'react';
import {
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { getFormatters, useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { View } from '../../primitives/View';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import FireFillSvg from '../../../../images/fire-fill.svg';
import { useTheme } from '../../../../../util/theme';

const flameThreshold = 20_000;

export function getOpensLabel(openedCount: number) {
  return strings(
    openedCount >= flameThreshold
      ? 'collectibles.home.opens_trending'
      : 'collectibles.home.opens',
    {
      count: openedCount,
      formattedCount: getFormatters().formatNumber(openedCount),
    },
  );
}

interface Props {
  code: string;
  openedCount: number;
  className?: string;
  isAccessible?: boolean;
}

export function PackOpensBadge({
  code,
  openedCount,
  className,
  isAccessible = true,
}: Props) {
  const { formatNumber } = useFormatters();
  const { colors } = useTheme();
  const formattedCount = formatNumber(openedCount);
  const isTrending = openedCount >= flameThreshold;

  return (
    <View
      className={className}
      accessible={isAccessible}
      accessibilityLabel={isAccessible ? getOpensLabel(openedCount) : undefined}
    >
      <CapsuleGlass className="h-6 gap-1 px-2">
        <Text variant={TextVariant.BodyXs} fontWeight={FontWeight.Medium}>
          {formattedCount}
        </Text>
        {isTrending && (
          <FireFillSvg
            width={12}
            height={12}
            color={colors.warning.default}
            name="fire-fill"
            testID={collectiblesTestIds.flame(code)}
          />
        )}
      </CapsuleGlass>
    </View>
  );
}
