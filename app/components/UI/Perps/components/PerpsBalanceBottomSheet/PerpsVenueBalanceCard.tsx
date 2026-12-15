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
  calculateCrossMarginAccountSummaryFromAccount,
  getCrossMarginRatioTone,
} from '../../utils/crossMarginSummary';
import {
  formatPercentage,
  formatPerpsFiat,
  formatPnl,
} from '../../utils/formatUtils';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import PerpsProviderLogos from '../PerpsProviderLogos';
import PerpsCrossMarginSummary, {
  type PerpsCrossMarginSummaryTooltipKey,
} from './PerpsCrossMarginSummary';

const VENUE_CARD_LOGO_SIZE = PERPS_AVAILABLE_BALANCE_LOGO_SIZE * 2;

/** Placeholder for an exchange P&L with no positions to report. */
export const VENUE_NO_VALUE = '-';

/**
 * An exchange is funded when its own account reports a positive total. Only
 * funded exchanges show their cross margin metrics.
 */
export const isFundedPerpsVenue = (venue: PerpsVenueBalance): boolean =>
  venue.status === 'available' &&
  Number.parseFloat(venue.state.totalBalance) > 0;

/** Venue amounts keep two decimals, so an empty exchange reads $0.00. */
const formatVenueAmount = (value: string): string =>
  formatPerpsFiat(Number.parseFloat(value) || 0, {
    minimumDecimals: 2,
    maximumDecimals: 2,
    stripTrailingZeros: false,
  });

/** P&L percentages read "(3.1%)": one decimal, a minus when negative, no plus. */
export const formatVenuePercentage = (value: number): string =>
  formatPercentage(value, { decimals: 1, sign: 'auto' });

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
  const isFunded = isFundedPerpsVenue(venue);

  if (venue.status === 'available') {
    const { state } = venue;
    const unrealizedPnl = Number.parseFloat(state.unrealizedPnl || '0');
    const roe = Number.parseFloat(state.returnOnEquity || '0');
    const summary = calculateCrossMarginAccountSummaryFromAccount(state);
    const tone = getCrossMarginRatioTone(summary.accountRatio);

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
              {formatVenueAmount(state.spendableBalance)}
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
                ? `${formatPnl(unrealizedPnl)} (${formatVenuePercentage(roe)})`
                : VENUE_NO_VALUE}
            </SensitiveText>
          </Box>
        </Box>
        {isFunded && showCrossMargin ? (
          <>
            <Box className="h-px w-full bg-default" accessible={false} />
            <PerpsCrossMarginSummary
              embedded
              accountRatio={summary.accountRatio}
              maintenanceMargin={summary.maintenanceMargin}
              accountLeverage={summary.accountLeverage}
              crossMarginUsage={summary.crossMarginUsage}
              accountRatioTone={tone}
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
