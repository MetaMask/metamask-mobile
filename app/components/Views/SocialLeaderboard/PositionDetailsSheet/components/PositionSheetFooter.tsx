import React from 'react';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  IconName,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { Position } from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import PerpsDirectionButton from '../../../../UI/Perps/components/PerpsDirectionButton';
import type { PerpDirection } from '../../../../UI/SocialFeed/utils/perp';
import type { QuickBuyTradeMode } from '../../../../UI/QuickBuy/types';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';

export interface PositionSheetFooterProps {
  isPerp: boolean;
  isClosed: boolean;
  /**
   * The viewer's own position. Copy trade would repeat it, so it offers the
   * same trade actions as a closed position, whether open or closed.
   */
  isOwnPost: boolean;
  /** Spot only: the viewer holds the token, so Sell is offered. */
  canSell: boolean;
  /**
   * Another trader's open position. UK geolocation and an unresolved lookup
   * pass false so Copy trade is not rendered.
   */
  showCopyTrade?: boolean;
  onCopyTrade: () => void;
  onPerpsOrder: (direction: PerpDirection) => void;
  onSpotTrade: (mode: QuickBuyTradeMode) => void;
  /**
   * Perps only: the viewer's own open position in this market on the selected
   * account. Replaces every other action with Modify and Close.
   */
  heldPosition?: Position | null;
  onModifyPosition?: (position: Position) => void;
  onClosePosition?: (position: Position) => void;
}

/**
 * A perp the viewer already holds offers Modify and Close, whatever the
 * trader's direction. Otherwise another trader's open position offers Copy
 * trade, and every other position, the viewer's own included, offers a fresh
 * trade in the same market: Long / Short for perps, Sell / Buy for spot (Sell
 * only when the viewer has something to sell).
 */
const PositionSheetFooter = ({
  isPerp,
  isClosed,
  isOwnPost,
  canSell,
  showCopyTrade = true,
  onCopyTrade,
  onPerpsOrder,
  onSpotTrade,
  heldPosition,
  onModifyPosition,
  onClosePosition,
}: PositionSheetFooterProps) => {
  const tw = useTailwind();
  const halfWidth = tw.style('flex-1');
  const heldPerp = isPerp ? heldPosition : null;

  if (!heldPerp && !isClosed && !isOwnPost && !showCopyTrade) {
    return null;
  }

  const renderActions = () => {
    if (heldPerp) {
      return (
        <>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            onPress={() => onModifyPosition?.(heldPerp)}
            style={halfWidth}
            testID={PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON}
          >
            {strings('perps.market.modify')}
          </Button>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            onPress={() => {
              fireImpact(ImpactMoment.SecondaryCTA);
              onClosePosition?.(heldPerp);
            }}
            style={halfWidth}
            testID={PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON}
          >
            {Number.parseFloat(heldPerp.size) >= 0
              ? strings('perps.market.close_long')
              : strings('perps.market.close_short')}
          </Button>
        </>
      );
    }

    if (!isClosed && !isOwnPost) {
      return (
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          startIconName={IconName.SwapHorizontal}
          onPress={() => {
            fireImpact(ImpactMoment.SecondaryCTA);
            onCopyTrade();
          }}
          testID={PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON}
        >
          {strings('social_leaderboard.feed.position_card.copy_trade')}
        </Button>
      );
    }

    if (isPerp) {
      return (
        <>
          <PerpsDirectionButton
            direction="long"
            size={ButtonSize.Lg}
            onPress={() => onPerpsOrder('long')}
            style={halfWidth}
            testID={PositionDetailsSheetSelectorsIDs.LONG_BUTTON}
          >
            {strings('social_leaderboard.trader_position.long')}
          </PerpsDirectionButton>
          <PerpsDirectionButton
            direction="short"
            size={ButtonSize.Lg}
            onPress={() => onPerpsOrder('short')}
            style={halfWidth}
            testID={PositionDetailsSheetSelectorsIDs.SHORT_BUTTON}
          >
            {strings('social_leaderboard.trader_position.short')}
          </PerpsDirectionButton>
        </>
      );
    }

    return (
      <>
        {canSell ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            onPress={() => onSpotTrade('sell')}
            style={halfWidth}
            testID={PositionDetailsSheetSelectorsIDs.SELL_BUTTON}
          >
            {strings('social_leaderboard.trader_position.sell')}
          </Button>
        ) : null}
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={() => {
            fireImpact(ImpactMoment.PrimaryCTA);
            onSpotTrade('buy');
          }}
          style={halfWidth}
          testID={PositionDetailsSheetSelectorsIDs.BUY_BUTTON}
        >
          {strings('social_leaderboard.trader_position.buy')}
        </Button>
      </>
    );
  };

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      gap={3}
      className="px-4 pb-5 pt-4"
    >
      {renderActions()}
    </Box>
  );
};

export default PositionSheetFooter;
