import React, { useCallback, useMemo, useState } from 'react';
import { Pressable } from 'react-native';
import { Box, BoxFlexDirection } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import type { QuoteErrorInfo } from '@metamask/transaction-pay-controller';
import type { CaipAssetType } from '@metamask/utils';
import { AlertMessage } from '../alert-message';
import { usePayAlternativeAssetLabel } from '../../../hooks/pay/usePayAlternativeAssetLabel';
import { formatUsdAmount } from '../../../utils/fiat';

const TAPS_TO_TOGGLE = 2;

/**
 * TODO: Use `QuoteErrorInfo` directly once MetaMask/core#11932 is released.
 */
type AmountTooHighErrorInfo = QuoteErrorInfo & {
  alternativeSourceAssets?: CaipAssetType[];
  maxAmountUsd?: number;
};

interface Props {
  error: QuoteErrorInfo;
}

export function NoQuoteAlert({ error }: Props) {
  const [tapCount, setTapCount] = useState(0);
  const isExpanded = Math.floor(tapCount / TAPS_TO_TOGGLE) % 2 === 1;
  const handlePress = useCallback(() => setTapCount((c) => c + 1), []);

  const { alternativeSourceAssets, maxAmountUsd } =
    error as AmountTooHighErrorInfo;

  const isAmountTooHigh = (error.reason as string) === 'amount-too-high';

  const alternative = usePayAlternativeAssetLabel(
    isAmountTooHigh ? alternativeSourceAssets?.[0] : undefined,
  );

  const collapsedMessage = isAmountTooHigh
    ? getAmountTooHighMessage(maxAmountUsd, alternative)
    : strings(getCollapsedMessageKey(error.reason));

  const allMessages = useMemo(() => {
    const messages = [collapsedMessage];

    if (error.message && isExpanded) {
      messages.push(error.message);
    }

    if (error.detail && isExpanded) {
      messages.push(...error.detail);
    }

    return messages;
  }, [collapsedMessage, error, isExpanded]);

  return (
    <Pressable onPress={handlePress} testID="no-quote-alert">
      <Box flexDirection={BoxFlexDirection.Column} className="gap-2">
        {allMessages.map((message, index) => (
          <AlertMessage alertMessage={message} key={index} />
        ))}
      </Box>
    </Pressable>
  );
}

/**
 * Builds the collapsed message of an `amount-too-high` quote error.
 *
 * @param maxAmountUsd - Max USD value of a single quote, if known.
 * @param alternative - Resolved label of the first alternative source asset.
 * @param alternative.chainName - Name of the alternative asset's chain.
 * @param alternative.symbol - Symbol of the alternative asset.
 * @returns The collapsed message.
 */
function getAmountTooHighMessage(
  maxAmountUsd: number | undefined,
  { chainName, symbol }: { chainName?: string; symbol?: string },
): string {
  if (maxAmountUsd === undefined) {
    return strings('alert_system.pay_amount_too_high.message');
  }

  const amount = formatUsdAmount(maxAmountUsd);

  if (chainName && symbol) {
    return strings(
      'alert_system.pay_amount_too_high.message_with_alternative',
      {
        amount,
        chain: chainName,
        token: symbol,
      },
    );
  }

  return strings('alert_system.deposit_limit.title', { amount });
}

/**
 * Maps a quote error reason to its collapsed message key.
 *
 * TODO: The `amount-too-low` and `amount-too-high` reasons are not in the
 * published `@metamask/transaction-pay-controller` until MetaMask/core#11779
 * and MetaMask/core#11932 are released. Type `reason` as
 * `QuoteErrorInfo['reason']` once they are.
 *
 * @param reason - Machine-readable reason of the quote error, if any.
 * @returns The i18n key of the collapsed message.
 */
function getCollapsedMessageKey(reason: string | undefined): string {
  switch (reason) {
    case 'insufficient-source-balance':
      return 'alert_system.insufficient_pay_method_balance.message';
    case 'amount-too-low':
      return 'alert_system.pay_amount_too_low.message';
    default:
      return 'alert_system.no_pay_token_quotes.message';
  }
}
