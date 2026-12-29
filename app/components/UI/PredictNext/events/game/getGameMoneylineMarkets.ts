import { PREDICT_MARKET_LAYOUT_KEYS } from '../../constants';
import type { PredictEvent, PredictMarket } from '../../types';

const isFullGameSubgroup = (subgroupKey: string | undefined): boolean =>
  subgroupKey === PREDICT_MARKET_LAYOUT_KEYS.FULL_GAME_SUBGROUP;

const isFullGameMoneyline = ({ group, layout }: PredictMarket): boolean => {
  if (group?.groupType !== 'choice' || !layout) {
    return false;
  }
  const subgroupKey = layout.subgroup?.key;
  switch (layout.section.key) {
    case PREDICT_MARKET_LAYOUT_KEYS.MONEYLINE_SECTION:
      return isFullGameSubgroup(subgroupKey);
    case PREDICT_MARKET_LAYOUT_KEYS.MATCH_WINNER_SECTION:
      // A tennis match has no periods, so its winner may have no subgroup.
      return subgroupKey === undefined || isFullGameSubgroup(subgroupKey);
    default:
      return false;
  }
};

/**
 * Returns the `choice` Markets under moneyline › full game, or a tennis match
 * winner. Period moneylines share the group type, so the layout distinguishes
 * them.
 */
export const getGameMoneylineMarkets = (event: PredictEvent): PredictMarket[] =>
  event.markets.filter(isFullGameMoneyline);
