import React from 'react';
import {
  BadgeCount,
  BadgeCountSize,
  BadgeWrapper,
  BadgeWrapperPosition,
  BadgeWrapperPositionAnchorShape,
  Box,
  ButtonAnimated,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { typography } from '@metamask/design-tokens';
import BoxGlass from '../../../../../../component-library/components-temp/BoxGlass';
import { strings } from '../../../../../../../locales/i18n';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { POSITIONS_BADGE_MAX } from './useOpenPositionCount';

type PortfolioActionsVariant = 'glass' | 'standard';

/** The badge's default zero line height clips its number on Android. */
const BADGE_TEXT_PROPS = {
  style: { lineHeight: typography.sBodyXS.fontSize },
};

interface PortfolioActionProps {
  variant: PortfolioActionsVariant;
  iconName: IconName;
  label: string;
  onPress: () => void;
  testID: string;
  /** Shown as a badge on the icon while above zero. */
  badgeCount?: number;
}

const PortfolioAction = ({
  variant,
  iconName,
  label,
  onPress,
  testID,
  badgeCount = 0,
}: PortfolioActionProps) => {
  const tw = useTailwind();
  const isGlass = variant === 'glass';
  const showBadge = badgeCount > 0;

  const button = (
    <ButtonAnimated
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityValue={showBadge ? { text: `${badgeCount}` } : undefined}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) =>
        tw.style(
          'items-center justify-center rounded-2xl px-1 py-3',
          // In the glass column `flex-1` would size the tile from zero height.
          isGlass ? 'grow' : 'flex-1 min-w-[68px]',
          // On glass the surface draws the fill and the press response.
          !isGlass && (pressed ? 'bg-muted-pressed' : 'bg-muted'),
        )
      }
    >
      <BadgeWrapper
        badge={
          showBadge ? (
            <BadgeCount
              count={badgeCount}
              max={POSITIONS_BADGE_MAX}
              size={BadgeCountSize.Md}
              textProps={BADGE_TEXT_PROPS}
              testID={PredictHomeTestIds.POSITIONS_BADGE}
            />
          ) : null
        }
        position={BadgeWrapperPosition.TopRight}
        positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
        positionXOffset={8}
        className="self-center"
      >
        <Icon
          name={iconName}
          size={IconSize.Lg}
          color={IconColor.IconAlternative}
        />
      </BadgeWrapper>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextDefault}
        className="mt-0.5 w-full shrink text-center"
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {label}
      </Text>
    </ButtonAnimated>
  );

  if (!isGlass) {
    return button;
  }

  return (
    <BoxGlass
      radiusClassName="rounded-2xl"
      isInteractive
      hasSheen
      containerStyle={tw.style('flex-1 min-w-[68px]')}
      style={tw.style('grow')}
    >
      {button}
    </BoxGlass>
  );
};

interface PortfolioActionsProps {
  /** `glass` draws the tiles as Liquid Glass where the OS can, and as the
   * opaque muted surface elsewhere. */
  variant: PortfolioActionsVariant;
  onPositionsPress: () => void;
  /** The user's open Positions; the badge hides at zero and while unknown. */
  openPositionCount?: number;
  /** Opens the deposit. Absent unless deposits are ready for the Venue. */
  onAddFundsPress?: () => void;
  /** Omitted when this Venue offers no Withdraw flow, which hides the action
   * rather than disabling it. */
  onWithdrawPress?: () => void;
}

/**
 * Home's portfolio entry points, in the order Positions, Add funds, Withdraw:
 * the user's own positions come first. Only working actions appear: Add funds
 * shows when deposits are ready for the Venue, and Withdraw shows when the
 * Active Venue's descriptor lists it and this client implements the flow, so
 * a Venue without one shows nothing extra.
 */
export const PortfolioActions = ({
  variant,
  onPositionsPress,
  openPositionCount,
  onAddFundsPress,
  onWithdrawPress,
}: PortfolioActionsProps) => (
  <Box className="flex-row gap-3" testID={PredictHomeTestIds.ACTIONS}>
    <PortfolioAction
      variant={variant}
      iconName={IconName.Book}
      label={strings('predict_next.portfolio.positions')}
      onPress={onPositionsPress}
      testID={PredictHomeTestIds.POSITIONS}
      badgeCount={openPositionCount}
    />
    {onAddFundsPress ? (
      <PortfolioAction
        variant={variant}
        iconName={IconName.Add}
        label={strings('predict_next.portfolio.add_funds')}
        onPress={onAddFundsPress}
        testID={PredictHomeTestIds.ADD_FUNDS}
      />
    ) : null}
    {onWithdrawPress ? (
      <PortfolioAction
        variant={variant}
        iconName={IconName.Arrow2Down}
        label={strings('predict_next.withdraw.title')}
        onPress={onWithdrawPress}
        testID={PredictHomeTestIds.WITHDRAW}
      />
    ) : null}
  </Box>
);
