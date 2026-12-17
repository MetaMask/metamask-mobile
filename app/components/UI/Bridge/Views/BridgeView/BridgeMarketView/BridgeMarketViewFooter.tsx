import React from 'react';
import { useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  selectSourceAmount,
  selectSourceToken,
  selectBridgeControllerState,
} from '../../../../../../core/redux/slices/bridge';
import { useBridgeQuoteDataContext } from '../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import {
  BlockaidErrorBanner,
  HardwareWalletSolanaSignUnsupportedBanner,
} from '../../../components/SwapsBanners';
import {
  DiscountType,
  MetaMetricsSwapsEventSource,
} from '@metamask/bridge-controller';
import { SwapsMarketOrderConfirmButton } from '../../../components/SwapsMarketOrderConfirmButton/index.tsx';
import { useStyles } from '../../../../../../component-library/hooks/useStyles.ts';
import { createStyles } from './BridgeMarketView.styles.ts';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxFlexWrap,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { BridgeViewSelectorsIDs } from '../BridgeView.testIds.ts';
import type { TransactionActiveAbTestEntry } from '../../../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import { RewardsDiscountBadge } from '../../../../Rewards/components/RewardsDiscountBadge';
import {
  getSubscriptionFeeText,
  useFeeDisclaimer,
} from '../../../hooks/useFeeDisclaimer';
import RebateBanner from '../../../../shared/RebateBanner';
import { SWAPS_REBATE_BANNER_TEST_ID } from '../../../components/SwapsRebateBanner';
import { useTheme } from '../../../../../../util/theme/index.ts';

interface Props {
  location: MetaMetricsSwapsEventSource;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  rebatePercent?: number | null;
  onGetNewQuote: () => void;
}

export const BridgeMarketViewFooter = ({
  location,
  transactionActiveAbTests,
  rebatePercent,
  onGetNewQuote,
}: Props) => {
  const { styles } = useStyles(createStyles);
  const { colors } = useTheme();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const sourceAmount = useSelector(selectSourceAmount);
  const sourceToken = useSelector(selectSourceToken);
  const { quotesLastFetched } = useSelector(selectBridgeControllerState);

  const { activeQuote, isLoading, needsNewQuote } = useBridgeQuoteDataContext();
  const {
    discountBadge,
    infoText,
    infoSuffix,
    baseFeePercentage,
    feePercentage,
  } = useFeeDisclaimer({ activeQuote });

  const isRewardsTierBadge =
    discountBadge?.type === DiscountType.VIP ||
    discountBadge?.type === DiscountType.SUBSCRIPTION;
  const isSubscriptionDiscount =
    discountBadge?.type === DiscountType.SUBSCRIPTION;
  const subscriptionFeeText = isSubscriptionDiscount
    ? getSubscriptionFeeText(feePercentage)
    : undefined;

  const isFreeBadge = discountBadge?.type === DiscountType.FREE;

  const isValidSourceAmount =
    sourceAmount !== undefined && sourceAmount !== '.' && sourceToken?.decimals;

  const footerContainerStyle = [
    styles.buttonContainer,
    { paddingBottom: bottomInset },
  ];

  if (needsNewQuote || (isLoading && !activeQuote)) {
    return (
      <Box style={footerContainerStyle}>
        <SwapsMarketOrderConfirmButton
          location={location}
          transactionActiveAbTests={transactionActiveAbTests}
          onGetNewQuote={onGetNewQuote}
        />
      </Box>
    );
  }

  if (!activeQuote) {
    return null;
  }

  return (
    isValidSourceAmount &&
    activeQuote &&
    quotesLastFetched && (
      <Box style={footerContainerStyle}>
        <HardwareWalletSolanaSignUnsupportedBanner />
        <BlockaidErrorBanner />
        {rebatePercent ? (
          <RebateBanner
            rebatePercent={rebatePercent}
            testID={SWAPS_REBATE_BANNER_TEST_ID}
          />
        ) : null}
        <SwapsMarketOrderConfirmButton
          location={location}
          transactionActiveAbTests={transactionActiveAbTests}
          onGetNewQuote={onGetNewQuote}
        />
        <Box flexDirection={BoxFlexDirection.Column} gap={2}>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            flexWrap={BoxFlexWrap.Wrap}
            gap={2}
            testID={BridgeViewSelectorsIDs.FEE_DISCLAIMER}
          >
            {discountBadge && !isFreeBadge && !isRewardsTierBadge ? (
              <RewardsDiscountBadge label={discountBadge.label} />
            ) : null}

            <Box flexDirection={BoxFlexDirection.Row} gap={1}>
              {isSubscriptionDiscount ? (
                <Text
                  variant={TextVariant.BodyXs}
                  color={TextColor.TextAlternative}
                >
                  {subscriptionFeeText}
                </Text>
              ) : (
                <>
                  {infoText ? (
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                      className={isFreeBadge ? 'line-through' : ''}
                    >
                      {infoText}
                    </Text>
                  ) : null}

                  {baseFeePercentage && (
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                      className="line-through"
                    >
                      {baseFeePercentage}
                    </Text>
                  )}

                  {infoSuffix && (
                    <Text
                      variant={TextVariant.BodyXs}
                      color={TextColor.TextAlternative}
                    >
                      {infoSuffix}
                    </Text>
                  )}
                </>
              )}

              {discountBadge && isFreeBadge ? (
                <Tag
                  severity={TagSeverity.Success}
                  testID={BridgeViewSelectorsIDs.FEE_DISCLAIMER_FREE_BADGE}
                >
                  {discountBadge.label}
                </Tag>
              ) : null}
            </Box>
          </Box>
        </Box>
      </Box>
    )
  );
};
