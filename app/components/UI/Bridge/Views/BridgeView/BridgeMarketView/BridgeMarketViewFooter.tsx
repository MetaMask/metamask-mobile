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
import MembershipVipBadge from '../../../../shared/MembershipVipBadge';
import { RewardsDiscountBadge } from '../../../../Rewards/components/RewardsDiscountBadge';
import { useFeeDisclaimer } from '../../../hooks/useFeeDisclaimer';
import RebateBanner from '../../../../shared/RebateBanner';
import { SWAPS_REBATE_BANNER_TEST_ID } from '../../../components/SwapsRebateBanner';
import { useTheme } from '../../../../../../util/theme/index.ts';

interface Props {
  location: MetaMetricsSwapsEventSource;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  rebatePercent?: number | null;
  onGetNewQuote: () => void;
}

interface BridgeFeeLinesProps {
  infoText?: string;
  infoSuffix?: string;
  baseFeePercentage?: string;
  isFreeBadge: boolean;
}

type FeeDisclaimerResult = ReturnType<typeof useFeeDisclaimer>;

interface BridgeFeeDisclaimerProps extends BridgeFeeLinesProps {
  discountBadge: FeeDisclaimerResult['discountBadge'];
  isRewardsTierBadge: boolean;
  isSubscriptionDiscount: boolean;
}

const BridgeFeeLines = ({
  infoText,
  infoSuffix,
  baseFeePercentage,
  isFreeBadge,
}: BridgeFeeLinesProps) => {
  const infoClassName = isFreeBadge ? 'line-through' : '';

  return (
    <>
      {infoText ? (
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          className={infoClassName}
        >
          {infoText}
        </Text>
      ) : null}
      {baseFeePercentage ? (
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          className="line-through"
        >
          {baseFeePercentage}
        </Text>
      ) : null}
      {infoSuffix ? (
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {infoSuffix}
        </Text>
      ) : null}
    </>
  );
};

const BridgeFeeDisclaimer = ({
  discountBadge,
  isFreeBadge,
  isRewardsTierBadge,
  isSubscriptionDiscount,
  infoText,
  infoSuffix,
  baseFeePercentage,
}: BridgeFeeDisclaimerProps) => (
  <Box flexDirection={BoxFlexDirection.Column} gap={2}>
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      flexWrap={BoxFlexWrap.Wrap}
      gap={2}
      testID={BridgeViewSelectorsIDs.FEE_DISCLAIMER}
    >
      {discountBadge?.type === DiscountType.VIP ? <MembershipVipBadge /> : null}
      {discountBadge && !isFreeBadge && !isRewardsTierBadge ? (
        <RewardsDiscountBadge label={discountBadge.label} />
      ) : null}
      <Box flexDirection={BoxFlexDirection.Row} gap={1}>
        {isSubscriptionDiscount ? (
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {infoSuffix}
          </Text>
        ) : (
          <BridgeFeeLines
            infoText={infoText}
            infoSuffix={infoSuffix}
            baseFeePercentage={baseFeePercentage}
            isFreeBadge={isFreeBadge}
          />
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
);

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
  const { discountBadge, infoText, infoSuffix, baseFeePercentage } =
    useFeeDisclaimer({ activeQuote });

  const isRewardsTierBadge =
    discountBadge?.type === DiscountType.VIP ||
    discountBadge?.type === DiscountType.SUBSCRIPTION;
  const isSubscriptionDiscount =
    discountBadge?.type === DiscountType.SUBSCRIPTION;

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
        <BridgeFeeDisclaimer
          discountBadge={discountBadge}
          isFreeBadge={isFreeBadge}
          isRewardsTierBadge={isRewardsTierBadge}
          isSubscriptionDiscount={isSubscriptionDiscount}
          infoText={infoText}
          infoSuffix={infoSuffix}
          baseFeePercentage={baseFeePercentage}
        />
      </Box>
    )
  );
};
