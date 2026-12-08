import React from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import {
  Box,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import I18n, { strings } from '../../../../../../../locales/i18n';
import { formatWithThreshold } from '../../../../../../util/assets';
import { getIntlDateTimeFormatter } from '../../../../../../util/intl';
import { selectCardRefundWindowCashbackEnabled } from '../../../../../../selectors/featureFlagController/card';
import type { CardRefundWindowPreview } from '../../../../../../core/Engine/controllers/card-controller/types';
import { cardQueries } from '../../../queries';
import { CardHomeSelectors } from '../CardHome.testIds';

const PRIVACY_MASK = '••••••';

/** "4.50" → "$4.50" in the device locale. Display only: no arithmetic. */
export const formatRefundWindowUsd = (usd: string): string =>
  formatWithThreshold(Number(usd), 0.01, I18n.locale ?? 'en-US', {
    style: 'currency',
    currency: 'USD',
  });

/** The window end in the device's locale and time zone, e.g. "Dec 15, 2026". */
export const formatRefundWindowEnd = (iso: string): string =>
  getIntlDateTimeFormatter(I18n.locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(iso));

/** "300" → "3", "250" → "2.5". */
const formatRatePercent = (bps: string): string => String(Number(bps) / 100);

interface RefundWindowCashbackViewProps {
  preview: CardRefundWindowPreview;
  privacyMode: boolean;
}

/**
 * The greyed-out block: what the subscriber gets if they keep the
 * subscription past the refund window. Shown even at $0.00, so the
 * subscriber sees the benefit before the first purchase.
 */
export const RefundWindowCashbackView = ({
  preview,
  privacyMode,
}: RefundWindowCashbackViewProps) => {
  const endsAt = preview.refundWindowEndsAt as string;
  const hasTerms =
    preview.cashbackRateBps !== null &&
    preview.cashbackCapUsd !== null &&
    preview.cashbackRateBps !== '0';
  return (
    <Box
      className="mx-4 mt-4 rounded-xl border border-muted p-4 opacity-60"
      testID={CardHomeSelectors.REFUND_WINDOW_CASHBACK}
      accessibilityState={{ disabled: true }}
    >
      <Box flexDirection={BoxFlexDirection.Row} className="items-center gap-2">
        <Icon
          name={IconName.Clock}
          size={IconSize.Sm}
          color={IconColor.IconMuted}
        />
        <Text variant={TextVariant.BodySm} color={TextColor.TextMuted}>
          {strings('card.refund_window_cashback.title')}
        </Text>
      </Box>
      <Text
        variant={TextVariant.HeadingMd}
        fontWeight={FontWeight.Bold}
        color={TextColor.TextMuted}
        className="mt-2"
        testID={CardHomeSelectors.REFUND_WINDOW_CASHBACK_AMOUNT}
      >
        {privacyMode
          ? PRIVACY_MASK
          : formatRefundWindowUsd(preview.pendingCashbackUsd)}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="mt-1"
      >
        {strings('card.refund_window_cashback.description', {
          date: formatRefundWindowEnd(endsAt),
        })}
      </Text>
      {preview.estimate && (
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextMuted}
          className="mt-2"
        >
          {hasTerms
            ? strings('card.refund_window_cashback.estimate', {
                rate: formatRatePercent(preview.cashbackRateBps as string),
                cap: formatRefundWindowUsd(preview.cashbackCapUsd as string),
              })
            : strings('card.refund_window_cashback.estimate_no_terms')}
        </Text>
      )}
    </Box>
  );
};

interface RefundWindowCashbackProps {
  privacyMode: boolean;
}

/**
 * Card home block for CARD-788. Renders only while card-api says the
 * profile is in its subscription's refund window; any other status, an
 * error, or the flag off renders nothing (and with the flag off, card-api
 * is not called).
 */
const RefundWindowCashback = ({ privacyMode }: RefundWindowCashbackProps) => {
  const enabled = useSelector(selectCardRefundWindowCashbackEnabled);
  const { data } = useQuery(
    cardQueries.refundWindow.previewOptions({ enabled }),
  );
  if (!enabled || data?.status !== 'in_refund_window') {
    return null;
  }
  return <RefundWindowCashbackView preview={data} privacyMode={privacyMode} />;
};

export default RefundWindowCashback;
