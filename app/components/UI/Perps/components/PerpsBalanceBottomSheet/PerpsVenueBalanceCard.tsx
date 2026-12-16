import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  SensitiveText,
  SensitiveTextLength,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import { PERPS_AVAILABLE_BALANCE_LOGO_SIZE } from '../../constants/perpsUIConfig';
import { isPerpsVenueId } from '../../constants/venueIds';
import type { PerpsVenueBalance } from '../../hooks/stream';
import { getPerpsBalanceVenueSelector } from '../../Perps.testIds';
import {
  getPerpsVenueCardFigures,
  VENUE_UNFUNDED_PNL,
} from '../../utils/perpsBalanceBreakdown';
import {
  formatPercentage,
  formatPerpsBalance,
  formatPnl,
} from '../../utils/formatUtils';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import PerpsProviderLogos from '../PerpsProviderLogos';
import PerpsCrossMarginSummary, {
  type PerpsCrossMarginSummaryTooltipKey,
} from './PerpsCrossMarginSummary';

const VENUE_CARD_LOGO_SIZE = PERPS_AVAILABLE_BALANCE_LOGO_SIZE * 2;

const getPnlColor = (
  unrealizedPnl: number,
  privacyMode: boolean,
): TextColor => {
  if (privacyMode) return TextColor.TextDefault;
  if (unrealizedPnl > 0) return TextColor.SuccessDefault;
  if (unrealizedPnl < 0) return TextColor.ErrorDefault;
  return TextColor.TextDefault;
};

interface VenueHeaderProps {
  providerId: PerpsProviderType;
  name: string;
  isDefault: boolean;
}

const VenueHeader: React.FC<VenueHeaderProps> = ({
  providerId,
  name,
  isDefault,
}) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    gap={3}
  >
    <PerpsProviderLogos
      providerIds={[providerId]}
      size={VENUE_CARD_LOGO_SIZE}
      isDecorative
    />
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={2}
      className="flex-1"
    >
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {name}
      </Text>
      {isDefault ? (
        <Tag testID={getPerpsBalanceVenueSelector.defaultTag(providerId)}>
          {strings('perps.trade_on.default_tag')}
        </Tag>
      ) : null}
    </Box>
  </Box>
);

interface PerpsVenueBalanceCardProps {
  venue: PerpsVenueBalance;
  isDefault: boolean;
  privacyMode: boolean;
  showCrossMargin: boolean;
  onInfoPress: (key: PerpsCrossMarginSummaryTooltipKey) => void;
}

/**
 * One exchange's card in the per-exchange balance sheet. Every figure comes
 * from that exchange's own account state. A failed or pending exchange shows
 * its status instead of zero or a figure, and never affects the other cards.
 */
const PerpsVenueBalanceCard: React.FC<PerpsVenueBalanceCardProps> = ({
  venue,
  isDefault,
  privacyMode,
  showCrossMargin,
  onInfoPress,
}) => {
  const { providerId } = venue;
  if (!isPerpsVenueId(providerId)) {
    return null;
  }
  const name = PROVIDER_DISPLAY_INFO[providerId].name;
  if (venue.status === 'available') {
    const {
      unrealizedPnl,
      roe,
      isFunded,
      accountRatio,
      maintenanceMargin,
      accountLeverage,
      crossMarginUsage,
      accountRatioTone,
    } = getPerpsVenueCardFigures(venue);

    return (
      <Box
        testID={getPerpsBalanceVenueSelector.row(providerId)}
        className="w-full gap-3 rounded-xl bg-muted p-4"
      >
        <VenueHeader
          providerId={providerId}
          name={name}
          isDefault={isDefault}
        />
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Start}
          gap={6}
          className="w-full"
        >
          <Box>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('perps.balance_bottom_sheet.available')}
            </Text>
            <SensitiveText
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
              isHidden={privacyMode}
              length={SensitiveTextLength.Short}
              testID={getPerpsBalanceVenueSelector.balance(providerId)}
            >
              {formatPerpsBalance(venue.state.spendableBalance)}
            </SensitiveText>
          </Box>
          <Box>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('perps.unrealized_pnl')}
            </Text>
            <SensitiveText
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={getPnlColor(unrealizedPnl, privacyMode)}
              isHidden={privacyMode}
              length={SensitiveTextLength.Short}
              testID={getPerpsBalanceVenueSelector.pnl(providerId)}
            >
              {isFunded
                ? `${formatPnl(unrealizedPnl)} (${formatPercentage(roe, 1)})`
                : VENUE_UNFUNDED_PNL}
            </SensitiveText>
          </Box>
        </Box>
        {isFunded && showCrossMargin ? (
          <>
            <Box className="h-px w-full bg-default" accessible={false} />
            <PerpsCrossMarginSummary
              embedded
              accountRatio={accountRatio}
              maintenanceMargin={maintenanceMargin}
              accountLeverage={accountLeverage}
              crossMarginUsage={crossMarginUsage}
              accountRatioTone={accountRatioTone}
              privacyMode={privacyMode}
              onInfoPress={onInfoPress}
              testIdPrefix={getPerpsBalanceVenueSelector.metrics(providerId)}
            />
          </>
        ) : null}
      </Box>
    );
  }

  if (venue.status === 'pending') {
    return (
      <Box
        testID={getPerpsBalanceVenueSelector.row(providerId)}
        className="w-full gap-3 rounded-xl bg-muted p-4"
      >
        <VenueHeader
          providerId={providerId}
          name={name}
          isDefault={isDefault}
        />
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('perps.balance_bottom_sheet.venue_pending')}
        </Text>
      </Box>
    );
  }

  return (
    <Box
      testID={getPerpsBalanceVenueSelector.row(providerId)}
      className="w-full gap-3 rounded-xl bg-muted p-4"
    >
      <VenueHeader providerId={providerId} name={name} isDefault={isDefault} />
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.ErrorDefault}
        testID={getPerpsBalanceVenueSelector.error(providerId)}
      >
        {strings('perps.balance_bottom_sheet.venue_unavailable')}
      </Text>
    </Box>
  );
};

export default PerpsVenueBalanceCard;
